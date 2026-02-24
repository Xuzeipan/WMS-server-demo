import { Router } from "express";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { errorResponse } from "../utils/errors.js";
import { createNotification } from "./notifications.js";
import {
  lockLocations,
  releaseLocations,
  LOCATION_STATUS,
} from "../services/location.js";

export const outboundRouter = Router();

outboundRouter.use(requireAuth);

// 出库状态: 0待拣货/1拣货中/2待发货/3已完成/4已取消

outboundRouter.get("/outbound-orders", async (req, res) => {
  const db = await getDb();
  const { code, status, dateFrom, dateTo } = req.query as {
    code?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  };

  let sql = "SELECT id, code, status, created_at FROM outbound_orders";
  const params: (string | number)[] = [];
  const conditions: string[] = [];

  if (code) {
    conditions.push("code LIKE ?");
    params.push(`%${code}%`);
  }

  if (status) {
    conditions.push("status = ?");
    params.push(status);
  }

  if (dateFrom) {
    conditions.push("created_at >= ?");
    params.push(dateFrom);
  }

  if (dateTo) {
    conditions.push("created_at <= ?");
    params.push(dateTo);
  }

  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }

  sql += " ORDER BY id DESC";

  const rows = await db.all(sql, params);
  return res.json({ items: rows });
});

outboundRouter.get("/outbound-orders/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const order = await db.get(
    "SELECT id, code, status, created_at FROM outbound_orders WHERE id = ?",
    id,
  );
  if (!order) {
    return errorResponse(res, 404, "NOT_FOUND", "order not found");
  }

  // 查询状态标签
  const statusConfig = await db.get<{ label: string }>(
    "SELECT label FROM sys_status_config WHERE biz_type = 'OUTBOUND_ORDER' AND code = ? AND is_enabled = 1 AND deleted_at IS NULL",
    order.status,
  );
  order.status_label = statusConfig?.label || "";

  // 查询明细并关联SKU和库位信息（从明细表获取location_id）
  const items = await db.all(
    `SELECT
      i.id, i.order_id, i.sku_id, i.quantity,
      s.code as sku_code, s.name as sku_name,
      l.id as location_id, l.code as location_code, l.name as location_name
     FROM outbound_order_items i
     INNER JOIN skus s ON s.id = i.sku_id
     INNER JOIN locations l ON l.id = i.location_id
     WHERE i.order_id = ?
     ORDER BY i.id ASC`,
    id,
  );
  return res.json({ order, items });
});

/**
 * 创建出库单
 * POST /outbound-orders
 * 要求: 每个明细必须包含 skuId + locationId + quantity
 * 创建时立即锁定库位，校验库存足够
 */
