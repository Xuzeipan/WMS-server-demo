import { Router } from "express";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

/**
 * 库位状态监控
 * GET /dashboard/location-status
 *
 * 返回结构：
 * {
 *   statusCounts: { [statusCode]: number },  // key 来自状态配置（库位业务类型）
 *   total: number,
 *   updatedAt: string (ISO)
 * }
 */
dashboardRouter.get("/location-status", async (_req, res) => {
  const db = await getDb();
  const bizType = "LOCATION";

  // 1. 获取库位业务类型的状态配置（只取启用的）
  const statusConfigs = await db.all<Array<{ code: number; label: string }>>(
    "SELECT code, label FROM sys_status_config WHERE biz_type = ? AND is_enabled = 1 AND deleted_at IS NULL ORDER BY sort ASC, code ASC",
    bizType,
  );

  // 2. 统计库位表按 status 聚合（status 字段为 TEXT，转换为整数）
  const locationCounts = await db.all<Array<{ status: string; count: number }>>(
    "SELECT status, COUNT(*) as count FROM locations GROUP BY status",
  );

  // 3. 构建映射：status -> count（将 TEXT 转为整数 key）
  const countMap: Record<number, number> = {};
  for (const row of locationCounts) {
    countMap[parseInt(row.status, 10)] = row.count;
  }

  // 4. 构建结果：配置中所有 code 都输出，没有数据的返回 0
  const statusCounts: Record<number, number> = {};
  let total = 0;
  for (const config of statusConfigs) {
    const count = countMap[config.code] || 0;
    statusCounts[config.code] = count;
    total += count;
  }

  // 5. updatedAt 取当前时间
  const updatedAt = new Date().toISOString();

  return res.json({
    statusCounts,
    total,
    updatedAt,
  });
});

/**
 * 库位列表（适配 LocationMap 组件）
 * GET /dashboard/locations
 *
 * 返回结构：
 * {
 *   items: [{ code: string, status: "empty" | "occupied" | "locked" | "disabled" }],
 *   updatedAt: string (ISO)
 * }
 *
 * 状态映射：
 * - 空闲 -> empty
 * - 占用 -> occupied
 * - 锁定 -> locked
 * - 其他（禁用/未知） -> disabled（兜底方案）
 */
dashboardRouter.get("/locations", async (_req, res) => {
  const db = await getDb();

  // status 映射：0→empty, 1→occupied, 2→locked, 3→disabled
  const statusMap: Record<number, "empty" | "occupied" | "locked" | "disabled"> = {
    0: "empty",
    1: "occupied",
    2: "locked",
    3: "disabled",
  };

  // 查询库位及其库存信息
  const locations = await db.all<
    Array<{
      code: string;
      status: string;
      sku_code: string | null;
      sku_name: string | null;
      quantity: number | null;
    }>
  >(
    `SELECT
      l.code,
      l.status,
      s.code as sku_code,
      s.name as sku_name,
      inv.quantity
    FROM locations l
    LEFT JOIN inventory inv ON l.id = inv.location_id
    LEFT JOIN skus s ON inv.sku_id = s.id
    ORDER BY l.code ASC, s.code ASC`,
  );

  // 按库位分组
  const locationMap = new Map<
    string,
    {
      code: string;
      status: string;
      totalQty: number;
      skuList: Array<{ skuCode: string; skuName: string; quantity: number }>;
    }
  >();

  for (const row of locations) {
    if (!locationMap.has(row.code)) {
      locationMap.set(row.code, {
        code: row.code,
        status: row.status,
        totalQty: 0,
        skuList: [],
      });
    }
    const loc = locationMap.get(row.code)!;
    if (row.sku_code) {
      loc.totalQty += row.quantity || 0;
      loc.skuList.push({
        skuCode: row.sku_code,
        skuName: row.sku_name || "",
        quantity: row.quantity || 0,
      });
    }
  }

  const items = Array.from(locationMap.values()).map((loc) => {
    const statusCode = parseInt(loc.status, 10);
    return {
      code: loc.code,
      status: statusMap[statusCode] || "disabled",
      quantity: loc.totalQty,
      skuList: loc.skuList.length > 0 ? loc.skuList : null,
    };
  });

  const updatedAt = new Date().toISOString();

  return res.json({
    items,
    updatedAt,
  });
});

