import type { Database } from "sqlite";

/**
 * WMS 数据库初始化数据
 * 生成时间: 2026-02-24
 * 从当前数据库备份导出
 */

export async function seedDemo(db: Database) {
  await db.exec("BEGIN TRANSACTION");
  try {
    const now = new Date().toISOString();

    // 1. Roles (角色)
    await db.run(
      `INSERT INTO roles (id, code, name, description, status, created_at, updated_at) VALUES
        (1, 'SYSTEM_ADMIN', '系统管理员', '拥有系统所有权限', 1, ?, ?),
        (2, 'WAREHOUSE_ADMIN', '仓库管理员', '管理仓库日常操作', 1, ?, ?),
        (4, 'PERSONAL_ADMIN', '人事管理员', '人员管理', 1, ?, ?)`,
      [now, now, now, now, now, now]
    );

    // 2. Users (用户) - 密码已使用 bcrypt 加密
    await db.run(
      `INSERT INTO users (id, username, password_hash, role_id, created_at) VALUES
        (1, 'admin', '$2b$10$RUIq1MgOBC0uLgrsLKMhBOmyr.YyWKMT9NAP93AFG1sjgsJEKrUJ.', 1, datetime('now')),
        (2, 'warehouse', '$2b$10$A4v3KpvYRV5ekmpXXs7Xl.r1yac5aNXCCI/xfGI8V3DGfqFnLPW.q', 2, datetime('now')),
        (3, 'adminxzp', '$2b$10$RAIrj5gDHV8jstfANgEJVuglIMbbocHEVa2eWyEo3YH19c6gg5tJa', 1, datetime('now')),
        (4, 'warehousexzp', '$2b$10$o22aYdR.fSdGThN4RaC6E.vcGmg5mSJ9q4dMGOXfI3XRihKLFHzRu', 2, datetime('now')),
        (5, 'testuser2updated', '$2b$10$t7ocaWZPMngesesdL0RxcuRwIu4k/nkp2LsC1xk/bhlCRWYqAjMx2', 1, datetime('now')),
        (6, 'hr', '$2b$10$AnLy3HgifDvobk3JcDTLRu3Gvrd.yX/eG3eUWLf018S77DLeaaEl.', 4, datetime('now'))`
    );

    // 3. Menus (菜单) - hidden: 0=显示, 1=隐藏
    await db.run(
      `INSERT INTO menus (id, name, path, permission, parent_id, sort, hidden) VALUES
        (1, 'Dashboard', '/dashboard', NULL, NULL, 1, 0),
        (2, '基础数据', '/base', NULL, NULL, 10, 0),
        (3, 'SKU 管理', '/base/sku', NULL, 2, 11, 0),
        (4, '库位管理', '/base/location', NULL, 2, 12, 0),
        (5, '入库管理', '/inbound', NULL, NULL, 20, 0),
        (6, '入库单列表', '/inbound/order', NULL, 5, 21, 0),
        (7, '入库单详情', '/inbound/detail', NULL, 5, 22, 1),
        (8, '库存管理', '/inventory', NULL, NULL, 30, 0),
        (9, '库存看板', '/inventory/list', NULL, 8, 31, 0),
        (10, '系统管理', '/system', NULL, NULL, 90, 0),
        (11, '用户管理', '/system/user', NULL, 10, 91, 0),
        (12, '菜单管理', '/system/menu', NULL, 10, 93, 0),
        (13, '角色管理', '/system/role', NULL, 10, 92, 0),
        (14, '出库管理', '/outbound', NULL, NULL, 25, 0),
        (15, '出库单列表', '/outbound/order', NULL, 14, 26, 0),
        (16, '出库单详情', '/outbound/pick/:id', NULL, 14, 27, 1),
        (17, '状态配置', '/base/status-config', NULL, 2, 13, 0)`
    );

    // 4. Role Menus (角色菜单关联)
    await db.run(
      `INSERT INTO role_menus (role_id, menu_id) VALUES
        (1, 1), (1, 2), (1, 5), (1, 14), (1, 8), (1, 10),
        (2, 1), (2, 5), (2, 14), (2, 8),
        (4, 1), (4, 10)`
    );

    // 5. SKUs (商品) - status: 1=启用, 0=禁用
    await db.run(
      `INSERT INTO skus (id, code, name, unit, status, min_stock, created_at) VALUES
        (1, 'SKU-1001', '蓝牙耳机', 'pcs', '1', 50, datetime('now')),
        (2, 'SKU-1002', '充电宝 10000mAh', 'pcs', '1', 30, datetime('now')),
        (3, 'SKU-1003', 'USB-C 数据线', 'pcs', '1', 100, datetime('now')),
        (4, 'SKU-1004', '旅行收纳袋', 'pcs', '1', 20, datetime('now'))`
    );

    // 6. Locations (库位) - status: 0=空闲, 1=占用, 2=锁定, 3=禁用
    await db.run(
      `INSERT INTO locations (id, code, name, status, created_at) VALUES
        (1, 'A-01', 'A 区 01', '1', datetime('now')),
        (2, 'A-02', 'A 区 02', '1', datetime('now')),
        (3, 'B-01', 'B 区 01', '0', datetime('now')),
        (4, 'B-02', 'B 区 02', '2', datetime('now'))`
    );

    // 7. Status Config (状态配置)
    await db.run(
      `INSERT INTO sys_status_config (id, biz_type, code, label, sort, is_default, is_enabled, remark, created_at, updated_at, deleted_at) VALUES
        (1, 'SKU', 0, '禁用', 1, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (2, 'SKU', 1, '启用', 2, 1, 1, NULL, datetime('now'), datetime('now'), NULL),
        (3, 'LOCATION', 0, '空闲', 1, 1, 1, NULL, datetime('now'), datetime('now'), NULL),
        (4, 'LOCATION', 1, '占用', 2, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (5, 'LOCATION', 2, '锁定', 3, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (6, 'LOCATION', 3, '禁用', 4, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (7, 'INBOUND_ORDER', 0, '待收货', 1, 1, 1, NULL, datetime('now'), datetime('now'), NULL),
        (8, 'INBOUND_ORDER', 1, '收货中', 2, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (9, 'INBOUND_ORDER', 2, '已完成', 3, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (10, 'INBOUND_ORDER', 3, '已取消', 4, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (11, 'OUTBOUND_ORDER', 0, '待拣货', 1, 1, 1, NULL, datetime('now'), datetime('now'), NULL),
        (12, 'OUTBOUND_ORDER', 1, '拣货中', 2, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (13, 'OUTBOUND_ORDER', 2, '待发货', 3, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (14, 'OUTBOUND_ORDER', 3, '已完成', 4, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (15, 'OUTBOUND_ORDER', 4, '已取消', 5, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (16, 'ROLE', 0, '禁用', 1, 0, 1, NULL, datetime('now'), datetime('now'), NULL),
        (17, 'ROLE', 1, '启用', 2, 1, 1, NULL, datetime('now'), datetime('now'), NULL)`
    );

    // 8. Inbound Orders (入库单)
    await db.run(
      `INSERT INTO inbound_orders (id, code, status, putaway_time, created_at) VALUES
        (1, 'INB-20240207001', '0', NULL, datetime('now', '-2 day')),
        (2, 'INB-20240207002', '1', NULL, datetime('now', '-1 day')),
        (3, 'INB-20240207003', '2', datetime('now', '-1 hour'), datetime('now', '-1 day'))`
    );

    // 9. Inbound Order Items (入库单明细)
    await db.run(
      `INSERT INTO inbound_order_items (id, order_id, sku_id, location_id, quantity) VALUES
        (1, 1, 1, 1, 100),
        (2, 1, 2, 2, 50),
        (3, 2, 3, 3, 200),
        (4, 2, 4, 4, 80),
        (5, 3, 1, 1, 120),
        (6, 3, 3, 2, 300)`
    );

    // 10. Outbound Orders (出库单)
    await db.run(
      `INSERT INTO outbound_orders (id, code, status, shipped_time, created_at) VALUES
        (1, 'OUT-20260223-001', '0', NULL, datetime('now'))`
    );

    // 11. Outbound Order Items (出库单明细)
    await db.run(
      `INSERT INTO outbound_order_items (id, order_id, sku_id, location_id, quantity) VALUES
        (1, 1, 4, 4, 1)`
    );

    // 12. Inventory (库存)
    await db.run(
      `INSERT INTO inventory (id, sku_id, location_id, quantity, updated_at) VALUES
        (1, 1, 1, 120, datetime('now')),
        (2, 3, 2, 300, datetime('now')),
        (3, 2, 3, 50, datetime('now')),
        (4, 4, 4, 80, datetime('now')),
        (5, 1, 2, 30, datetime('now')),
        (6, 2, 1, 25, datetime('now'))`
    );

    // 13. Inventory Logs (库存变更日志)
    await db.run(
      `INSERT INTO inventory_logs (id, sku_id, location_id, change_qty, biz_type, biz_id, created_at) VALUES
        (1, 1, 1, 120, 'INBOUND_PUTAWAY', 3, datetime('now')),
        (2, 3, 2, 300, 'INBOUND_PUTAWAY', 3, datetime('now')),
        (3, 2, 3, 50, 'INBOUND_PUTAWAY', 3, datetime('now')),
        (4, 4, 4, 80, 'INBOUND_PUTAWAY', 3, datetime('now')),
        (5, 1, 2, 30, 'INBOUND_PUTAWAY', 3, datetime('now')),
        (6, 2, 1, 25, 'INBOUND_PUTAWAY', 3, datetime('now'))`
    );

    await db.exec("COMMIT");
    console.log("[db] seed completed successfully");
  } catch (error) {
    await db.exec("ROLLBACK");
    console.error("[db] seed failed:", error);
    throw error;
  }
}

// 独立运行种子脚本
if (import.meta.url === new URL(process.argv[1], "file://").href) {
  const { getDb } = await import("./index.js");
  const db = await getDb();
  await seedDemo(db);
  console.log("[db] seed done");
  process.exit(0);
}
