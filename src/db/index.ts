import { open } from "sqlite";
import sqlite3 from "sqlite3";
import fs from "node:fs/promises";
import path from "node:path";
import { seedDemo } from "./seed.js";
import { migrate } from "./migrate.js";

let dbPromise: ReturnType<typeof open> | null = null;

const dbPath = process.env.DB_PATH || "./data/wms-demo.db";
const schemaPath = path.resolve(process.cwd(), "src/db/schema.sql");

export async function getDb() {
  if (!dbPromise) {
    dbPromise = open({
      filename: dbPath,
      driver: sqlite3.Database,
    });
  }
  return dbPromise;
}

export async function initDb() {
  const db = await getDb();
  await fs.mkdir(path.dirname(dbPath), { recursive: true });

  const schemaSql = await fs.readFile(schemaPath, "utf-8");
  await db.exec(schemaSql);

  // 运行数据库迁移
  await migrate(db);

  const shouldSeed = (process.env.SEED_DEMO || "true").toLowerCase() === "true";
  if (shouldSeed) {
    const row = await db.get<{ count: number }>(
      "SELECT COUNT(1) as count FROM users",
    );
    if (!row || row.count === 0) {
      await seedDemo(db);
    }
  }
}
