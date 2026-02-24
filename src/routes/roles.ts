import { Router } from "express";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { errorResponse } from "../utils/errors.js";

export const roleRouter = Router();

roleRouter.use(requireAuth);

/**
 * 角色列表
 * GET /api/roles
 * 支持 ?status=1 过滤启用角色
 */
roleRouter.get("/roles", async (req, res) => {
  const { status } = req.query as { status?: string };
  const db = await getDb();

  let sql = `SELECT id, code, name, description, status, created_at, updated_at
     FROM roles`;
  const params: (string | number)[] = [];

  if (status !== undefined) {
    sql += " WHERE status = ?";
    params.push(status);
  }

  sql += " ORDER BY id ASC";

  const rows = await db.all<
    Array<{
      id: number;
      code: string;
      name: string;
      description: string | null;
      status: number;
      created_at: string;
      updated_at: string;
    }>
  >(sql, params);

  const items = rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  return res.json({ items });
});

/**
 * 启用角色列表（供下拉选择）
 * GET /api/roles/active
 */
roleRouter.get("/roles/active", async (_req, res) => {
  const db = await getDb();
  const rows = await db.all<
    Array<{
      id: number;
      code: string;
      name: string;
      description: string | null;
      status: number;
      created_at: string;
      updated_at: string;
    }>
  >(
    `SELECT id, code, name, description, status, created_at, updated_at
     FROM roles WHERE status = 1
     ORDER BY id ASC`
  );

  const items = rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  return res.json({ items });
});

/**
 * 角色详情（含菜单权限）
 * GET /api/roles/:id
 */
