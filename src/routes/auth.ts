import { Router } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { getDb } from "../db/index.js";
import { errorResponse } from "../utils/errors.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = Router();

const jwtSecret = process.env.JWT_SECRET || "dev_secret_change_me";

interface MenuRow {
  id: number;
  name: string;
  path: string;
  parent_id: number | null;
  sort: number;
  hidden: number;
}

interface MenuNode {
  id: number;
  name: string;
  path: string;
  parentId: number | null;
  sort: number;
  hidden: boolean;
  children: MenuNode[];
}

function signToken(payload: object) {
  return jwt.sign(payload, jwtSecret, { expiresIn: "24h" });
}

/**
 * 构建树形菜单
 * 根节点: parent_id IS NULL
 * 排序: sort ASC, id ASC
 */
function buildMenuTree(
  menus: Array<{ id: number; name: string; path: string; parent_id: number | null; sort: number; hidden: number }>
): MenuNode[] {
  const map = new Map<number, MenuNode>();
  const roots: MenuNode[] = [];

  // 先构建节点映射，确保所有节点都存在
  for (const menu of menus) {
    map.set(menu.id, {
      id: menu.id,
      name: menu.name,
      path: menu.path,
      parentId: menu.parent_id,
      sort: menu.sort,
      hidden: !!menu.hidden,
      children: [],
    });
  }

  // 构建父子关系
  for (const menu of menus) {
    const node = map.get(menu.id)!;
    if (menu.parent_id === null || !map.has(menu.parent_id)) {
      // 根节点
      roots.push(node);
    } else {
      // 子节点
      const parent = map.get(menu.parent_id);
      if (parent) {
        parent.children.push(node);
      }
    }
  }

  // 根节点已按SQL排序，子节点需要单独排序
  for (const root of roots) {
    sortMenuChildren(root);
  }

  return roots;
}

/**
 * 递归排序子菜单
 */
function sortMenuChildren(node: MenuNode): void {
  if (node.children.length > 0) {
    node.children.sort((a, b) => {
      if (a.sort !== b.sort) {
        return a.sort - b.sort;
      }
      return a.id - b.id;
    });
    node.children.forEach(sortMenuChildren);
  }
}

/**
 * 获取角色授权的完整菜单树
 * 规则：
 * 1. 若父菜单已授权 → 包含其所有子孙菜单
 * 2. 若子菜单已授权但父未授权 → 补上祖先节点保证树完整
 */
async function getAuthorizedMenuTree(
  db: Awaited<ReturnType<typeof getDb>>,
  roleId: number
): Promise<MenuNode[]> {
  // 1. 获取全量菜单（用于构建完整树结构和查找关系）
  const allMenus = await db.all<Array<MenuRow>>(
    `SELECT id, name, path, parent_id, sort, hidden FROM menus ORDER BY sort ASC, id ASC`
  );

  // 2. 获取该角色直接授权的菜单ID
  const authorizedRows = await db.all<Array<{ id: number }>>(
    `SELECT m.id FROM menus m
     INNER JOIN role_menus rm ON rm.menu_id = m.id
     WHERE rm.role_id = ?`,
    roleId
  );
  const authorizedIds = new Set<number>(authorizedRows.map((r) => r.id));

  if (authorizedIds.size === 0) {
    return [];
  }

  // 3. 构建映射：id -> menu，以及父子关系
  const menuMap = new Map<number, MenuRow>();
  const childrenMap = new Map<number, number[]>(); // parentId -> childIds[]

  for (const menu of allMenus) {
    menuMap.set(menu.id, menu);
    if (menu.parent_id !== null) {
      if (!childrenMap.has(menu.parent_id)) {
        childrenMap.set(menu.parent_id, []);
      }
      childrenMap.get(menu.parent_id)!.push(menu.id);
    }
  }

  // 4. 收集需要包含的菜单ID（祖先 + 授权节点 + 子孙）
  const includeIds = new Set<number>();

  // 向上收集祖先（递归）
  function collectAncestors(menuId: number): void {
    const menu = menuMap.get(menuId);
    if (!menu) return;
    includeIds.add(menuId);
    if (menu.parent_id !== null) {
      collectAncestors(menu.parent_id);
    }
  }

  // 向下收集子孙（递归）
  function collectDescendants(menuId: number): void {
    includeIds.add(menuId);
    const children = childrenMap.get(menuId) || [];
    for (const childId of children) {
      collectDescendants(childId);
    }
  }

  // 处理每个授权菜单
  for (const authId of authorizedIds) {
    // 向上：补上所有祖先
    const authMenu = menuMap.get(authId);
    if (authMenu) {
      // 先加自己
      includeIds.add(authId);
      // 再加祖先
      if (authMenu.parent_id !== null) {
        collectAncestors(authMenu.parent_id);
      }
    }
    // 向下：包含所有子孙
    collectDescendants(authId);
  }

  // 5. 过滤出需要的菜单并构建树
  const filteredMenus = allMenus.filter((m) => includeIds.has(m.id));
  return buildMenuTree(filteredMenus);
}

authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return errorResponse(
      res,
      400,
      "BAD_REQUEST",
      "username/password required",
    );
  }

  const db = await getDb();
  const user = await db.get<{
    id: number;
    username: string;
    password_hash: string;
    role_id: number;
  }>("SELECT id, username, password_hash, role_id FROM users WHERE username = ?", username);

  if (!user) {
    return errorResponse(res, 401, "AUTH_INVALID", "invalid credentials");
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    return errorResponse(res, 401, "AUTH_INVALID", "invalid credentials");
  }

  // 查询角色信息
  const role = await db.get<{ id: number; name: string }>(
    "SELECT id, name FROM roles WHERE id = ?",
    user.role_id
  );

  // 获取授权的完整菜单树（包含子孙和祖先补全）
  const menus = await getAuthorizedMenuTree(db, user.role_id);

  const token = signToken({ uid: user.id, roleId: user.role_id });
  return res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      roleId: user.role_id,
      roleName: role?.name || null,
    },
    menus,
  });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const db = await getDb();
  const user = await db.get<{
    id: number;
    username: string;
    role_id: number;
  }>("SELECT id, username, role_id FROM users WHERE id = ?", req.user?.uid);

  if (!user) {
    return errorResponse(res, 404, "NOT_FOUND", "user not found");
  }

  // 查询用户角色信息
  const role = await db.get<{
    id: number;
    code: string;
    name: string;
    description: string | null;
    status: number;
  }>(
    `SELECT id, code, name, description, status FROM roles WHERE id = ?`,
    user.role_id
  );

  // 查询用户授权的完整菜单树（包含子孙和祖先补全）
  const menus = await getAuthorizedMenuTree(db, user.role_id);

  return res.json({
    user: { id: user.id, username: user.username, roleId: user.role_id },
    roles: role ? [{
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      status: role.status,
    }] : [],
    menus,
  });
});

// 别名 /api/me
export function mountMeAlias(router: Router) {
  router.get("/me", requireAuth, async (req, res) => {
    const db = await getDb();
    const user = await db.get<{
      id: number;
      username: string;
      role_id: number;
    }>("SELECT id, username, role_id FROM users WHERE id = ?", req.user?.uid);

    if (!user) {
      return errorResponse(res, 404, "NOT_FOUND", "user not found");
    }

    // 查询用户角色信息
    const role = await db.get<{
      id: number;
      code: string;
      name: string;
      description: string | null;
      status: number;
    }>(
      `SELECT id, code, name, description, status FROM roles WHERE id = ?`,
      user.role_id
    );

    // 查询用户授权的完整菜单树（包含子孙和祖先补全）
    const menus = await getAuthorizedMenuTree(db, user.role_id);

    return res.json({
      user: { id: user.id, username: user.username, roleId: user.role_id },
      roles: role ? [{
        id: role.id,
        code: role.code,
        name: role.name,
        description: role.description,
        status: role.status,
      }] : [],
      menus,
    });
  });
}
