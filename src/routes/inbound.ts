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

export const inboundRouter = Router();

inboundRouter.use(requireAuth);

// 入库状态: 0待收货/1收货中/2已完成/3已取消

inboundRouter.get("/inbound-orders", async (req, res) => {
  const db = await getDb();
  const { code, status, dateFrom, dateTo } = req.query as {
    code?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  };

  let sql = "SELECT id, code, status, created_at FROM inbound_orders";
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

inboundRouter.get("/inbound-orders/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const order = await db.get(
    "SELECT id, code, status, created_at FROM inbound_orders WHERE id = ?",
    id,
  );
  if (!order) {
    return errorResponse(res, 404, "NOT_FOUND", "order not found");
  }

  // 查询状态标签
  const statusConfig = await db.get<{ label: string }>(
    "SELECT label FROM sys_status_config WHERE biz_type = 'INBOUND_ORDER' AND code = ? AND is_enabled = 1 AND deleted_at IS NULL",
    order.status,
  );
  order.status_label = statusConfig?.label || "";

  // 查询明细并关联SKU和库位信息（从明细表获取location_id）
  const items = await db.all(
    `SELECT
      i.id, i.order_id, i.sku_id, i.quantity,
      s.code as sku_code, s.name as sku_name,
      l.id as location_id, l.code as location_code, l.name as location_name
     FROM inbound_order_items i
     INNER JOIN skus s ON s.id = i.sku_id
     INNER JOIN locations l ON l.id = i.location_id
     WHERE i.order_id = ?
     ORDER BY i.id ASC`,
    id,
  );
  return res.json({ order, items });
});

/**
 * 创建入库单
 * POST /inbound-orders
 * 要求: 每个明细必须包含 skuId + locationId + quantity
 * 创建时立即锁定库位
 */
inboundRouter.post("/inbound-orders", async (req, res) => {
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
    "SELECT id FROM inbound_orders WHERE code = ?",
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

  await db.exec("BEGIN TRANSACTION");
  try {
    // 锁定库位
    const lockResult = await lockLocations(db, locationIds);
    if (!lockResult.success) {
      throw new Error(`LOCK_FAILED:${lockResult.failedLocationId}`);
    }

    // 创建入库单
    const result = await db.run(
      "INSERT INTO inbound_orders (code, status, created_at) VALUES (?, 0, datetime('now'))",
      [code],
    );
    const orderId = result.lastID;

    // 创建入库明细
    for (const item of items) {
      await db.run(
        "INSERT INTO inbound_order_items (order_id, sku_id, location_id, quantity) VALUES (?, ?, ?, ?)",
        [orderId, item.skuId, item.locationId, item.quantity],
      );
    }

    await db.exec("COMMIT");

    const order = await db.get(
      "SELECT id, code, status, created_at FROM inbound_orders WHERE id = ?",
      orderId,
    );
    const createdItems = await db.all(
      `SELECT i.id, i.order_id, i.sku_id, i.quantity, s.code as sku_code, s.name as sku_name,
        l.id as location_id, l.code as location_code, l.name as location_name
       FROM inbound_order_items i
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
 * 入库取消
 * PUT /inbound-orders/:id/cancel
 * 仅允许 status=0(待收货) 时取消，释放库位
 */
inboundRouter.put("/inbound-orders/:id/cancel", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const order = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM inbound_orders WHERE id = ?",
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
    "SELECT location_id FROM inbound_order_items WHERE order_id = ?",
    id,
  );
  const locationIds = [...new Set(items.map((i) => i.location_id))];

  await db.exec("BEGIN TRANSACTION");
  try {
    // 更新订单状态为已取消(3)
    await db.run("UPDATE inbound_orders SET status = '3' WHERE id = ?", id);

    // 释放库位
    await releaseLocations(db, locationIds);

    await db.exec("COMMIT");

    const updated = await db.get(
      "SELECT id, code, status, created_at FROM inbound_orders WHERE id = ?",
      id,
    );
    return res.json({ order: updated });
  } catch (_err) {
    await db.exec("ROLLBACK");
    return errorResponse(res, 500, "SERVER_ERROR", "cancel failed");
  }
});

/**
 * 收货中
 * PUT /inbound-orders/:id/receive
 * 状态: 0(待收货) -> 1(收货中)
 */
inboundRouter.put("/inbound-orders/:id/receive", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const order = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM inbound_orders WHERE id = ?",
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
      "order status must be 0 (pending)",
    );
  }
  await db.run("UPDATE inbound_orders SET status = '1' WHERE id = ?", id);
  const updated = await db.get(
    "SELECT id, code, status, created_at FROM inbound_orders WHERE id = ?",
    id,
  );
  // 创建通知 - 收货中
  await createNotification(db, "inbound", "info", "入库单开始收货", `入库单 ${updated?.code} 已开始收货`, "inbound_order", String(id));
  return res.json({ order: updated });
});

/**
 * 上架完成
 * PUT /inbound-orders/:id/putaway
 * 状态: 1(收货中) -> 2(已完成)
 * 增加库存，释放库位，记录库存日志
 */
inboundRouter.put("/inbound-orders/:id/putaway", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const order = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM inbound_orders WHERE id = ?",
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
      "order status must be 1 (receiving)",
    );
  }

  // 获取明细和库位信息
  const items = await db.all<
    { id: number; sku_id: number; location_id: number; quantity: number }[]
  >(
    "SELECT id, sku_id, location_id, quantity FROM inbound_order_items WHERE order_id = ?",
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

  await db.exec("BEGIN TRANSACTION");
  try {
    // 更新订单状态为已完成(2)，并记录上架时间
    await db.run("UPDATE inbound_orders SET status = '2', putaway_time = datetime('now') WHERE id = ?", id);

    // 获取订单信息用于通知
    const orderForNotify = await db.get<{ code: string }>(
      "SELECT code FROM inbound_orders WHERE id = ?",
      id,
    );

    // 增加库存并记录日志
    for (const item of items) {
      const inv = await db.get<{ id: number; quantity: number }>(
        "SELECT id, quantity FROM inventory WHERE sku_id = ? AND location_id = ?",
        [item.sku_id, item.location_id],
      );
      if (inv) {
        await db.run(
          "UPDATE inventory SET quantity = ?, updated_at = datetime('now') WHERE id = ?",
          [inv.quantity + item.quantity, inv.id],
        );
      } else {
        await db.run(
          "INSERT INTO inventory (sku_id, location_id, quantity, updated_at) VALUES (?, ?, ?, datetime('now'))",
          [item.sku_id, item.location_id, item.quantity],
        );
      }
      await db.run(
        "INSERT INTO inventory_logs (sku_id, location_id, change_qty, biz_type, biz_id, created_at) VALUES (?, ?, ?, 'INBOUND_PUTAWAY', ?, datetime('now'))",
        [item.sku_id, item.location_id, item.quantity, id],
      );
    }

    // 释放库位（锁定的库位变为占用或空闲）
    await releaseLocations(db, locationIds);

    await db.exec("COMMIT");

    // 创建通知 - 上架完成
    await createNotification(db, "inbound", "success", "入库单上架完成", `入库单 ${orderForNotify?.code} 已完成上架`, "inbound_order", String(id));

    const updated = await db.get(
      "SELECT id, code, status, created_at FROM inbound_orders WHERE id = ?",
      id,
    );
    return res.json({ order: updated });
  } catch (_err) {
    await db.exec("ROLLBACK");
    return errorResponse(res, 500, "SERVER_ERROR", "putaway failed");
  }
});
