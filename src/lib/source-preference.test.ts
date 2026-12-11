import { describe, expect, it } from 'vitest';
import type { SourcePreferenceEntry } from './source-preference';
import {
  mergeSourcePreference,
  preferenceScores,
  SOURCE_PREF_COOLDOWN_MS,
  SOURCE_PREF_MAX_ENTRIES,
  SOURCE_PREF_MAX_SCORE,
  SOURCE_PREF_TTL_MS,
} from './source-preference';

const NOW = 1_800_000_000_000;

describe('mergeSourcePreference', () => {
  it('第一次播放记 1 分', () => {
    const next = mergeSourcePreference({}, 'src-a', NOW);
    expect(next['src-a']).toEqual({ score: 1, updatedAt: NOW });
  });

  it('冷却期内重复触发不加分（自动连播不刷分）', () => {
    const first = mergeSourcePreference({}, 'src-a', NOW);
    const second = mergeSourcePreference(first, 'src-a', NOW + SOURCE_PREF_COOLDOWN_MS - 1);
    expect(second['src-a'].score).toBe(1);
    // 冷却期内保持原时间戳，不因为反复触发而永久延后
    expect(second['src-a'].updatedAt).toBe(NOW);
  });

  it('冷却期过后再次播放累加分数', () => {
    const first = mergeSourcePreference({}, 'src-a', NOW);
    const later = NOW + SOURCE_PREF_COOLDOWN_MS;
    const second = mergeSourcePreference(first, 'src-a', later);
    expect(second['src-a'].score).toBe(2);
    expect(second['src-a'].updatedAt).toBe(later);
  });

  it('分数封顶，不无限增长', () => {
    let map: Record<string, SourcePreferenceEntry> = {};
    for (let i = 0; i < 30; i++) {
      map = mergeSourcePreference(map, 'src-a', NOW + i * SOURCE_PREF_COOLDOWN_MS);
    }
    expect(map['src-a'].score).toBe(SOURCE_PREF_MAX_SCORE);
  });

  it('过期条目被清理，过期即淡出', () => {
    const stale = { 'src-old': { score: 5, updatedAt: NOW - SOURCE_PREF_TTL_MS - 1 } };
    const next = mergeSourcePreference(stale, 'src-a', NOW);
    expect(next['src-old']).toBeUndefined();
    expect(next['src-a'].score).toBe(1);
  });

  it('条目数超上限时按最旧淘汰', () => {
    const many: Record<string, { score: number; updatedAt: number }> = {};
    for (let i = 0; i < SOURCE_PREF_MAX_ENTRIES; i++) {
      many[`src-${i}`] = { score: 1, updatedAt: NOW - (SOURCE_PREF_MAX_ENTRIES - i) * 1000 };
    }
    const next = mergeSourcePreference(many, 'src-new', NOW);
    expect(Object.keys(next).length).toBe(SOURCE_PREF_MAX_ENTRIES);
    expect(next['src-0']).toBeUndefined(); // 最旧的被淘汰
    expect(next['src-new'].score).toBe(1);
  });
});

describe('preferenceScores', () => {
  it('只返回有效期内的源分数', () => {
    const map = {
      fresh: { score: 3, updatedAt: NOW - 1000 },
      stale: { score: 9, updatedAt: NOW - SOURCE_PREF_TTL_MS - 1 },
    };
    expect(preferenceScores(map, NOW)).toEqual({ fresh: 3 });
  });
});