roleRouter.get("/roles/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const role = await db.get<{
    id: number;
    code: string;
    name: string;
    description: string | null;
    status: number;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, code, name, description, status, created_at, updated_at
     FROM roles WHERE id = ?`,
    id
  );

  if (!role) {
    return errorResponse(res, 404, "NOT_FOUND", "role not found");
  }

  // 查询角色关联的菜单ID
  const menuRows = await db.all<Array<{ menu_id: number }>>(
    "SELECT menu_id FROM role_menus WHERE role_id = ?",
    id
  );
  const menuIds = menuRows.map((r) => r.menu_id);

  return res.json({
    role: {
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      status: role.status,
      createdAt: role.created_at,
      updatedAt: role.updated_at,
    },
    menuIds,
  });
});

/**
 * 新增角色
 * POST /api/roles
 */
roleRouter.post("/roles", async (req, res) => {
  const { code, name, description, status = 1, menuIds = [] } = req.body || {};

  if (!code || !name) {
    return errorResponse(res, 400, "BAD_REQUEST", "code and name required");
  }

  const db = await getDb();

  // 检查 code 唯一性
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM roles WHERE code = ?",
    code
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "role code already exists");
  }

  const now = new Date().toISOString();

  await db.exec("BEGIN TRANSACTION");
  try {
    const result = await db.run(
      `INSERT INTO roles (code, name, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [code, name, description || null, status ? 1 : 0, now, now]
    );

    const roleId = result.lastID;

    // 插入角色菜单关联
    if (Array.isArray(menuIds) && menuIds.length > 0) {
      for (const menuId of menuIds) {
        await db.run(
          "INSERT INTO role_menus (role_id, menu_id) VALUES (?, ?)",
          [roleId, menuId]
        );
      }
    }

    await db.exec("COMMIT");

    const role = await db.get<{
      id: number;
      code: string;
      name: string;
      description: string | null;
      status: number;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, code, name, description, status, created_at, updated_at
       FROM roles WHERE id = ?`,
      roleId
    );

    return res.status(201).json({
      role: {
        id: role!.id,
        code: role!.code,
        name: role!.name,
        description: role!.description,
        status: role!.status,
        createdAt: role!.created_at,
        updatedAt: role!.updated_at,
      },
      menuIds,
    });
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
});

/**
 * 编辑角色
 * PUT /api/roles/:id
 */
roleRouter.put("/roles/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const { code, name, description, status, menuIds } = req.body || {};

  const db = await getDb();
  const existing = await db.get<{ id: number }>(
    "SELECT id FROM roles WHERE id = ?",
    id
  );
  if (!existing) {
    return errorResponse(res, 404, "NOT_FOUND", "role not found");
  }

  // 如果修改了 code，检查唯一性
  if (code) {
    const codeExists = await db.get<{ id: number }>(
      "SELECT id FROM roles WHERE code = ? AND id != ?",
      [code, id]
    );
    if (codeExists) {
      return errorResponse(res, 409, "DUPLICATE", "role code already exists");
    }
  }

  const now = new Date().toISOString();

  await db.exec("BEGIN TRANSACTION");
  try {
    // 构建更新字段
    const updates: string[] = [];
    const params: (string | number | null)[] = [];

    if (code !== undefined) {
      updates.push("code = ?");
      params.push(code);
    }
    if (name !== undefined) {
      updates.push("name = ?");
      params.push(name);
    }
    if (description !== undefined) {
      updates.push("description = ?");
      params.push(description);
    }
    if (status !== undefined) {
      updates.push("status = ?");
      params.push(status ? 1 : 0);
    }
    updates.push("updated_at = ?");
    params.push(now);
    params.push(id);

    if (updates.length > 1) {
      await db.run(
        `UPDATE roles SET ${updates.join(", ")} WHERE id = ?`,
        params
      );
    }

    // 更新菜单权限
    if (Array.isArray(menuIds)) {
      // 删除旧的关联
      await db.run("DELETE FROM role_menus WHERE role_id = ?", id);
      // 插入新的关联
      for (const menuId of menuIds) {
        await db.run(
          "INSERT INTO role_menus (role_id, menu_id) VALUES (?, ?)",
          [id, menuId]
        );
      }
    }

    await db.exec("COMMIT");

    const role = await db.get<{
      id: number;
      code: string;
      name: string;
      description: string | null;
      status: number;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, code, name, description, status, created_at, updated_at
       FROM roles WHERE id = ?`,
      id
    );

    // 查询更新后的菜单ID
    const menuRows = await db.all<Array<{ menu_id: number }>>(
      "SELECT menu_id FROM role_menus WHERE role_id = ?",
      id
    );
    const updatedMenuIds = menuRows.map((r) => r.menu_id);

    return res.json({
      role: {
        id: role!.id,
        code: role!.code,
        name: role!.name,
        description: role!.description,
        status: role!.status,
        createdAt: role!.created_at,
        updatedAt: role!.updated_at,
      },
      menuIds: updatedMenuIds,
    });
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
});

/**
 * 删除角色
 * DELETE /api/roles/:id
 */
roleRouter.delete("/roles/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const existing = await db.get<{ id: number }>(
    "SELECT id FROM roles WHERE id = ?",
    id
  );
  if (!existing) {
    return errorResponse(res, 404, "NOT_FOUND", "role not found");
  }

  // 检查是否有用户在使用该角色
  const userCount = await db.get<{ count: number }>(
    "SELECT COUNT(1) as count FROM users WHERE role_id = ?",
    id
  );
  if (userCount && userCount.count > 0) {
    return errorResponse(
      res,
      400,
      "IN_USE",
      "role is in use by users, cannot delete"
    );
  }

  await db.exec("BEGIN TRANSACTION");
  try {
    // 删除角色菜单关联
    await db.run("DELETE FROM role_menus WHERE role_id = ?", id);
    // 删除角色
    await db.run("DELETE FROM roles WHERE id = ?", id);

    await db.exec("COMMIT");
    return res.json({ ok: true });
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
});

/**
 * 获取角色菜单权限
 * GET /api/roles/:id/menus
 */
roleRouter.get("/roles/:id/menus", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const db = await getDb();
  const role = await db.get<{ id: number }>(
    "SELECT id FROM roles WHERE id = ?",
    id,
  );
  if (!role) {
    return errorResponse(res, 404, "NOT_FOUND", "role not found");
  }

  const menuRows = await db.all<Array<{ menu_id: number }>>(
    "SELECT menu_id FROM role_menus WHERE role_id = ?",
    id,
  );
  const menuIds = menuRows.map((r) => r.menu_id);

  return res.json({ menuIds });
});

