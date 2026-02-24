import type { Database } from "sqlite";

/**
 * 库位状态常量
 * 0=空闲, 1=占用, 2=锁定, 3=禁用
 */
export const LOCATION_STATUS = {
  IDLE: 0,
  OCCUPIED: 1,
  LOCKED: 2,
  DISABLED: 3,
} as const;

/**
 * 锁定库位
 * 仅允许锁定状态为 0(空闲) 或 1(占用) 的库位
 * @returns {Promise<boolean>} 是否锁定成功
 */
export async function lockLocation(
  db: Database,
  locationId: number,
): Promise<boolean> {
  const location = await db.get<{ status: number }>(
    "SELECT status FROM locations WHERE id = ?",
    locationId,
  );

  if (!location) {
    return false;
  }

  // 只能锁定 0(空闲) 或 1(占用) 状态的库位
  const status = Number(location.status);
  if (status !== LOCATION_STATUS.IDLE && status !== LOCATION_STATUS.OCCUPIED) {
    return false;
  }

  await db.run(
    "UPDATE locations SET status = ? WHERE id = ?",
    LOCATION_STATUS.LOCKED,
    locationId,
  );
  return true;
}

/**
 * 释放库位
 * 根据库位是否有库存决定：有库存→1占用，无库存→0空闲
 */
export async function releaseLocation(
  db: Database,
  locationId: number,
): Promise<void> {
  // 检查库位是否有库存
  const inventory = await db.get<{ quantity: number }>(
    "SELECT quantity FROM inventory WHERE location_id = ? LIMIT 1",
    locationId,
  );

  const newStatus = inventory && inventory.quantity > 0
    ? LOCATION_STATUS.OCCUPIED
    : LOCATION_STATUS.IDLE;

  await db.run(
    "UPDATE locations SET status = ? WHERE id = ?",
    newStatus,
    locationId,
  );
}

/**
 * 检查并锁定多个库位（用于创建订单时的批量锁定）
 * @returns {Promise<{success: boolean; failedLocationId?: number}>}
 */
export async function lockLocations(
  db: Database,
  locationIds: number[],
): Promise<{ success: boolean; failedLocationId?: number }> {
  for (const locationId of locationIds) {
    const success = await lockLocation(db, locationId);
    if (!success) {
      return { success: false, failedLocationId: locationId };
    }
  }
  return { success: true };
}

/**
 * 释放多个库位
 */
export async function releaseLocations(
  db: Database,
  locationIds: number[],
): Promise<void> {
  for (const locationId of locationIds) {
    await releaseLocation(db, locationId);
  }
}

/**
 * 校验库位状态是否允许操作
 * @param status 库位当前状态
 * @param allowedStatuses 允许的状态数组
 */
export function isLocationStatusAllowed(
  status: number,
  allowedStatuses: number[],
): boolean {
  return allowedStatuses.includes(status);
}