/**
 * 仪表盘 KPI 统计
 * GET /dashboard/kpi
 *
 * 返回结构：
 * {
 *   inboundToday: number,      // 今日入库单数（putaway_time = 今日）
 *   outboundToday: number,     // 今日出库单数（shipped_time = 今日）
 *   inventoryTotal: number,   // 库存总量
 *   alerts: number,            // 低库存预警 SKU 数
 *   updatedAt: string,
 *   compare: {
 *     inboundToday: { yesterday: number, trend: number, trendUp: boolean },
 *     outboundToday: { yesterday: number, trend: number, trendUp: boolean },
 *     inventoryTotal: { yesterday: number, trend: number, trendUp: boolean },
 *     alerts: { yesterday: number, trend: number, trendUp: boolean }
 *   }
 * }
 *
 * 统计口径：
 * - inboundToday: 今日 putaway_time 的入库单数（status=2）
 * - outboundToday: 今日 shipped_time 的出库单数（status=3）
 * - inventoryTotal: inventory.quantity 总和
 * - alerts: 可用库存 <= sku.min_stock 的 SKU 数（若无 min_stock 返回 0）
 *
 * 环比计算：
 * - trend = (today - yesterday) / max(yesterday, 1)
 * - trendUp = today >= yesterday
 * - 昨日为 0 时：trend = 1（表示增长 100%）
 */
dashboardRouter.get("/kpi", async (_req, res) => {
  const db = await getDb();
  const today = new Date().toISOString().split("T")[0]; // "2026-02-23"

  // 1. 今日入库单数（putaway_time = 今日，status=2）
  const inboundTodayResult = await db.get<{ count: number }>(
    `SELECT COUNT(1) as count FROM inbound_orders
     WHERE status = '2' AND date(putaway_time) = date(?)`,
    today,
  );
  const inboundToday = inboundTodayResult?.count || 0;

  // 2. 今日出库单数（shipped_time = 今日，status=3）
  const outboundTodayResult = await db.get<{ count: number }>(
    `SELECT COUNT(1) as count FROM outbound_orders
     WHERE status = '3' AND date(shipped_time) = date(?)`,
    today,
  );
  const outboundToday = outboundTodayResult?.count || 0;

  // 3. 库存总量
  const inventoryTotalResult = await db.get<{ total: number }>(
    "SELECT COALESCE(SUM(quantity), 0) as total FROM inventory",
  );
  const inventoryTotal = inventoryTotalResult?.total || 0;

  // 4. 异常告警 - 低库存预警 SKU 数
  // 统计每个 SKU 在所有库位的总量，与 min_stock 比较
  const alertsResult = await db.get<{ count: number }>(
    `SELECT COUNT(1) as count FROM (
      SELECT s.id
      FROM skus s
      LEFT JOIN (
        SELECT sku_id, SUM(quantity) as total_qty
        FROM inventory
        GROUP BY sku_id
      ) i ON s.id = i.sku_id
      WHERE s.min_stock > 0 AND COALESCE(i.total_qty, 0) <= s.min_stock
    )`,
  );
  const alerts = alertsResult?.count || 0;

  // 5. 昨日数据（环比计算）
  // 昨日日期
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split("T")[0];

  // 昨日入库单数
  const inboundYesterdayResult = await db.get<{ count: number }>(
    `SELECT COUNT(1) as count FROM inbound_orders
     WHERE status = '2' AND date(putaway_time) = date(?)`,
    yesterdayStr,
  );
  const inboundYesterday = inboundYesterdayResult?.count || 0;

  // 昨日出库单数
  const outboundYesterdayResult = await db.get<{ count: number }>(
    `SELECT COUNT(1) as count FROM outbound_orders
     WHERE status = '3' AND date(shipped_time) = date(?)`,
    yesterdayStr,
  );
  const outboundYesterday = outboundYesterdayResult?.count || 0;

  // 昨日库存总量（需要倒推：今日总量 - 今日入库 + 今日出库）
  // 简化处理：昨日入库单产生的库存 - 昨日出库单扣减的库存
  const yesterdayInbound = await db.all<{ qty: number }[]>(
    `SELECT COALESCE(SUM(i.quantity), 0) as qty
     FROM inbound_orders o
     JOIN inbound_order_items i ON o.id = i.order_id
     WHERE o.status = '2' AND date(o.putaway_time) = date(?)`,
    yesterdayStr,
  );
  const yesterdayInboundQty = yesterdayInbound.reduce((sum, r) => sum + (r.qty || 0), 0);

  const yesterdayOutbound = await db.all<{ qty: number }[]>(
    `SELECT COALESCE(SUM(i.quantity), 0) as qty
     FROM outbound_orders o
     JOIN outbound_order_items i ON o.id = i.order_id
     WHERE o.status = '3' AND date(o.shipped_time) = date(?)`,
    yesterdayStr,
  );
  const yesterdayOutboundQty = yesterdayOutbound.reduce((sum, r) => sum + (r.qty || 0), 0);

  // 昨日库存 = 今日库存 - 今日入库 + 今日出库 - (昨日入库 - 昨日出库)
  // 简化：inventoryTotal - inboundToday + outboundToday - (yesterdayInboundQty - yesterdayOutboundQty)
  const inventoryYesterday = Math.max(0, inventoryTotal - inboundToday + outboundToday - (yesterdayInboundQty - yesterdayOutboundQty));

  // 昨日告警数（同今日，因为 min_stock 不变）
  const alertsYesterday = alerts;

  // 计算环比
  const calcTrend = (today: number, yesterday: number) => {
    const maxVal = Math.max(yesterday, 1);
    const trend = yesterday === 0 ? (today > 0 ? 1 : 0) : (today - yesterday) / maxVal;
    return {
      trend: Math.round(trend * 100) / 100,
      trendUp: today >= yesterday,
    };
  };

  const inboundCompare = calcTrend(inboundToday, inboundYesterday);
  const outboundCompare = calcTrend(outboundToday, outboundYesterday);
  const inventoryCompare = calcTrend(inventoryTotal, inventoryYesterday);
  const alertsCompare = calcTrend(alerts, alertsYesterday);

  const updatedAt = new Date().toISOString();

  return res.json({
    inboundToday,
    outboundToday,
    inventoryTotal,
    alerts,
    updatedAt,
    compare: {
      inboundToday: { yesterday: inboundYesterday, ...inboundCompare },
      outboundToday: { yesterday: outboundYesterday, ...outboundCompare },
      inventoryTotal: { yesterday: inventoryYesterday, ...inventoryCompare },
      alerts: { yesterday: alertsYesterday, ...alertsCompare },
    },
  });
});

