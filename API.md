# WMS Server API 文档

> Base URL: `http://localhost:4000/api`
>
> 认证方式: JWT (除登录和 health 接口外，所有接口需在 Header 中携带 `Authorization: Bearer <token>`)

---

## 目录

- [认证管理](#认证管理)
- [系统管理](#系统管理)
- [角色权限管理](#角色权限管理)
- [菜单管理](#菜单管理)
- [基础数据管理](#基础数据管理)
- [入库管理](#入库管理)
- [出库管理](#出库管理)
- [库存管理](#库存管理)
- [仪表盘](#仪表盘)
- [通知管理](#通知管理)

---

## 认证管理

### POST /auth/login
登录获取 Token

**请求体:**
```json
{
  "username": "admin",
  "password": "admin123"
}
```

**响应:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": 1,
    "username": "admin",
    "roleId": 1,
    "roleName": "系统管理员"
  },
  "menus": [
    {
      "id": 1,
      "name": "系统管理",
      "path": "/system",
      "parentId": null,
      "sort": 1,
      "hidden": false,
      "children": []
    }
  ]
}
```

### GET /auth/me
获取当前登录用户信息

**响应:**
```json
{
  "user": {
    "id": 1,
    "username": "admin",
    "roleId": 1
  },
  "roles": [
    {
      "id": 1,
      "code": "SYSTEM_ADMIN",
      "name": "系统管理员",
      "description": null,
      "status": 1
    }
  ],
  "menus": []
}
```

### GET /me
获取当前登录用户信息（别名，同 /auth/me）

---

## 系统管理

### 用户管理

#### GET /system/users
用户列表

**响应:**
```json
{
  "items": [
    {
      "id": 1,
      "username": "admin",
      "role_id": 1,
      "created_at": "2024-01-01T00:00:00.000Z"
    }
  ]
}
```

#### POST /system/users
创建用户

**请求体:**
```json
{
  "username": "test",
  "password": "test123",
  "roleId": 2
}
```

**响应:**
```json
{
  "item": {
    "id": 2,
    "username": "test",
    "role_id": 2,
    "created_at": "2024-01-01T00:00:00.000Z"
  }
}
```

#### PUT /system/users/:id
更新用户

**请求体:**
```json
{
  "username": "test",
  "password": "newpassword",
  "roleId": 2
}
```

#### DELETE /system/users/:id
删除用户

### 菜单管理

#### GET /system/menus
菜单列表（扁平，含 hidden 字段）

**响应:**
```json
{
  "items": [
    {
      "id": 1,
      "name": "系统管理",
      "path": "/system",
      "parent_id": null,
      "sort": 1,
      "hidden": 0
    }
  ]
}
```

#### POST /system/menus
创建菜单

**请求体:**
```json
{
  "name": "入库单详情",
  "path": "/inbound/detail",
  "parentId": 5,
  "sort": 10,
  "hidden": true
}
```

#### PUT /system/menus/:id
更新菜单

#### DELETE /system/menus/:id
删除菜单

---

## 角色权限管理

### GET /roles
角色列表

**查询参数:**
- `status` (可选): 1=启用, 0=禁用

**响应:**
```json
{
  "items": [
    {
      "id": 1,
      "code": "SYSTEM_ADMIN",
      "name": "系统管理员",
      "description": null,
      "status": 1,
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2024-01-01T00:00:00.000Z"
    }
  ]
}
```

### GET /roles/active
启用角色列表（供下拉选择）

### GET /roles/:id
角色详情（含菜单权限）

**响应:**
```json
{
  "role": {
    "id": 1,
    "code": "SYSTEM_ADMIN",
    "name": "系统管理员",
    "description": null,
    "status": 1,
    "createdAt": "...",
    "updatedAt": "..."
  },
  "menuIds": [1, 2, 3]
}
```

### POST /roles
创建角色

**请求体:**
```json
{
  "code": "WAREHOUSE_ADMIN",
  "name": "仓库管理员",
  "description": "管理仓库日常操作",
  "status": 1,
  "menuIds": [1, 2, 3]
}
```

### PUT /roles/:id
更新角色

**请求体:**
```json
{
  "code": "WAREHOUSE_ADMIN",
  "name": "仓库管理员",
  "description": "管理仓库日常操作",
  "status": 1,
  "menuIds": [1, 2, 3]
}
```

### DELETE /roles/:id
删除角色

### GET /roles/:id/menus
获取角色菜单权限

**响应:**
```json
{
  "menuIds": [1, 2, 3]
}
```

### PUT /roles/:id/menus
设置角色菜单权限

**请求体:**
```json
{
  "menuIds": [1, 2, 3]
}
```

---

## 菜单管理

### GET /menus
菜单树

**返回字段:** id, name, path, permission, parentId, sort, hidden, children

**响应:**
```json
{
  "items": [
    {
      "id": 1,
      "name": "系统管理",
      "path": "/system",
      "permission": null,
      "parentId": null,
      "sort": 1,
      "hidden": false,
      "children": [
        {
          "id": 2,
          "name": "用户管理",
          "path": "/system/users",
          "permission": "user:view",
          "parentId": 1,
          "sort": 1,
          "hidden": false,
          "children": []
        }
      ]
    }
  ]
}
```

### GET /menus/list
菜单列表（扁平）

**返回字段:** id, name, path, permission, parentId, sort, hidden

---

## 基础数据管理

### SKU 管理

#### GET /skus
SKU 列表

**查询参数:**
- `status` (可选): 状态筛选
- `code` (可选): 编码模糊搜索
- `name` (可选): 名称模糊搜索

#### POST /skus
创建 SKU

**请求体:**
```json
{
  "code": "SKU-001",
  "name": "商品名称",
  "unit": "件",
  "status": "1"
}
```

#### PUT /skus/:id
更新 SKU

#### DELETE /skus/:id
删除 SKU

### 库位管理

#### GET /locations
库位列表

**查询参数:**
- `code` (可选): 编码模糊搜索
- `status` (可选): 状态筛选

#### POST /locations
创建库位

**请求体:**
```json
{
  "code": "A-01-01",
  "name": "A区01排01位",
  "status": "0"
}
```

#### PUT /locations/:id
更新库位

#### DELETE /locations/:id
删除库位

### 状态配置管理

#### GET /status-config/biz-types
获取所有业务类型列表

#### GET /status-config/list?bizType=SKU
获取状态配置列表（按 biz_type 缓存）

#### GET /status-config/map?bizType=SKU
获取状态配置映射（code -> label）

#### GET /status-config
获取所有状态配置（含分页）

**查询参数:**
- `bizType` (可选): 业务类型筛选
- `page` (可选): 页码，默认 1
- `pageSize` (可选): 每页条数，默认 50

#### POST /status-config
创建状态配置

**请求体:**
```json
{
  "bizType": "SKU",
  "code": 1,
  "label": "启用",
  "sort": 1,
  "isDefault": false,
  "isEnabled": true,
  "remark": ""
}
```

#### PUT /status-config/:id
更新状态配置

#### DELETE /status-config/:id
软删除状态配置

---

## 入库管理

### GET /inbound-orders
入库单列表

**查询参数:**
- `code` (可选): 单号模糊搜索
- `status` (可选): 状态筛选 (0=待收货/1=收货中/2=已完成/3=已取消)
- `dateFrom` (可选): 开始日期
- `dateTo` (可选): 结束日期

### GET /inbound-orders/:id
入库单详情

**响应:**
```json
{
  "order": {
    "id": 1,
    "code": "IN-20240101-001",
    "status": "0",
    "created_at": "2024-01-01T00:00:00.000Z",
    "status_label": "待收货"
  },
  "items": [
    {
      "id": 1,
      "order_id": 1,
      "sku_id": 1,
      "quantity": 100,
      "sku_code": "SKU-001",
      "sku_name": "商品名称",
      "location_id": 1,
      "location_code": "A-01-01",
      "location_name": "A区01排01位"
    }
  ]
}
```

### POST /inbound-orders
创建入库单

**请求体:**
```json
{
  "code": "IN-20240101-001",
  "items": [
    {
      "skuId": 1,
      "locationId": 1,
      "quantity": 100
    }
  ]
}
```

### PUT /inbound-orders/:id/cancel
入库取消（仅 status=0 可取消）

### PUT /inbound-orders/:id/receive
收货中（状态: 0 -> 1）

### PUT /inbound-orders/:id/putaway
上架完成（状态: 1 -> 2）
- 增加库存
- 释放库位
- 记录库存日志

---

## 出库管理

### GET /outbound-orders
出库单列表

**查询参数:**
- `code` (可选): 单号模糊搜索
- `status` (可选): 状态筛选 (0=待拣货/1=拣货中/2=待发货/3=已完成/4=已取消)
- `dateFrom` (可选): 开始日期
- `dateTo` (可选): 结束日期

### GET /outbound-orders/:id
出库单详情

**响应:**
```json
{
  "order": {
    "id": 1,
    "code": "OUT-20240101-001",
    "status": "0",
    "created_at": "2024-01-01T00:00:00.000Z",
    "status_label": "待拣货"
  },
  "items": [
    {
      "id": 1,
      "order_id": 1,
      "sku_id": 1,
      "quantity": 50,
      "sku_code": "SKU-001",
      "sku_name": "商品名称",
      "location_id": 1,
      "location_code": "A-01-01",
      "location_name": "A区01排01位"
    }
  ]
}
```

### POST /outbound-orders
创建出库单

**请求体:**
```json
{
  "code": "OUT-20240101-001",
  "items": [
    {
      "skuId": 1,
      "locationId": 1,
      "quantity": 50
    }
  ]
}
```

### PUT /outbound-orders/:id/cancel
出库取消（仅 status=0 可取消）

### PUT /outbound-orders/:id/pick
拣货中（状态: 0 -> 1）

### PUT /outbound-orders/:id/ready-to-ship
待发货（状态: 1 -> 2）

### PUT /outbound-orders/:id/ship
发货完成（状态: 2 -> 3）
- 扣减库存
- 释放库位
- 记录库存日志

---

## 库存管理

### GET /inventory
库存列表

**查询参数:**
- `skuCode` (可选): SKU 编码模糊搜索
- `locationCode` (可选): 库位编码模糊搜索
- `page` (可选): 页码，默认 1
- `pageSize` (可选): 每页条数，默认 10

**响应:**
```json
{
  "items": [
    {
      "id": 1,
      "skuId": 1,
      "skuCode": "SKU-001",
      "skuName": "商品名称",
      "locationId": 1,
      "locationCode": "A-01-01",
      "quantity": 100,
      "updated_at": "2024-01-01T00:00:00.000Z"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 10
}
```

### GET /inventory/summary
库存统计摘要

**响应:**
```json
{
  "skuCount": 10,
  "totalQuantity": 1000,
  "lowStockCount": 0,
  "frozenQuantity": 0
}
```

### GET /inventory/logs
库存变更日志

**查询参数:**
- `skuId` (可选): SKU ID
- `locationId` (可选): 库位 ID
- `bizId` (可选): 业务单 ID

**响应:**
```json
{
  "items": [
    {
      "id": 1,
      "sku_id": 1,
      "sku_code": "SKU-001",
      "sku_name": "商品名称",
      "location_id": 1,
      "location_code": "A-01-01",
      "location_name": "A区01排01位",
      "change_qty": 100,
      "biz_type": "INBOUND_PUTAWAY",
      "biz_id": 1,
      "created_at": "2024-01-01T00:00:00.000Z"
    }
  ]
}
```

---

## 仪表盘

### GET /dashboard/location-status
库位状态监控

**响应:**
```json
{
  "statusCounts": {
    "0": 10,
    "1": 5,
    "2": 2,
    "3": 1
  },
  "total": 18,
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

### GET /dashboard/locations
库位列表（适配 LocationMap 组件）

**响应:**
```json
{
  "items": [
    {
      "code": "A-01-01",
      "status": "empty",
      "quantity": 0,
      "skuList": null
    },
    {
      "code": "A-01-02",
      "status": "occupied",
      "quantity": 100,
      "skuList": [
        {
          "skuCode": "SKU-001",
          "skuName": "商品名称",
          "quantity": 100
        }
      ]
    }
  ],
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

状态映射:
- `0` -> `empty` (空闲)
- `1` -> `occupied` (占用)
- `2` -> `locked` (锁定)
- `3` -> `disabled` (禁用)

### GET /dashboard/kpi
仪表盘 KPI 统计

**响应:**
```json
{
  "inboundToday": 5,
  "outboundToday": 3,
  "inventoryTotal": 1000,
  "alerts": 0,
  "updatedAt": "2024-01-01T00:00:00.000Z",
  "compare": {
    "inboundToday": {
      "yesterday": 3,
      "trend": 0.67,
      "trendUp": true
    },
    "outboundToday": {
      "yesterday": 2,
      "trend": 0.5,
      "trendUp": true
    },
    "inventoryTotal": {
      "yesterday": 900,
      "trend": 0.11,
      "trendUp": true
    },
    "alerts": {
      "yesterday": 0,
      "trend": 0,
      "trendUp": true
    }
  }
}
```

### GET /dashboard/metrics
仪表盘指标

**响应:**
```json
{
  "items": [
    {
      "key": "locationUtilization",
      "label": "库位利用率",
      "value": 35.5,
      "unit": "%",
      "percent": 35.5
    },
    {
      "key": "inventoryTurnover",
      "label": "库存周转率",
      "value": 2.5,
      "unit": "次/月",
      "percent": 50
    },
    {
      "key": "pickEfficiency",
      "label": "拣货效率",
      "value": 25,
      "unit": "件/小时",
      "percent": 50
    },
    {
      "key": "orderAccuracy",
      "label": "订单准确率",
      "value": 100,
      "unit": "%",
      "percent": 100
    }
  ],
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

---

## 通知管理

### GET /notifications/recent
最近活动（仪表盘）

**查询参数:**
- `limit` (可选): 数量限制，默认 10

### GET /notifications
通知列表

**查询参数:**
- `status` (可选): `unread` 只显示未读
- `page` (可选): 页码，默认 1
- `pageSize` (可选): 每页条数，默认 20
- `limit` (可选): 限制数量（用于下拉通知）

**响应:**
```json
{
  "items": [
    {
      "id": "uuid",
      "type": "inbound",
      "level": "success",
      "title": "入库单上架完成",
      "content": "入库单 IN-001 已完成上架",
      "relatedType": "inbound_order",
      "relatedId": "1",
      "createdAt": "2024-01-01T00:00:00.000Z",
      "read": 0
    }
  ],
  "total": 10,
  "page": 1,
  "pageSize": 20,
  "unreadCount": 3
}
```

### PUT /notifications/:id/read
标记已读

### PUT /notifications/read-all
全部已读

---

## Health Check

### GET /health
健康检查

**响应:**
```json
{
  "ok": true
}
```

---

## 状态码说明

### 库位状态
| 状态码 | 含义 |
|--------|------|
| 0 | 空闲 |
| 1 | 占用 |
| 2 | 锁定 |
| 3 | 禁用 |

### 入库单状态
| 状态码 | 含义 |
|--------|------|
| 0 | 待收货 |
| 1 | 收货中 |
| 2 | 已完成 |
| 3 | 已取消 |

### 出库单状态
| 状态码 | 含义 |
|--------|------|
| 0 | 待拣货 |
| 1 | 拣货中 |
| 2 | 待发货 |
| 3 | 已完成 |
| 4 | 已取消 |

---

## 错误码说明

| 错误码 | 含义 |
|--------|------|
| BAD_REQUEST | 请求参数错误 |
| AUTH_INVALID | 认证失败 |
| NOT_FOUND | 资源不存在 |
| DUPLICATE | 数据重复 |
| IN_USE | 资源被使用中 |
| INSUFFICIENT_INVENTORY | 库存不足 |
| LOCK_FAILED | 库位锁定失败 |
| ROLE_DISABLED | 角色已禁用 |
| SERVER_ERROR | 服务器内部错误 |
