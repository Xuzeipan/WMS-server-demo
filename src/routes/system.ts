import { Router } from "express";
import bcrypt from "bcrypt";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { errorResponse } from "../utils/errors.js";

export const systemRouter = Router();

systemRouter.use(requireAuth);

systemRouter.get("/users", async (_req, res) => {
  const db = await getDb();
  const rows = await db.all(
    "SELECT id, username, role_id, created_at FROM users ORDER BY id DESC",
  );
  return res.json({ items: rows });
});

systemRouter.post("/users", async (req, res) => {
  const { username, password, roleId } = req.body || {};
  if (!username || !password || !roleId) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "username/password/roleId required",
    );
  }
  const db = await getDb();
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE username = ?",
    username,
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "username already exists");
  }
  const role = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM roles WHERE id = ?",
    roleId,
  );
  if (!role) {
    return errorResponse(res, 400, "BAD_REQUEST", "invalid roleId");
  }
  if (role.status === 0) {
    return errorResponse(res, 400, "ROLE_DISABLED", "无法分配已禁用的角色");
  }
  const hash = await bcrypt.hash(password, 10);
  const result = await db.run(
    "INSERT INTO users (username, password_hash, role_id, created_at) VALUES (?, ?, ?, datetime('now'))",
    [username, hash, roleId],
  );
  const row = await db.get(
    "SELECT id, username, role_id, created_at FROM users WHERE id = ?",
    result.lastID,
  );
  return res.status(201).json({ item: row });
});

systemRouter.put("/users/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { username, password, roleId } = req.body || {};
  if (!id || !username || !roleId) {
    return errorResponse(res, 400, "BAD_REQUEST", "id/username/roleId required");
  }
  const db = await getDb();
  const current = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE id = ?",
    id,
  );
  if (!current) {
    return errorResponse(res, 404, "NOT_FOUND", "user not found");
  }
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE username = ? AND id != ?",
    [username, id],
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "username already exists");
  }
  const role = await db.get<{ id: number; status: number }>(
    "SELECT id, status FROM roles WHERE id = ?",
    roleId,
  );
  if (!role) {
    return errorResponse(res, 400, "BAD_REQUEST", "invalid roleId");
  }
  if (role.status === 0) {
    return errorResponse(res, 400, "ROLE_DISABLED", "无法分配已禁用的角色");
  }
  if (password) {
    const hash = await bcrypt.hash(password, 10);
    await db.run(
      "UPDATE users SET username = ?, password_hash = ?, role_id = ? WHERE id = ?",
      [username, hash, roleId, id],
    );
  } else {
    await db.run(
      "UPDATE users SET username = ?, role_id = ? WHERE id = ?",
      [username, roleId, id],
    );
  }
  const row = await db.get(
    "SELECT id, username, role_id, created_at FROM users WHERE id = ?",
    id,
  );
  return res.json({ item: row });
});

systemRouter.delete("/users/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const row = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE id = ?",
    id,
  );
  if (!row) {
    return errorResponse(res, 404, "NOT_FOUND", "user not found");
  }
  await db.run("DELETE FROM users WHERE id = ?", id);
  return res.json({ ok: true });
});

systemRouter.get("/menus", async (_req, res) => {
  const db = await getDb();
  const rows = await db.all(
    "SELECT id, name, path, parent_id, sort, hidden FROM menus ORDER BY sort ASC, id ASC",
  );
  return res.json({ items: rows });
});

systemRouter.post("/menus", async (req, res) => {
  const { name, path, parentId, sort, hidden } = req.body || {};
  if (!name || !path) {
    return errorResponse(res, 400, "BAD_REQUEST", "name/path required");
  }
  const db = await getDb();
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM menus WHERE path = ?",
    path,
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "path already exists");
  }
  const result = await db.run(
    "INSERT INTO menus (name, path, parent_id, sort, hidden) VALUES (?, ?, ?, ?, ?)",
    [name, path, parentId ?? null, sort ?? 0, hidden ? 1 : 0],
  );
  const row = await db.get(
    "SELECT id, name, path, parent_id, sort, hidden FROM menus WHERE id = ?",
    result.lastID,
  );
  return res.status(201).json({ item: row });
});

systemRouter.put("/menus/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { name, path, parentId, sort, hidden } = req.body || {};
  if (!id || !name || !path) {
    return errorResponse(res, 400, "BAD_REQUEST", "id/name/path required");
  }
  const db = await getDb();
  const current = await db.get<{ id: number }>(
    "SELECT id FROM menus WHERE id = ?",
    id,
  );
  if (!current) {
    return errorResponse(res, 404, "NOT_FOUND", "menu not found");
  }
  const exists = await db.get<{ id: number }>(
    "SELECT id FROM menus WHERE path = ? AND id != ?",
    [path, id],
  );
  if (exists) {
    return errorResponse(res, 409, "DUPLICATE", "path already exists");
  }
  await db.run(
    "UPDATE menus SET name = ?, path = ?, parent_id = ?, sort = ?, hidden = ? WHERE id = ?",
    [name, path, parentId ?? null, sort ?? 0, hidden ? 1 : 0, id],
  );
  const row = await db.get(
    "SELECT id, name, path, parent_id, sort, hidden FROM menus WHERE id = ?",
    id,
  );
  return res.json({ item: row });
});

systemRouter.delete("/menus/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) {
    return errorResponse(res, 400, "BAD_REQUEST", "id required");
  }
  const db = await getDb();
  const row = await db.get<{ id: number }>(
    "SELECT id FROM menus WHERE id = ?",
    id,
  );
  if (!row) {
    return errorResponse(res, 404, "NOT_FOUND", "menu not found");
  }
  await db.run("DELETE FROM menus WHERE id = ?", id);
  await db.run("DELETE FROM role_menus WHERE menu_id = ?", id);
  return res.json({ ok: true });
});

