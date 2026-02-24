import { Router } from "express";
import type { Database } from "sqlite";
import { getDb } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { randomUUID } from "crypto";

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

/**
 * 生成通知ID
 */
function generateId(): string {
  return randomUUID();
}

/**
 * 最近活动（仪表盘）
 * GET /notifications/recent?limit=10
 */
notificationRouter.get("/notifications/recent", async (req, res) => {
  const db = await getDb();
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

  const items = await db.all(
    `SELECT id, type, level, title, content, related_type as relatedType, related_id as relatedId, created_at as createdAt, read
     FROM notifications
     ORDER BY created_at DESC
     LIMIT ?`,
    limit,
  );

  return res.json({ items });
});

/**
 * 通知列表
 * GET /notifications?status=unread&limit=5
 * GET /notifications?page=1&pageSize=20
 */
notificationRouter.get("/notifications", async (req, res) => {
  const db = await getDb();
  const { status, page = "1", pageSize = "20", limit } = req.query as {
    status?: string;
    page?: string;
    pageSize?: string;
    limit?: string;
  };

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSizeNum = Math.min(50, Math.max(1, Number(pageSize) || 20));
  const offset = (pageNum - 1) * pageSizeNum;

  // 如果指定了limit（用于通知下拉），优先使用limit
  const effectiveLimit = limit ? Math.min(50, Math.max(1, Number(limit))) : pageSizeNum;
  const effectiveOffset = limit ? 0 : offset;

  const where: string[] = [];
  const params: (string | number)[] = [];

  if (status === "unread") {
    where.push("read = 0");
  }

  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  // 查询总数
  const countResult = await db.get<{ total: number }>(
    `SELECT COUNT(1) as total FROM notifications ${whereClause}`,
    params,
  );
  const total = countResult?.total || 0;

  // 未读数
  const unreadResult = await db.get<{ count: number }>(
    "SELECT COUNT(1) as count FROM notifications WHERE read = 0",
  );
  const unreadCount = unreadResult?.count || 0;

  // 查询列表
  const items = await db.all(
    `SELECT id, type, level, title, content, related_type as relatedType, related_id as relatedId, created_at as createdAt, read
     FROM notifications
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, effectiveLimit, effectiveOffset],
  );

  return res.json({
    items,
    total,
    page: pageNum,
    pageSize: pageSizeNum,
    unreadCount,
  });
});

/**
 * 标记已读
 * PUT /notifications/:id/read
 */
notificationRouter.put("/notifications/:id/read", async (req, res) => {
  const db = await getDb();
  const { id } = req.params;

  await db.run("UPDATE notifications SET read = 1 WHERE id = ?", id);

  return res.json({ ok: true });
});

/**
 * 全部已读
 * PUT /notifications/read-all
 */
notificationRouter.put("/notifications/read-all", async (_req, res) => {
  const db = await getDb();

  await db.run("UPDATE notifications SET read = 1 WHERE read = 0");

  return res.json({ ok: true });
});

/**
 * 创建通知（供内部调用）
 */
export async function createNotification(
  db: Database,
  type: "inbound" | "outbound" | "inventory" | "system",
  level: "info" | "success" | "warning" | "error",
  title: string,
  content?: string,
  relatedType?: "inbound_order" | "outbound_order" | "location" | "sku",
  relatedId?: string,
): Promise<void> {
  await db.run(
    `INSERT INTO notifications (id, type, level, title, content, related_type, related_id, created_at, read)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), 0)`,
    [generateId(), type, level, title, content || null, relatedType || null, relatedId || null],
  );
}
