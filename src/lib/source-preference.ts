/**
 * 源偏好（用户层面）：记住用户「换源后真正能播放」的源，下次搜索时在同等相关的
 * 结果里优先展示它。整条链路纯客户端：偏好存 zustand/localStorage，排序在客户端
 * 合并结果时进行；Worker 侧不感知，也没有 per-user 身份可用。
 *
 * 只做「同档优先」：偏好分插在相关性/年份之后、名称兜底之前，绝不把不相关的
 * 结果顶到前面。写入只认「播放真正开始」（video:playing）这一个成功信号，
 * 换源后仍播不了的源不会被记上，避免误学。
 */

/** 偏好有效期：30 天没再用过的源分数清零（换源习惯会变，不能永久固化） */
export const SOURCE_PREF_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** 同一源的记分冷却：1 小时内只加一次，防止自动连播每集都把分数打满 */
export const SOURCE_PREF_COOLDOWN_MS = 60 * 60 * 1000;
/** 单源分数上限：够压过同名同年的其它源即可，避免某个源永久霸榜 */
export const SOURCE_PREF_MAX_SCORE = 8;
/** 偏好条目上限：订阅可导入大量源，防 localStorage 快照无界膨胀 */
export const SOURCE_PREF_MAX_ENTRIES = 60;

/** 一条源偏好记录，按 sourceKey 索引 */
export interface SourcePreferenceEntry {
  /** 累计成功次数（封顶 SOURCE_PREF_MAX_SCORE） */
  score: number;
  /** 最近一次记分时间（epoch ms），兼作 TTL 与 LRU 依据 */
  updatedAt: number;
}

/** 条目是否仍在有效期内（写入清理与读取过滤的唯一判定入口） */
export function isPreferenceFresh(entry: SourcePreferenceEntry, now = Date.now()): boolean {
  return now - entry.updatedAt < SOURCE_PREF_TTL_MS;
}

/**
 * 把一次「播放成功」记进偏好表（纯函数，便于单测）。
 * - 冷却期内同一源不重复加分（自动连播因此不会刷分）；
 * - 顺带清掉过期条目，过期即淡出；
 * - 超出上限时按 updatedAt 淘汰最旧的条目。
 */
export function mergeSourcePreference(
  current: Record<string, SourcePreferenceEntry>,
  sourceKey: string,
  now = Date.now()
): Record<string, SourcePreferenceEntry> {
  if (!sourceKey) return current;

  const next: Record<string, SourcePreferenceEntry> = {};
  for (const [key, entry] of Object.entries(current)) {
    if (isPreferenceFresh(entry, now)) next[key] = entry;
  }

  const prev = next[sourceKey];
  if (prev && now - prev.updatedAt < SOURCE_PREF_COOLDOWN_MS) return next;

  next[sourceKey] = {
    score: Math.min(SOURCE_PREF_MAX_SCORE, (prev?.score ?? 0) + 1),
    updatedAt: now,
  };

  const overflow = Object.keys(next).length - SOURCE_PREF_MAX_ENTRIES;
  if (overflow > 0) {
    const oldest = Object.entries(next)
      .sort((a, b) => a[1].updatedAt - b[1].updatedAt)
      .slice(0, overflow)
      .map(([key]) => key);
    for (const key of oldest) delete next[key];
  }
  return next;
}

/** 计算每个源当前的有效偏好分（过期源不在结果里，等价于 0） */
export function preferenceScores(
  map: Record<string, SourcePreferenceEntry>,
  now = Date.now()
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, entry] of Object.entries(map)) {
    if (isPreferenceFresh(entry, now)) out[key] = entry.score;
  }
  return out;
}
