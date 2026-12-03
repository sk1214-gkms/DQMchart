// 対戦ノートで使うモンスター名の候補と、系統・サイズの引き当て。
//
// DQM4 のモンスター一覧はまだ同梱していない。候補には DQM3 の名前と系統を「仮の候補」として
// 使い、利用者が登録した内容（DQM4 で系統が違う・新モンスター・L サイズ）を優先する。
import type { MonsterEntry } from './types';

export interface SeedMonster {
  name: string;
  familyId: string;
}

export interface MonsterInfo extends MonsterEntry {
  name: string;
  /** 利用者が登録したものなら true。仮の候補（DQM3）なら false */
  registered: boolean;
}

/** ひらがなをカタカナに寄せ、全角半角や空白の違いをならす（検索用） */
export function normalizeForSearch(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function lookupMonster(
  name: string,
  dict: Record<string, MonsterEntry>,
  seeds: SeedMonster[],
): MonsterInfo | null {
  const own = dict[name];
  if (own) return { name, ...own, registered: true };
  const seed = seeds.find((s) => s.name === name);
  if (seed) return { name, familyId: seed.familyId, size: 'S', registered: false };
  return null;
}

/**
 * 入力に合う候補。前方一致を先に、部分一致を後に並べる。
 * 登録済みのものは仮の候補より前に出す（よく使う名前を早く選べるように）。
 */
export function searchMonsters(
  query: string,
  dict: Record<string, MonsterEntry>,
  seeds: SeedMonster[],
  limit = 8,
): MonsterInfo[] {
  const q = normalizeForSearch(query);
  if (!q) return [];
  const names = [...Object.keys(dict), ...seeds.map((s) => s.name)];
  const unique = Array.from(new Set(names));
  const scored: { info: MonsterInfo; score: number }[] = [];
  for (const name of unique) {
    const n = normalizeForSearch(name);
    const pos = n.indexOf(q);
    if (pos < 0) continue;
    const info = lookupMonster(name, dict, seeds);
    if (!info) continue;
    scored.push({ info, score: (pos === 0 ? 0 : 2) + (info.registered ? 0 : 1) });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.info.name.length - b.info.name.length)
    .slice(0, limit)
    .map((x) => x.info);
}
