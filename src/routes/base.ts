import { Router } from "express";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { errorResponse } from "../utils/errors.js";
import { BizType, BIZ_TYPE_LIST, isValidBizType } from "../constants/biz-type.js";
import {
  getCache,
  setCache,
  clearCache,
  clearAllCache,
} from "../services/cache.js";

export const baseRouter = Router();

baseRouter.use(requireAuth);

baseRouter.get("/skus", async (req, res) => {
  const db = await getDb();
  const { status, code, name } = req.query as {
    status?: string;
    code?: string;
    name?: string;
  };

  let sql = "SELECT id, code, name, unit, status, created_at FROM skus";
  const params: (string | number)[] = [];
  const conditions: string[] = [];

  if (status !== undefined) {
    conditions.push("status = ?");
    params.push(parseInt(status, 10));
  }

  if (code) {
    conditions.push("code LIKE ?");
    params.push(`%${code}%`);
  }

  if (name) {
    conditions.push("name LIKE ?");
    params.push(`%${name}%`);
  }

  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }

  sql += " ORDER BY id DESC";

  const rows = await db.all(sql, params);
  return res.json({ items: rows });
});

baseRouter.post("/skus", async (req, res) => {
  const { code, name, unit, status } = req.body || {};
  if (!code || !name || !unit) {
    return errorResponse(res, 400, "BAD_REQUEST", "code/name/unit required");
  }

  const db = await getDb();
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM skus WHERE code = ?",
    code,
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "code already exists");
  }

  const finalStatus = status !== undefined ? status : '1';
  const result = await db.run(
    "INSERT INTO skus (code, name, unit, status, created_at) VALUES (?, ?, ?, ?, datetime('now'))",
    [code, name, unit, finalStatus],
  );

  const row = await db.get(
    "SELECT id, code, name, unit, status, created_at FROM skus WHERE id = ?",
    result.lastID,
  );
  return res.status(201).json({ item: row });
});

baseRouter.put("/skus/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { code, name, unit, status } = req.body || {};
  if (!id || !code || !name || !unit) {
    return errorResponse(res, 400, "BAD_REQUEST", "id/code/name/unit required");
  }

  const db = await getDb();
  const current = await db.get<{ id: number }>(
    "SELECT id FROM skus WHERE id = ?",
    id,
  );
  if (!current) {
    return errorResponse(res, 404, "NOT_FOUND", "sku not found");
  }

  const exists = await db.get<{ id: number }>(
    "SELECT id FROM skus WHERE code = ? AND id != ?",
    [code, id],
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "code already exists");
  }

  const updateFields: string[] = ["code = ?", "name = ?", "unit = ?"];
  const params: (string | number)[] = [code, name, unit];

  if (status !== undefined) {
    updateFields.push("status = ?");
    params.push(status);
  }
  params.push(id);

  await db.run(
    `UPDATE skus SET ${updateFields.join(", ")} WHERE id = ?`,
    params,
  );

  const row = await db.get(
    "SELECT id, code, name, unit, status, created_at FROM skus WHERE id = ?",
    id,
  );
  return res.json({ item: row });
});

baseRouter.delete("/skus/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const row = await db.get<{ id: number }>(
    "SELECT id FROM skus WHERE id = ?",
    id,
  );
  if (!row) {
    return errorResponse(res, 404, "NOT_FOUND", "sku not found");
  }
  await db.run("DELETE FROM skus WHERE id = ?", id);
  return res.json({ ok: true });
});

baseRouter.get("/locations", async (req, res) => {
  const db = await getDb();
  const { code, status } = req.query as {
    code?: string;
    status?: string;
  };

  let sql = "SELECT id, code, name, status, created_at FROM locations";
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

  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }

  sql += " ORDER BY id DESC";

  const rows = await db.all(sql, params);
  return res.json({ items: rows });
});

baseRouter.post("/locations", async (req, res) => {
  const { code, name, status } = req.body || {};
  if (!code || !name) {
    return errorResponse(res, 400, "BAD_REQUEST", "code/name required");
  }

  const db = await getDb();
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM locations WHERE code = ?",
    code,
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "code already exists");
  }

  const finalStatus = status || "0";
  await db.run(
    "INSERT INTO locations (code, name, status, created_at) VALUES (?, ?, ?, datetime('now'))",
    [code, name, finalStatus],
  );

  const row = await db.get(
    "SELECT id, code, name, status, created_at FROM locations WHERE code = ?",
    code,
  );
  return res.status(201).json({ item: row });
});

