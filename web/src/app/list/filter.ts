// 図鑑の絞り込み（名前・系統・ランク・入手不可を隠す）と、系統・ランクのチップに出す件数。
//
// チップの件数は「そのチップを選んだら何体出るか」に合わせる。
// 名前・入手不可を隠す・もう一方の軸（系統ならランク、ランクなら系統）の今の条件をかけて数え、
// 自分の軸の選択だけは数に入れない（同じ軸の中は「どれか」で足し合わせるため）。
// こうしないと「めたる」で絞っても「S 31」と出て、押すと0件になる。
import type { Monster } from '@/lib/engine/types';

export interface ListConditions {
  /** ならした名前（normalizeForSearch 済み）。空なら名前では絞らない */
  text: string;
  families: ReadonlySet<string>;
  ranks: ReadonlySet<string>;
  /** 手に入るモンスターの集合。これに無いものを隠す。null なら隠さない（隠す設定が切れているか、計算中） */
  reachable: ReadonlySet<string> | null;
}

/** 名前・入手不可の条件（系統・ランクより前にかける共通の条件） */
function passBase(m: Monster, names: ReadonlyMap<string, string>, c: ListConditions): boolean {
  if (c.text && !names.get(m.id)?.includes(c.text)) return false;
  if (c.reachable && !c.reachable.has(m.id)) return false;
  return true;
}

function passFamily(m: Monster, c: ListConditions): boolean {
  return c.families.size === 0 || c.families.has(m.familyId);
}

function passRank(m: Monster, c: ListConditions): boolean {
  return c.ranks.size === 0 || c.ranks.has(m.rank);
}

/** すべての条件に合うモンスター（並びはデータの順のまま） */
export function filterMonsters(
  monsters: readonly Monster[],
  names: ReadonlyMap<string, string>,
  c: ListConditions,
): Monster[] {
  return monsters.filter((m) => passBase(m, names, c) && passFamily(m, c) && passRank(m, c));
}

/**
 * 系統・ランクのチップに出す件数。
 * 系統の件数は「名前・入手不可・ランク」の条件で、ランクの件数は「名前・入手不可・系統」の条件で数える。
 */
export function facetCounts(
  monsters: readonly Monster[],
  names: ReadonlyMap<string, string>,
  c: ListConditions,
): { fam: Map<string, number>; rank: Map<string, number> } {
  const fam = new Map<string, number>();
  const rank = new Map<string, number>();
  for (const m of monsters) {
    if (!passBase(m, names, c)) continue;
    if (passRank(m, c)) fam.set(m.familyId, (fam.get(m.familyId) ?? 0) + 1);
    if (passFamily(m, c)) rank.set(m.rank, (rank.get(m.rank) ?? 0) + 1);
  }
  return { fam, rank };
}