/**
 * 仪表盘指标
 * GET /dashboard/metrics
 *
 * 返回结构：
 * {
 *   updatedAt: string,
 *   items: [
 *     { key: string, label: string, value: number, unit: string, percent: number }
 *   ]
 * }
 *
 * 计算口径：
 * 1. 库位利用率 = (占用 + 锁定) / 总数 * 100
 * 2. 库存周转率 = 本月出库总量 / 库存总量
 * 3. 拣货效率 = 今日出库件数 / 8小时
 * 4. 订单准确率 = 1 - 差错单数/完成单数（默认100%）
 */
dashboardRouter.get("/metrics", async (_req, res) => {
  const db = await getDb();
  const today = new Date().toISOString().split("T")[0];
  const currentMonth = today.substring(0, 7); // "2026-02"

  // 1. 库位利用率
  const locationStats = await db.get<{
    total: number;
    occupied: number;
    locked: number;
  }>(
    `SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = '1' THEN 1 ELSE 0 END) as occupied,
      SUM(CASE WHEN status = '2' THEN 1 ELSE 0 END) as locked
    FROM locations`,
  );
  const locationUtilization = locationStats?.total
    ? Math.round(((locationStats.occupied + locationStats.locked) / locationStats.total) * 100 * 10) / 10
    : 0;

  // 2. 库存周转率(次/月)
  const inventoryTotalResult = await db.get<{ total: number }>(
    "SELECT COALESCE(SUM(quantity), 0) as total FROM inventory",
  );
  const inventoryTotal = inventoryTotalResult?.total || 0;

  const monthOutboundResult = await db.get<{ total: number }>(
    `SELECT COALESCE(SUM(i.quantity), 0) as total
     FROM outbound_orders o
     JOIN outbound_order_items i ON o.id = i.order_id
     WHERE o.status = '3' AND strftime('%Y-%m', o.shipped_time) = ?`,
    currentMonth,
  );
  const monthOutbound = monthOutboundResult?.total || 0;
  const inventoryTurnover = inventoryTotal > 0
    ? Math.round((monthOutbound / inventoryTotal) * 100) / 100
    : 0;

  // 3. 拣货效率(件/小时)
  const PICK_HOURS = 8; // 默认拣货工时
  const todayOutboundResult = await db.get<{ total: number }>(
    `SELECT COALESCE(SUM(i.quantity), 0) as total
     FROM outbound_orders o
     JOIN outbound_order_items i ON o.id = i.order_id
     WHERE o.status = '3' AND date(o.shipped_time) = date(?)`,
    today,
  );
  const todayOutbound = todayOutboundResult?.total || 0;
  const pickEfficiency = Math.round(todayOutbound / PICK_HOURS);

  // 4. 订单准确率
  // 目前没有差错记录字段，默认 100%
  const orderAccuracy = 100;

  const items = [
    {
      key: "locationUtilization",
      label: "库位利用率",
      value: locationUtilization,
      unit: "%",
      percent: Math.min(100, locationUtilization),
    },
    {
      key: "inventoryTurnover",
      label: "库存周转率",
      value: inventoryTurnover,
      unit: "次/月",
      percent: Math.min(100, inventoryTurnover * 20), // 假设20次/月为100%
    },
    {
      key: "pickEfficiency",
      label: "拣货效率",
      value: pickEfficiency,
      unit: "件/小时",
      percent: Math.min(100, pickEfficiency * 2), // 假设50件/小时为100%
    },
    {
      key: "orderAccuracy",
      label: "订单准确率",
      value: orderAccuracy,
      unit: "%",
      percent: orderAccuracy,
    },
  ];

  const updatedAt = new Date().toISOString();

  return res.json({
    items,
    updatedAt,
  });
});