baseRouter.put("/locations/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { code, name, status } = req.body || {};
  if (!id || !code || !name || !status) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "id/code/name/status required",
    );
  }

  const db = await getDb();
  const current = await db.get<{ id: number }>(
    "SELECT id FROM locations WHERE id = ?",
    id,
  );
  if (!current) {
    return errorResponse(res, 404, "NOT_FOUND", "location not found");
  }

  const exists = await db.get<{ id: number }>(
    "SELECT id FROM locations WHERE code = ? AND id != ?",
    [code, id],
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "code already exists");
  }

  await db.run(
    "UPDATE locations SET code = ?, name = ?, status = ? WHERE id = ?",
    [code, name, status, id],
  );

  const row = await db.get(
    "SELECT id, code, name, status, created_at FROM locations WHERE id = ?",
    id,
  );
  return res.json({ item: row });
});

baseRouter.delete("/locations/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const row = await db.get<{ id: number }>(
    "SELECT id FROM locations WHERE id = ?",
    id,
  );
  if (!row) {
    return errorResponse(res, 404, "NOT_FOUND", "location not found");
  }
  await db.run("DELETE FROM locations WHERE id = ?", id);
  return res.json({ ok: true });
});

// ==================== 状态配置 ====================

interface StatusConfigRow {
  id: number;
  biz_type: string;
  code: number;
  label: string;
  sort: number;
  is_default: number;
  is_enabled: number;
  remark: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * 获取所有业务类型列表
 */
baseRouter.get("/status-config/biz-types", async (_req, res) => {
  return res.json({ items: BIZ_TYPE_LIST });
});

/**
 * 获取状态配置列表（按 biz_type 缓存）
 */
baseRouter.get("/status-config/list", async (req, res) => {
  const { bizType } = req.query as { bizType?: string };

  if (!bizType) {
    return errorResponse(res, 400, "BAD_REQUEST", "bizType required");
  }

  if (!isValidBizType(bizType)) {
    return errorResponse(
      res,
      400,
      "INVALID_BIZ_TYPE",
      `Invalid bizType: ${bizType}. Valid values: ${BIZ_TYPE_LIST.join(", ")}`,
    );
  }

  // 尝试从缓存获取
  const cached = getCache<StatusConfigRow[]>(`${bizType}:list`);
  if (cached) {
    return res.json({ items: cached, fromCache: true });
  }

  const db = await getDb();
  const rows = await db.all<StatusConfigRow>(
    "SELECT id, biz_type, code, label, sort, is_default, is_enabled, remark, created_at, updated_at FROM sys_status_config WHERE biz_type = ? AND deleted_at IS NULL AND is_enabled = 1 ORDER BY sort ASC, code ASC",
    bizType,
  );

  // 设置缓存
  setCache(`${bizType}:list`, rows);

  return res.json({ items: rows, fromCache: false });
});

/**
 * 获取状态配置映射（code -> label）
 */
baseRouter.get("/status-config/map", async (req, res) => {
  const { bizType } = req.query as { bizType?: string };

  if (!bizType) {
    return errorResponse(res, 400, "BAD_REQUEST", "bizType required");
  }

  if (!isValidBizType(bizType)) {
    return errorResponse(
      res,
      400,
      "INVALID_BIZ_TYPE",
      `Invalid bizType: ${bizType}. Valid values: ${BIZ_TYPE_LIST.join(", ")}`,
    );
  }

  // 尝试从缓存获取
  const cached = getCache<Record<number, string>>(`${bizType}:map`);
  if (cached) {
    return res.json({ map: cached, fromCache: true });
  }

  const db = await getDb();
  const rows = await db.all<{ code: number; label: string }[]>(
    "SELECT code, label FROM sys_status_config WHERE biz_type = ? AND deleted_at IS NULL AND is_enabled = 1 ORDER BY sort ASC, code ASC",
    bizType,
  );

  const map: Record<number, string> = {};
  for (const row of rows) {
    map[row.code] = row.label;
  }

  // 设置缓存
  setCache(`${bizType}:map`, map);

  return res.json({ map, fromCache: false });
});

/**
 * 获取所有状态配置（含分页）
 */
baseRouter.get("/status-config", async (req, res) => {
  const db = await getDb();
  const { bizType, page = "1", pageSize = "50" } = req.query as {
    bizType?: string;
    page?: string;
    pageSize?: string;
  };

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const size = Math.min(100, Math.max(1, parseInt(pageSize, 10) || 50));
  const offset = (pageNum - 1) * size;

  let whereClause = "WHERE deleted_at IS NULL";
  const params: (string | number)[] = [];

  if (bizType && isValidBizType(bizType)) {
    whereClause += " AND biz_type = ?";
    params.push(bizType);
  }

  const [rows, countResult] = await Promise.all([
    db.all<StatusConfigRow>(
      `SELECT id, biz_type, code, label, sort, is_default, is_enabled, remark, created_at, updated_at FROM sys_status_config ${whereClause} ORDER BY biz_type, sort, code LIMIT ? OFFSET ?`,
      [...params, size, offset],
    ),
    db.get<{ count: number }>(
      `SELECT COUNT(1) as count FROM sys_status_config ${whereClause}`,
      ...params,
    ),
  ]);

  return res.json({
    items: rows,
    total: countResult?.count || 0,
    page: pageNum,
    pageSize: size,
  });
});

/**
 * 创建状态配置
 */
baseRouter.post("/status-config", async (req, res) => {
  const { bizType, code, label, sort, isDefault, isEnabled, remark } = req.body as {
    bizType?: string;
    code?: number;
    label?: string;
    sort?: number;
    isDefault?: boolean;
    isEnabled?: boolean;
    remark?: string;
  };

  // 参数校验（code 可以为 0，所以用 undefined 判断）
  if (!bizType || code === undefined || code === null || !label) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "bizType, code, label are required",
    );
  }