outboundRouter.post("/outbound-orders", async (req, res) => {
  const { code, items } = req.body || {};
  if (!code || !Array.isArray(items) || items.length === 0) {
    return errorResponse(res, 400, "BAD_REQUEST", "缺少入参：code 或 items");
  }

  // 校验每个item都有skuId, locationId, quantity
  for (const item of items) {
    if (!item.skuId || !item.locationId || !item.quantity || item.quantity <= 0) {
      return errorResponse(
        res,
        400,
        "BAD_REQUEST",
        "明细必须包含 skuId、locationId、quantity，且数量大于 0",
      );
    }
  }

  const db = await getDb();
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM outbound_orders WHERE code = ?",
    code,
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "单据编号已存在，请更换");
  }

  // 校验所有sku和location
  const skuIds = [...new Set(items.map((i: { skuId: number }) => i.skuId))];
  const locationIds = [...new Set(items.map((i: { locationId: number }) => i.locationId))];

  const skuRows = await db.all<{ id: number }[]>(
    `SELECT id FROM skus WHERE id IN (${skuIds.map(() => "?").join(",")})`,
    skuIds,
  );
  if (skuRows.length !== skuIds.length) {
    return errorResponse(res, 400, "BAD_REQUEST", "明细中包含无效的 SKU");
  }

  const locationRows = await db.all<{ id: number; status: number }[]>(
    `SELECT id, status FROM locations WHERE id IN (${locationIds.map(() => "?").join(",")})`,
    locationIds,
  );
  if (locationRows.length !== locationIds.length) {
    return errorResponse(res, 400, "BAD_REQUEST", "明细中包含无效的库位");
  }

  // 校验库位状态是否允许锁定 (0空闲或1占用)
  for (const loc of locationRows) {
    const status = Number(loc.status);
    if (status !== LOCATION_STATUS.IDLE && status !== LOCATION_STATUS.OCCUPIED) {
      return errorResponse(
        res,
        400,
        "BAD_REQUEST",
        `库位 ${loc.id} 状态不可锁定，仅允许空闲/占用库位`,
      );
    }
  }

  // 校验库存足够
  for (const item of items) {
    const inv = await db.get<{ quantity: number }>(
      "SELECT quantity FROM inventory WHERE sku_id = ? AND location_id = ?",
      [item.skuId, item.locationId],
    );
    const availableQty = inv?.quantity || 0;
    if (availableQty < item.quantity) {
      // 查询 SKU 和库位信息
      const skuInfo = await db.get<{ code: string; name: string }>(
        "SELECT code, name FROM skus WHERE id = ?",
        item.skuId,
      );
      const locationInfo = await db.get<{ code: string; name: string }>(
        "SELECT code, name FROM locations WHERE id = ?",
        item.locationId,
      );
      const skuLabel = skuInfo ? `${skuInfo.code} ${skuInfo.name}` : `ID:${item.skuId}`;
      const locationLabel = locationInfo
        ? `${locationInfo.code}（${locationInfo.name}）`
        : `ID:${item.locationId}`;
      return errorResponse(
        res,
        400,
        "INSUFFICIENT_INVENTORY",
        `库存不足：SKU=${skuLabel}，库位=${locationLabel}，可用=${availableQty}，需求=${item.quantity}`,
      );
    }
  }

  await db.exec("BEGIN TRANSACTION");
  try {
    // 锁定库位
    const lockResult = await lockLocations(db, locationIds);
    if (!lockResult.success) {
      throw new Error(`LOCK_FAILED:${lockResult.failedLocationId}`);
    }

    // 创建出库单
    const result = await db.run(
      "INSERT INTO outbound_orders (code, status, created_at) VALUES (?, 0, datetime('now'))",
      [code],
    );
    const orderId = result.lastID;

    // 创建出库明细
    for (const item of items) {
      await db.run(
        "INSERT INTO outbound_order_items (order_id, sku_id, location_id, quantity) VALUES (?, ?, ?, ?)",
        [orderId, item.skuId, item.locationId, item.quantity],
      );
    }

    await db.exec("COMMIT");

    const order = await db.get(
      "SELECT id, code, status, created_at FROM outbound_orders WHERE id = ?",
      orderId,
    );
    const createdItems = await db.all(
      `SELECT i.id, i.order_id, i.sku_id, i.quantity, s.code as sku_code, s.name as sku_name,
        l.id as location_id, l.code as location_code, l.name as location_name
       FROM outbound_order_items i
       INNER JOIN skus s ON s.id = i.sku_id
       INNER JOIN locations l ON l.id = i.location_id
       WHERE i.order_id = ? ORDER BY i.id ASC`,
      orderId,
    );
    return res.status(201).json({ order, items: createdItems });
  } catch (err) {
    await db.exec("ROLLBACK");
    const errMsg = (err as Error).message;
    if (errMsg.startsWith("LOCK_FAILED:")) {
      return errorResponse(res, 400, "LOCK_FAILED", "库位锁定失败，请重试");
    }
    return errorResponse(res, 500, "SERVER_ERROR", "创建单据失败，请稍后重试");
  }
});

/**
 * 出库取消
 * PUT /outbound-orders/:id/cancel
 * 仅允许 status=0(待拣货) 时取消，释放库位
 */
outboundRouter.put("/outbound-orders/:id/cancel", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const order = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM outbound_orders WHERE id = ?",
    id,
  );
  if (!order) {
    return errorResponse(res, 404, "NOT_FOUND", "order not found");
  }
  if (Number(order.status) !== 0) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "only pending orders (status=0) can be cancelled",
    );
  }

  // 获取所有关联库位
  const items = await db.all<{ location_id: number }[]>(
    "SELECT location_id FROM outbound_order_items WHERE order_id = ?",
    id,
  );
  const locationIds = [...new Set(items.map((i) => i.location_id))];

  await db.exec("BEGIN TRANSACTION");
  try {
    // 更新订单状态为已取消(4)
    await db.run("UPDATE outbound_orders SET status = '4' WHERE id = ?", id);

    // 释放库位
    await releaseLocations(db, locationIds);

    await db.exec("COMMIT");

    const updated = await db.get(
      "SELECT id, code, status, created_at FROM outbound_orders WHERE id = ?",
      id,
    );
    return res.json({ order: updated });
  } catch (_err) {
    await db.exec("ROLLBACK");
    return errorResponse(res, 500, "SERVER_ERROR", "cancel failed");
  }
});

/**
 * 拣货中
 * PUT /outbound-orders/:id/pick
 * 状态: 0(待拣货) -> 1(拣货中)
 */
outboundRouter.put("/outbound-orders/:id/pick", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const order = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM outbound_orders WHERE id = ?",
    id,
  );
  if (!order) {
    return errorResponse(res, 404, "NOT_FOUND", "order not found");
  }
  if (Number(order.status) !== 0) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "order status must be 0 (pending pick)",
    );
  }
  await db.run("UPDATE outbound_orders SET status = '1' WHERE id = ?", id);
  const updated = await db.get(
    "SELECT id, code, status, created_at FROM outbound_orders WHERE id = ?",
    id,
  );
  // 创建通知 - 拣货中
  await createNotification(db, "outbound", "info", "出库单开始拣货", `出库单 ${updated?.code} 已开始拣货`, "outbound_order", String(id));
  return res.json({ order: updated });
});