/**
 * 设置角色菜单权限
 * PUT /api/roles/:id/menus
 */
roleRouter.put("/roles/:id/menus", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }

  const { menuIds } = req.body || {};
  if (!Array.isArray(menuIds)) {
    return errorResponse(res, 400, "BAD_REQUEST", "menuIds must be an array");
  }

  const db = await getDb();
  const existing = await db.get<{ id: number }>(
    "SELECT id FROM roles WHERE id = ?",
    id
  );
  if (!existing) {
    return errorResponse(res, 404, "NOT_FOUND", "role not found");
  }

  await db.exec("BEGIN TRANSACTION");
  try {
    // 删除旧的关联
    await db.run("DELETE FROM role_menus WHERE role_id = ?", id);
    // 插入新的关联
    for (const menuId of menuIds) {
      await db.run(
        "INSERT INTO role_menus (role_id, menu_id) VALUES (?, ?)",
        [id, menuId]
      );
    }

    await db.exec("COMMIT");
    return res.json({ ok: true, menuIds });
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
});

/**
 * 菜单树
 * GET /api/menus
 * 返回字段：id, name, path, permission, parentId, sort, hidden, children
 * 排序规则：根节点按 sort,id 排序，子节点 children 内部也按 sort,id 排序
 */
roleRouter.get("/menus", async (_req, res) => {
  const db = await getDb();
  const rows = await db.all<
    Array<{
      id: number;
      name: string;
      path: string;
      permission: string | null;
      parent_id: number | null;
      sort: number;
      hidden: number;
    }>
  >(
    `SELECT id, name, path, permission, parent_id, sort, hidden
     FROM menus
     ORDER BY sort ASC, id ASC`
  );

  // 构建树结构
  const menuMap = new Map<
    number,
    {
      id: number;
      name: string;
      path: string;
      permission: string | null;
      parentId: number | null;
      sort: number;
      hidden: boolean;
      children: any[];
    }
  >();

  // 先创建所有节点
  for (const row of rows) {
    menuMap.set(row.id, {
      id: row.id,
      name: row.name,
      path: row.path,
      permission: row.permission,
      parentId: row.parent_id,
      sort: row.sort,
      hidden: !!row.hidden,
      children: [],
    });
  }

  // 构建树
  const tree: any[] = [];
  for (const node of menuMap.values()) {
    if (node.parentId === null) {
      tree.push(node);
    } else {
      const parent = menuMap.get(node.parentId);
      if (parent) {
        parent.children.push(node);
      }
    }
  }

  // 对每个节点的 children 进行排序
  const sortChildren = (nodes: any[]) => {
    nodes.sort((a, b) => {
      if (a.sort !== b.sort) return a.sort - b.sort;
      return a.id - b.id;
    });
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        sortChildren(node.children);
      }
    }
  };
  sortChildren(tree);

  return res.json({ items: tree });
});

/**
 * 菜单列表（扁平）
 * GET /api/menus/list
 * 返回字段：id, name, path, permission, parentId, sort, hidden
 * 排序：按 sort ASC, id ASC（方便前端稳定构树）
 */
roleRouter.get("/menus/list", async (_req, res) => {
  const db = await getDb();
  const rows = await db.all<
    Array<{
      id: number;
      name: string;
      path: string;
      permission: string | null;
      parent_id: number | null;
      sort: number;
      hidden: number;
    }>
  >(
    `SELECT id, name, path, permission, parent_id, sort, hidden
     FROM menus
     ORDER BY sort ASC, id ASC`
  );

  // 转换为前端友好格式，统一使用 parentId
  const items = rows.map((r) => ({
    id: r.id,
    name: r.name,
    path: r.path,
    permission: r.permission,
    parentId: r.parent_id,
    sort: r.sort,
    hidden: !!r.hidden,
  }));

  return res.json({ items });
});