  if (!isValidBizType(bizType)) {
    return errorResponse(
      res,
      400,
      "INVALID_BIZ_TYPE",
      `Invalid bizType: ${bizType}. Valid values: ${BIZ_TYPE_LIST.join(", ")}`,
    );
  }

  if (typeof code !== "number" || !Number.isInteger(code)) {
    return errorResponse(res, 400, "BAD_REQUEST", "code must be an integer");
  }

  const db = await getDb();

  // 检查 biz_type + code 是否已存在
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM sys_status_config WHERE biz_type = ? AND code = ? AND deleted_at IS NULL",
    [bizType, code],
  );
  if (exists) {
    return errorResponse(
      res,
      409,
      "DUPLICATE",
      `status config already exists for bizType=${bizType}, code=${code}`,
    );
  }

  const result = await db.run(
    `INSERT INTO sys_status_config (biz_type, code, label, sort, is_default, is_enabled, remark, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
    [
      bizType,
      code,
      label,
      sort ?? 0,
      isDefault ? 1 : 0,
      isEnabled ?? true ? 1 : 0,
      remark ?? null,
    ],
  );

  const row = await db.get<StatusConfigRow>(
    "SELECT * FROM sys_status_config WHERE id = ?",
    result.lastID,
  );

  // 清除缓存
  clearCache(`${bizType}:list`);
  clearCache(`${bizType}:map`);

  return res.status(201).json({ item: row });
});

/**
 * 更新状态配置
 */
baseRouter.put("/status-config/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const { label, sort, isDefault, isEnabled, remark } = req.body as {
    label?: string;
    sort?: number;
    isDefault?: boolean;
    isEnabled?: boolean;
    remark?: string;
  };

  const db = await getDb();

  const current = await db.get<StatusConfigRow>(
    "SELECT * FROM sys_status_config WHERE id = ? AND deleted_at IS NULL",
    id,
  );
  if (!current) {
    return errorResponse(res, 404, "NOT_FOUND", "status config not found");
  }

  await db.run(
    `UPDATE sys_status_config
     SET label = ?, sort = ?, is_default = ?, is_enabled = ?, remark = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [
      label ?? current.label,
      sort ?? current.sort,
      isDefault !== undefined ? (isDefault ? 1 : 0) : current.is_default,
      isEnabled !== undefined ? (isEnabled ? 1 : 0) : current.is_enabled,
      remark ?? current.remark,
      id,
    ],
  );

  const row = await db.get<StatusConfigRow>(
    "SELECT * FROM sys_status_config WHERE id = ?",
    id,
  );

  // 清除缓存
  clearCache(`${current.biz_type}:list`);
  clearCache(`${current.biz_type}:map`);

  return res.json({ item: row });
});

/**
 * 软删除状态配置
 */
baseRouter.delete("/status-config/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();

  const current = await db.get<{ biz_type: string }>(
    "SELECT biz_type FROM sys_status_config WHERE id = ? AND deleted_at IS NULL",
    id,
  );
  if (!current) {
    return errorResponse(res, 404, "NOT_FOUND", "status config not found");
  }

  await db.run(
    "UPDATE sys_status_config SET deleted_at = datetime('now') WHERE id = ?",
    id,
  );

  // 清除缓存
  clearCache(`${current.biz_type}:list`);
  clearCache(`${current.biz_type}:map`);

  return res.json({ ok: true });
});
