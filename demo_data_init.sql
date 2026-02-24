-- WMS Demo 初始化数据
-- 目标：快速生成可演示的账号、角色、菜单、SKU、库位、入库单与库存
-- 适用：SQLite

BEGIN TRANSACTION;

-- Roles
INSERT INTO roles (id, name) VALUES
  (1, 'SYSTEM_ADMIN'),
  (2, 'WAREHOUSE_ADMIN');

-- Users
-- 说明：password_hash 先用占位值，后端可替换为真实 hash
INSERT INTO users (id, username, password_hash, role_id, created_at) VALUES
  (1, 'admin', 'admin123', 1, datetime('now')),
  (2, 'warehouse', 'warehouse123', 2, datetime('now'));

-- Menus
INSERT INTO menus (id, name, path, parent_id, sort) VALUES
  (1, 'Dashboard', '/dashboard', NULL, 1),

  (2, '基础数据', '/base', NULL, 10),
  (3, 'SKU 管理', '/base/sku', 2, 11),
  (4, '库位管理', '/base/location', 2, 12),

  (5, '入库管理', '/inbound', NULL, 20),
  (6, '入库单列表', '/inbound/list', 5, 21),
  (7, '入库单详情', '/inbound/detail', 5, 22),

  (8, '库存管理', '/inventory', NULL, 30),
  (9, '库存看板', '/inventory/list', 8, 31),

  (10, '系统管理', '/system', NULL, 90),
  (11, '用户管理', '/system/users', 10, 91),
  (12, '菜单管理', '/system/menus', 10, 92);

-- Role menus
-- SYSTEM_ADMIN: 全部
INSERT INTO role_menus (role_id, menu_id)
SELECT 1, id FROM menus;

-- WAREHOUSE_ADMIN: 业务模块
INSERT INTO role_menus (role_id, menu_id) VALUES
  (2, 1),
  (2, 2), (2, 3), (2, 4),
  (2, 5), (2, 6), (2, 7),
  (2, 8), (2, 9);

-- SKUs
INSERT INTO skus (id, code, name, unit, created_at) VALUES
  (1, 'SKU-1001', '蓝牙耳机', 'pcs', datetime('now')),
  (2, 'SKU-1002', '充电宝 10000mAh', 'pcs', datetime('now')),
  (3, 'SKU-1003', 'USB-C 数据线', 'pcs', datetime('now')),
  (4, 'SKU-1004', '旅行收纳袋', 'pcs', datetime('now'));

-- Locations
INSERT INTO locations (id, code, name, status, created_at) VALUES
  (1, 'A-01', 'A 区 01', 'ACTIVE', datetime('now')),
  (2, 'A-02', 'A 区 02', 'ACTIVE', datetime('now')),
  (3, 'B-01', 'B 区 01', 'ACTIVE', datetime('now')),
  (4, 'B-02', 'B 区 02', 'ACTIVE', datetime('now'));

-- Inbound orders
INSERT INTO inbound_orders (id, code, status, created_at) VALUES
  (1, 'INB-20240207001', 'CREATED', datetime('now', '-2 day')),
  (2, 'INB-20240207002', 'RECEIVED', datetime('now', '-1 day')),
  (3, 'INB-20240207003', 'PUTAWAY', datetime('now'));

-- Inbound order items
INSERT INTO inbound_order_items (id, order_id, sku_id, quantity) VALUES
  (1, 1, 1, 100),
  (2, 1, 2, 50),
  (3, 2, 3, 200),
  (4, 2, 4, 80),
  (5, 3, 1, 120),
  (6, 3, 3, 300);

-- Inventory (由 PUTAWAY 入库单 3 生成)
INSERT INTO inventory (id, sku_id, location_id, quantity, updated_at) VALUES
  (1, 1, 1, 120, datetime('now')),
  (2, 3, 2, 300, datetime('now'));

-- Inventory logs
INSERT INTO inventory_logs (id, sku_id, location_id, change_qty, biz_type, biz_id, created_at) VALUES
  (1, 1, 1, 120, 'INBOUND_PUTAWAY', 3, datetime('now')),
  (2, 3, 2, 300, 'INBOUND_PUTAWAY', 3, datetime('now'));

COMMIT;
