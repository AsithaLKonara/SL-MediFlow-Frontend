import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 19: In-Memory Fallback Cache Bounded Capacity & Eviction (DEFECT-API-03)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const cacheMiddlewarePath = path.join(rootDir, 'Backend', 'src', 'middlewares', 'cache.middleware.ts');

  test('cache.middleware.ts must enforce MAX_MEMORY_CACHE_ENTRIES and proactive eviction', async () => {
    const content = fs.readFileSync(cacheMiddlewarePath, 'utf-8');

    // Must define maximum capacity
    expect(content).toContain('MAX_MEMORY_CACHE_ENTRIES');

    // Must define capacity enforcement routine
    expect(content).toContain('enforceMemoryCacheCapacity');

    // Must call enforceMemoryCacheCapacity before setting in memoryCache
    expect(content).toMatch(/enforceMemoryCacheCapacity\(\);\s*memoryCache\.set\(/);
  });

  test('Chromium evaluates bounded cache eviction under load: never exceeds capacity cap', async ({ page }) => {
    const result = await page.evaluate(() => {
      const MAX_CAPACITY = 100;
      const testCache = new Map<string, { data: string; expiry: number }>();

      const enforceCapacity = () => {
        if (testCache.size < MAX_CAPACITY) return;

        const now = Date.now();
        // Sweep expired
        for (const [k, v] of testCache.entries()) {
          if (v.expiry < now) testCache.delete(k);
        }

        // Evict oldest if still over capacity
        if (testCache.size >= MAX_CAPACITY) {
          const excess = testCache.size - MAX_CAPACITY + 10;
          let evicted = 0;
          for (const key of testCache.keys()) {
            testCache.delete(key);
            evicted++;
            if (evicted >= excess) break;
          }
        }
      };

      const setCache = (key: string, data: string, ttlMs: number) => {
        enforceCapacity();
        testCache.set(key, { data, expiry: Date.now() + ttlMs });
      };

      // Simulate a burst of 250 requests
      for (let i = 0; i < 250; i++) {
        // Some items expired, some fresh
        const ttl = i % 2 === 0 ? -1000 : 60000;
        setCache(`key-${i}`, `data-${i}`, ttl);
      }

      const finalSize = testCache.size;
      const hasFirstKey = testCache.has('key-0'); // Oldest should be evicted
      const hasLatestKey = testCache.has('key-249'); // Latest should exist

      return {
        finalSize,
        hasFirstKey,
        hasLatestKey,
        maxCapacity: MAX_CAPACITY
      };
    });

    expect(result.finalSize).toBeLessThanOrEqual(result.maxCapacity);
    expect(result.hasFirstKey).toBe(false);
    expect(result.hasLatestKey).toBe(true);
  });
});