/**
 * 待发货
 * PUT /outbound-orders/:id/ready-to-ship
 * 状态: 1(拣货中) -> 2(待发货)
 */
outboundRouter.put("/outbound-orders/:id/ready-to-ship", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const order = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM outbound_orders WHERE id = ?",
    id,
  );
  if (!order) {
    return errorResponse(res, 404, "NOT_FOUND", "order not found");
  }
  if (Number(order.status) !== 1) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "order status must be 1 (picking)",
    );
  }
  await db.run("UPDATE outbound_orders SET status = '2' WHERE id = ?", id);
  const updated = await db.get(
    "SELECT id, code, status, created_at FROM outbound_orders WHERE id = ?",
    id,
  );
  // 创建通知 - 待发货
  await createNotification(db, "outbound", "info", "出库单已拣货完成", `出库单 ${updated?.code} 已拣货完成，等待发货`, "outbound_order", String(id));
  return res.json({ order: updated });
});

/**
 * 发货完成
 * PUT /outbound-orders/:id/ship
 * 状态: 2(待发货) -> 3(已完成)
 * 扣减库存，释放库位，记录库存日志
 */
outboundRouter.put("/outbound-orders/:id/ship", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const order = await db.get<{ id: number; status: number; code: string }>(
    "SELECT id, status, code FROM outbound_orders WHERE id = ?",
    id,
  );
  if (!order) {
    return errorResponse(res, 404, "NOT_FOUND", "order not found");
  }
  if (Number(order.status) !== 2) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "order status must be 2 (ready to ship)",
    );
  }

  // 获取明细
  const items = await db.all<
    { id: number; sku_id: number; location_id: number; quantity: number }[]
  >(
    "SELECT id, sku_id, location_id, quantity FROM outbound_order_items WHERE order_id = ?",
    id,
  );
  if (items.length === 0) {
    return errorResponse(res, 400, "BAD_REQUEST", "order items empty");
  }

  // 校验所有库位状态为锁定(2)
  const locationIds = [...new Set(items.map((i) => i.location_id))];
  const locationStatuses = await db.all<{ id: number; status: number }[]>(
    `SELECT id, status FROM locations WHERE id IN (${locationIds.map(() => "?").join(",")})`,
    locationIds,
  );
  for (const loc of locationStatuses) {
    if (Number(loc.status) !== LOCATION_STATUS.LOCKED) {
      return errorResponse(
        res,
        400,
        "BAD_REQUEST",
        `location ${loc.id} must be locked (status=2)`,
      );
    }
  }

  // 校验库存足够
  for (const item of items) {
    const inv = await db.get<{ id: number; quantity: number }>(
      "SELECT id, quantity FROM inventory WHERE sku_id = ? AND location_id = ?",
      [item.sku_id, item.location_id],
    );
    if (!inv || inv.quantity < item.quantity) {
      return errorResponse(
        res,
        400,
        "INSUFFICIENT_INVENTORY",
        `insufficient inventory for sku ${item.sku_id} at location ${item.location_id}`,
      );
    }
  }

  await db.exec("BEGIN TRANSACTION");
  try {
    // 更新订单状态为已完成(3)，并记录发货时间
    await db.run("UPDATE outbound_orders SET status = '3', shipped_time = datetime('now') WHERE id = ?", id);

    // 扣减库存并记录日志
    for (const item of items) {
      const inv = await db.get<{ id: number; quantity: number }>(
        "SELECT id, quantity FROM inventory WHERE sku_id = ? AND location_id = ?",
        [item.sku_id, item.location_id],
      );
      await db.run(
        "UPDATE inventory SET quantity = ?, updated_at = datetime('now') WHERE id = ?",
        [inv!.quantity - item.quantity, inv!.id],
      );
      await db.run(
        "INSERT INTO inventory_logs (sku_id, location_id, change_qty, biz_type, biz_id, created_at) VALUES (?, ?, ?, 'OUTBOUND_SHIP', ?, datetime('now'))",
        [item.sku_id, item.location_id, -item.quantity, id],
      );
    }

    // 释放库位
    await releaseLocations(db, locationIds);

    await db.exec("COMMIT");

    // 创建通知 - 发货完成
    await createNotification(db, "outbound", "success", "出库单发货完成", `出库单 ${order?.code} 已完成发货`, "outbound_order", String(id));

    const updated = await db.get(
      "SELECT id, code, status, created_at FROM outbound_orders WHERE id = ?",
      id,
    );
    return res.json({ order: updated });
  } catch (_err) {
    await db.exec("ROLLBACK");
    return errorResponse(res, 500, "SERVER_ERROR", "ship failed");
  }
});
