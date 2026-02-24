# WMS Server

一个基于 Node.js + Express + SQLite 的仓库管理系统（WMS）后端服务，提供完整的入库、出库、库存管理以及 RBAC 权限控制功能。

## 技术栈

- **运行环境**: Node.js (ES2022 Modules)
- **开发语言**: TypeScript 5.4
- **Web 框架**: Express.js 4.19
- **数据库**: SQLite (sqlite + sqlite3)
- **认证授权**: JWT + bcrypt
- **开发工具**: tsx (热重载)

## 功能特性

### 认证与授权
- JWT Token 认证
- 基于角色的访问控制 (RBAC)
- 菜单级权限管理
- 密码 bcrypt 加密存储

### 基础数据管理
- SKU 商品管理
- 库位管理（支持空闲/占用/锁定/禁用状态）
- 状态配置管理（支持业务类型自定义状态）

### 入库管理
- 入库单创建与生命周期管理
- 入库状态流转：待收货 → 收货中 → 已完成/已取消
- 库位锁定机制
- 上架完成自动更新库存

### 出库管理
- 出库单创建与生命周期管理
- 出库状态流转：待拣货 → 拣货中 → 待发货 → 已完成/已取消
- 库存校验与锁定
- 发货完成自动扣减库存

### 库存管理
- 实时库存查询
- 库存变更日志追踪
- 库存统计摘要

### 仪表盘
- 库位状态监控
- 今日入库/出库统计
- 库存周转率等 KPI 指标

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

默认配置：
```
PORT=4000
JWT_SECRET=dev_secret_change_me
DB_PATH=./data/wms-demo.db
SEED_DEMO=true
```

### 3. 启动服务

开发模式（热重载）：
```bash
npm run dev
```

生产模式：
```bash
npm run build
npm start
```

### 4. 初始化数据库（可选）

首次启动会自动初始化，也可手动执行：
```bash
npm run db:init    # 初始化表结构
npm run db:seed    # 填充演示数据
```

## 演示账号

| 账号 | 密码 | 角色 |
|------|------|------|
| admin | admin123 | 系统管理员 |
| warehouse | warehouse123 | 仓库管理员 |
| hr | 123456 | 人事管理员 |

## 项目结构

```
src/
├── app.ts              # 应用入口，中间件和路由配置
├── constants/
│   └── biz-type.ts     # 业务类型常量定义
├── db/
│   ├── index.ts        # 数据库连接管理
│   ├── init.ts         # 数据库初始化
│   ├── migrate.ts      # 数据库迁移
│   ├── schema.sql      # 数据库表结构
│   ├── seed.ts         # 演示数据（TypeScript）
│   └── seed.sql        # 演示数据（SQL）
├── middleware/
│   └── auth.ts         # JWT 认证中间件
├── routes/
│   ├── auth.ts         # 认证相关接口
│   ├── base.ts         # 基础数据接口（SKU、库位、状态配置）
│   ├── dashboard.ts    # 仪表盘统计接口
│   ├── health.ts       # 健康检查接口
│   ├── inbound.ts      # 入库管理接口
│   ├── inventory.ts    # 库存管理接口
│   ├── outbound.ts     # 出库管理接口
│   ├── roles.ts        # 角色权限接口
│   └── system.ts       # 系统管理接口（用户、菜单）
├── services/
│   ├── cache.ts        # 内存缓存服务
│   └── location.ts     # 库位状态管理服务
├── types/
│   └── express.d.ts    # Express 类型扩展
└── utils/
    └── errors.ts       # 错误处理工具

data/                   # SQLite 数据库文件目录
```

## 数据库设计

### 核心表结构

| 表名 | 说明 |
|------|------|
| `users` | 用户表 |
| `roles` | 角色表 |
| `menus` | 菜单表（支持树形结构） |
| `role_menus` | 角色菜单关联表 |
| `skus` | SKU 商品表 |
| `locations` | 库位表 |
| `sys_status_config` | 状态配置表 |
| `inbound_orders` | 入库单表 |
| `inbound_order_items` | 入库单明细表 |
| `outbound_orders` | 出库单表 |
| `outbound_order_items` | 出库单明细表 |
| `inventory` | 库存表 |
| `inventory_logs` | 库存变更日志表 |

## 状态定义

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

## API 文档

完整的 API 文档请参阅 [API.md](./API.md)。

主要接口前缀：`/api`

### 认证接口
- `POST /api/auth/login` - 登录
- `GET /api/auth/me` - 获取当前用户信息

### 系统管理
- `GET/POST /api/system/users` - 用户管理
- `GET/POST /api/system/menus` - 菜单管理
- `GET/POST /api/roles` - 角色管理

### 基础数据
- `GET/POST /api/skus` - SKU 管理
- `GET/POST /api/locations` - 库位管理
- `GET/POST /api/status-config` - 状态配置管理

### 入库管理
- `GET/POST /api/inbound-orders` - 入库单管理
- `PUT /api/inbound-orders/:id/cancel` - 取消入库单
- `PUT /api/inbound-orders/:id/receive` - 开始收货
- `PUT /api/inbound-orders/:id/putaway` - 上架完成

### 出库管理
- `GET/POST /api/outbound-orders` - 出库单管理
- `PUT /api/outbound-orders/:id/cancel` - 取消出库单
- `PUT /api/outbound-orders/:id/pick` - 开始拣货
- `PUT /api/outbound-orders/:id/ready-to-ship` - 待发货
- `PUT /api/outbound-orders/:id/ship` - 发货完成

### 库存管理
- `GET /api/inventory` - 库存列表
- `GET /api/inventory/summary` - 库存摘要
- `GET /api/inventory/logs` - 库存变更日志

### 仪表盘
- `GET /api/dashboard/kpi` - KPI 统计
- `GET /api/dashboard/metrics` - 运营指标
- `GET /api/dashboard/locations` - 库位状态
- `GET /api/dashboard/location-status` - 库位统计

## 核心流程

### 入库流程
1. 创建入库单（自动锁定库位，status=0）
2. 开始收货（0 → 1）
3. 上架完成（1 → 2，增加库存，释放库位）
4. 或取消入库单（仅 status=0 可取消，释放库位）

### 出库流程
1. 创建出库单（自动锁定库位，校验库存，status=0）
2. 开始拣货（0 → 1）
3. 拣货完成（1 → 2）
4. 发货完成（2 → 3，扣减库存，释放库位）
5. 或取消出库单（仅 status=0 可取消，释放库位）

## 开发指南

### 添加新的业务类型状态

在 `src/constants/biz-type.ts` 中添加：
```typescript
export enum BizType {
  // ... 现有类型
  NEW_TYPE = 'NEW_TYPE'
}
```

然后通过 `/api/status-config` 接口配置对应的状态列表。

### 权限控制

使用 `requireAuth` 中间件保护路由：
```typescript
import { requireAuth } from '../middleware/auth.js';

router.get('/protected', requireAuth, async (req, res) => {
  // 已认证的接口
});
```

### 数据库迁移

系统自动检测表结构变化并执行迁移。如需手动迁移，编辑 `src/db/migrate.ts`。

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

## 许可证

MIT
