// ============================================
// Unit Tests - Cache
// ============================================

import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestEnv } from '../helpers.js';
import { Cache } from '../../src/cache/index.js';

beforeAll(() => {
  setupTestEnv();
});

describe('Cache', () => {
  it('should store and retrieve values', () => {
    const cache = new Cache<string>(60, 100);
    cache.set('key1', 'value1');
    expect(cache.get('key1')).toBe('value1');
    cache.destroy();
  });

  it('should return undefined for missing keys', () => {
    const cache = new Cache<string>(60, 100);
    expect(cache.get('nonexistent')).toBeUndefined();
    cache.destroy();
  });

  it('should invalidate a specific key', () => {
    const cache = new Cache<string>(60, 100);
    cache.set('key1', 'value1');
    cache.invalidate('key1');
    expect(cache.get('key1')).toBeUndefined();
    cache.destroy();
  });

  it('should invalidate by prefix', () => {
    const cache = new Cache<string>(60, 100);
    cache.set('prefix:a', 'val1');
    cache.set('prefix:b', 'val2');
    cache.set('other:c', 'val3');
    const count = cache.invalidateByPrefix('prefix:');
    expect(count).toBe(2);
    expect(cache.get('prefix:a')).toBeUndefined();
    expect(cache.get('other:c')).toBe('val3');
    cache.destroy();
  });

  it('should evict LRU when at capacity', () => {
    const cache = new Cache<string>(60, 3);
    cache.set('a', '1');
    cache.set('b', '2');
    cache.set('c', '3');

    // Access 'a' to make it recently used
    cache.get('a');

    // Adding 'd' should evict 'b' (least recently used)
    cache.set('d', '4');
    expect(cache.get('a')).toBe('1');
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('d')).toBe('4');
    cache.destroy();
  });

  it('should track hit/miss stats', () => {
    const cache = new Cache<string>(60, 100);
    cache.set('key1', 'value1');
    cache.get('key1'); // hit
    cache.get('key1'); // hit
    cache.get('miss'); // miss

    const stats = cache.getStats();
    expect(stats.hits).toBe(2);
    expect(stats.misses).toBe(1);
    expect(stats.hitRate).toBeCloseTo(2 / 3);
    cache.destroy();
  });

  it('should clear all entries', () => {
    const cache = new Cache<string>(60, 100);
    cache.set('a', '1');
    cache.set('b', '2');
    cache.clear();
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBeUndefined();
    expect(cache.getStats().size).toBe(0);
    cache.destroy();
  });
});
