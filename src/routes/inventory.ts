import { Router } from "express";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);

inventoryRouter.get("/inventory", async (req, res) => {
  const db = await getDb();
  const { skuCode, locationCode, page = "1", pageSize = "10" } = req.query as {
    skuCode?: string;
    locationCode?: string;
    page?: string;
    pageSize?: string;
  };

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSizeNum = Math.min(100, Math.max(1, Number(pageSize) || 10));
  const offset = (pageNum - 1) * pageSizeNum;

  const where: string[] = [];
  const params: Array<string> = [];
  if (skuCode) {
    where.push("s.code LIKE ?");
    params.push(`%${skuCode}%`);
  }
  if (locationCode) {
    where.push("l.code LIKE ?");
    params.push(`%${locationCode}%`);
  }

  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  // 查询总数
  const countSql = `
    SELECT COUNT(1) as total
    FROM inventory i
    INNER JOIN skus s ON s.id = i.sku_id
    INNER JOIN locations l ON l.id = i.location_id
    ${whereClause}
  `;
  const countResult = await db.get<{ total: number }>(countSql, params);
  const total = countResult?.total || 0;

  // 查询列表
  const sql = `
    SELECT
      i.id, i.sku_id as skuId, s.code as skuCode, s.name as skuName,
      i.location_id as locationId, l.code as locationCode,
      i.quantity, i.updated_at
    FROM inventory i
    INNER JOIN skus s ON s.id = i.sku_id
    INNER JOIN locations l ON l.id = i.location_id
    ${whereClause}
    ORDER BY i.id DESC
    LIMIT ? OFFSET ?
  `;

  const rows = await db.all(sql, [...params, pageSizeNum, offset]);
  return res.json({
    items: rows,
    total,
    page: pageNum,
    pageSize: pageSizeNum,
  });
});

/**
 * 库存统计摘要（看板卡片数据）
 * GET /inventory/summary
 */
inventoryRouter.get("/inventory/summary", async (_req, res) => {
  const db = await getDb();

  // 1. 在库SKU数（按 sku_id 去重）
  const skuCountResult = await db.get<{ count: number }>(
    "SELECT COUNT(DISTINCT sku_id) as count FROM inventory",
  );
  const skuCount = skuCountResult?.count || 0;

  // 2. 库存总量
  const totalQtyResult = await db.get<{ total: number }>(
    "SELECT SUM(quantity) as total FROM inventory",
  );
  const totalQuantity = totalQtyResult?.total || 0;

  // 3. 低库存预警数量（暂无阈值字段，返回 0，后续可扩展）
  // TODO: 添加 sku.min_stock 阈值字段后，统计 quantity < min_stock 的 SKU 数
  const lowStockCount = 0;

  // 4. 冻结库存数量（暂无冻结字段，返回 0，后续可扩展）
  // TODO: 添加 inventory.frozen_quantity 或冻结状态后统计
  const frozenQuantity = 0;

  return res.json({
    skuCount,
    totalQuantity,
    lowStockCount,
    frozenQuantity,
  });
});

inventoryRouter.get("/inventory/logs", async (req, res) => {
  const db = await getDb();
  const { skuId, locationId, bizId } = req.query;

  const where: string[] = [];
  const params: Array<number> = [];
  if (skuId) {
    where.push("l.sku_id = ?");
    params.push(Number(skuId));
  }
  if (locationId) {
    where.push("l.location_id = ?");
    params.push(Number(locationId));
  }
  if (bizId) {
    where.push("l.biz_id = ?");
    params.push(Number(bizId));
  }

  const sql = `
    SELECT
      l.id, l.sku_id, s.code as sku_code, s.name as sku_name,
      l.location_id, lo.code as location_code, lo.name as location_name,
      l.change_qty, l.biz_type, l.biz_id, l.created_at
    FROM inventory_logs l
    INNER JOIN skus s ON s.id = l.sku_id
    INNER JOIN locations lo ON lo.id = l.location_id
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY l.id DESC
  `;

  const rows = await db.all(sql, params);
  return res.json({ items: rows });
});
