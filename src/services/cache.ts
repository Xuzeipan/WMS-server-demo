/**
 * 简单的内存缓存服务 - 按 biz_type 缓存
 */

interface CacheEntry {
  data: unknown;
  expireAt: number;
}

// 缓存配置
const CACHE_TTL = 5 * 60 * 1000; // 5分钟

// 使用 Map 存储缓存
const cache = new Map<string, CacheEntry>();

export function getCacheKey(bizType: string): string {
  return `status_config:${bizType}`;
}

/**
 * 获取缓存
 */
export function getCache<T>(bizType: string): T | null {
  const key = getCacheKey(bizType);
  const entry = cache.get(key);

  if (!entry) {
    return null;
  }

  if (Date.now() > entry.expireAt) {
    cache.delete(key);
    return null;
  }

  return entry.data as T;
}

/**
 * 设置缓存
 */
export function setCache<T>(bizType: string, data: T): void {
  const key = getCacheKey(bizType);
  cache.set(key, {
    data,
    expireAt: Date.now() + CACHE_TTL,
  });
}

/**
 * 清除指定业务类型的缓存
 */
export function clearCache(bizType: string): void {
  const key = getCacheKey(bizType);
  cache.delete(key);
}

/**
 * 清除所有状态配置缓存
 */
export function clearAllCache(): void {
  for (const key of cache.keys()) {
    if (key.startsWith("status_config:")) {
      cache.delete(key);
    }
  }
}

/**
 * 获取缓存状态信息（调试用）
 */
export function getCacheStats(): { size: number; keys: string[] } {
  const keys: string[] = [];
  for (const key of cache.keys()) {
    if (key.startsWith("status_config:")) {
      keys.push(key);
    }
  }
  return { size: keys.length, keys };
}
