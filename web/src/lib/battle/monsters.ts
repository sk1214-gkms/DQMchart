// 対戦ノートで使うモンスター名の候補と、系統・サイズの引き当て。
//
// 候補は同梱の DQM4 一覧（攻略サイトから集めたもの。data/dqm4-monsters.json）。
// 一覧はまだ全種揃っていないので、利用者が登録した内容（一覧に無い名前・系統の修正・
// よく使うサイズ）を一覧より優先する。
import type { MonsterEntry, MonsterSize } from './types';

export interface SeedMonster {
  name: string;
  familyId: string;
  rank?: string | null;
  /** 配合で生まれるときのサイズ。分かっていなければ無し（S として扱う） */
  initialSize?: MonsterSize;
}

export interface MonsterInfo extends MonsterEntry {
  name: string;
  rank: string | null;
  /** 利用者が登録したものなら true。同梱の一覧から引いたものなら false */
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
  const seed = seeds.find((s) => s.name === name);
  if (own) return { name, ...own, rank: seed?.rank ?? null, registered: true };
  if (seed) {
    return {
      name,
      familyId: seed.familyId,
      size: seed.initialSize ?? 'S',
      rank: seed.rank ?? null,
      registered: false,
    };
  }
  return null;
}

/**
 * 入力と同じ名前（ひらがな・カタカナ・全角半角・空白の違いは同じとみなす）を探す。
 * 「すらいむ」と打って完了キーを押したとき、スライムを選ぶため。
 */
export function findExact(
  query: string,
  dict: Record<string, MonsterEntry>,
  seeds: SeedMonster[],
): MonsterInfo | null {
  const q = normalizeForSearch(query);
  if (!q) return null;
  const name = [...Object.keys(dict), ...seeds.map((s) => s.name)].find(
    (n) => normalizeForSearch(n) === q,
  );
  return name ? lookupMonster(name, dict, seeds) : null;
}

/**
 * 選んだ系統・サイズを辞書に登録する必要があるか。
 * 一覧（または既存の登録）と同じなら登録しない。一覧を後で直したとき、古い写しが残って
 * 直した内容を上書きしてしまわないようにするため。
 */
export function needsRegistration(
  name: string,
  entry: MonsterEntry,
  dict: Record<string, MonsterEntry>,
  seeds: SeedMonster[],
): boolean {
  const cur = lookupMonster(name, dict, seeds);
  return !cur || cur.familyId !== entry.familyId || cur.size !== entry.size;
}

/**
 * 入力に合う候補。前方一致を先に、部分一致を後に並べる。
 * 登録済みのものは一覧の候補より前に出す（よく使う名前を早く選べるように）。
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
