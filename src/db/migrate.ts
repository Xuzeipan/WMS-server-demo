import type { Database } from "sqlite";
import { getDb } from "./index.js";

/**
 * 数据库迁移脚本
 * 处理 roles 表和 menus 表的结构变更
 */
export async function migrate(db: Database) {
  console.log("[db] running migrations...");

  await db.exec("BEGIN TRANSACTION");
  try {
    // 1. 检查并添加 roles 表的新列
    const roleColumns = await db.all<{ name: string }[]>(
      "PRAGMA table_info(roles)"
    );
    const roleColumnNames = roleColumns.map((c) => c.name);

    // 添加 code 列
    if (!roleColumnNames.includes("code")) {
      await db.exec("ALTER TABLE roles ADD COLUMN code TEXT");
      console.log("[db] added roles.code column");
    }

    // 添加 description 列
    if (!roleColumnNames.includes("description")) {
      await db.exec("ALTER TABLE roles ADD COLUMN description TEXT");
      console.log("[db] added roles.description column");
    }

    // 添加 status 列
    if (!roleColumnNames.includes("status")) {
      await db.exec("ALTER TABLE roles ADD COLUMN status INTEGER DEFAULT 1");
      console.log("[db] added roles.status column");
    }

    // 添加 created_at 列
    if (!roleColumnNames.includes("created_at")) {
      await db.exec("ALTER TABLE roles ADD COLUMN created_at TEXT");
      console.log("[db] added roles.created_at column");
    }

    // 添加 updated_at 列
    if (!roleColumnNames.includes("updated_at")) {
      await db.exec("ALTER TABLE roles ADD COLUMN updated_at TEXT");
      console.log("[db] added roles.updated_at column");
    }

    // 2. 为现有角色补全数据
    const now = new Date().toISOString();
    const roles = await db.all<{ id: number; name: string }[]>(
      "SELECT id, name FROM roles"
    );

    for (const role of roles) {
      const code = role.name.toUpperCase().replace(/\s+/g, "_");
      await db.run(
        `UPDATE roles SET
          code = COALESCE(code, ?),
          status = COALESCE(status, 1),
          created_at = COALESCE(created_at, ?),
          updated_at = COALESCE(updated_at, ?)
         WHERE id = ?`,
        [code, now, now, role.id]
      );
    }
    console.log(`[db] migrated ${roles.length} roles`);

    // 3. 添加 menus 表的 permission 列
    const menuColumns = await db.all<{ name: string }[]>(
      "PRAGMA table_info(menus)"
    );
    const menuColumnNames = menuColumns.map((c) => c.name);

    if (!menuColumnNames.includes("permission")) {
      await db.exec("ALTER TABLE menus ADD COLUMN permission TEXT");
      console.log("[db] added menus.permission column");
    }

    // 4. 添加 menus 表的 hidden 列（默认0，非隐藏）
    if (!menuColumnNames.includes("hidden")) {
      await db.exec("ALTER TABLE menus ADD COLUMN hidden INTEGER DEFAULT 0");
      console.log("[db] added menus.hidden column");
    }

    await db.exec("COMMIT");
    console.log("[db] migrations completed");
  } catch (error) {
    await db.exec("ROLLBACK");
    throw error;
  }
}

// 独立运行迁移
if (import.meta.url === new URL(process.argv[1], "file://").href) {
  const db = await getDb();
  await migrate(db);
  console.log("[db] migrate done");
  process.exit(0);
}
