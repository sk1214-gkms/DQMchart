// 系統ボーナス（配合の親・祖父母の系統で、能力の上限が上がる）の計算。
//
// 点数: その能力を上げる系統なら、親は1体2点・祖父母は1体1点。祖父母4体が全部違う系統なら全能力に＋2点。
// 上限: 切り捨て（基礎値 ×（1 ＋ 点数 × ＋値 ÷ 5000）× サイズ × 行動回数の特性）＋ 性格
// 出典（Game-Cap「系統ボーナスの計算」）に載っているゲーム内の実測値4例と一致することを、tests/dqm4-lineage.test.ts で確かめている。
import { FAMILY_ORDER } from './dictionary';
import { STAT_KEYS } from './build';
import type { BuildRaise, BuildSize } from './build';
import type { Dq4Monster } from './types';

export type Stat = (typeof STAT_KEYS)[number];

/** 系統ごとに上がる能力（どの系統も3つ。どの能力も、上げる系統は4つ） */
export const FAMILY_STATS: Record<string, readonly Stat[]> = {
  slime: ['hp', 'speed', 'wisdom'],
  dragon: ['hp', 'mp', 'attack'],
  nature: ['defense', 'speed', 'wisdom'],
  beast: ['mp', 'defense', 'speed'],
  material: ['attack', 'defense', 'wisdom'],
  demon: ['mp', 'attack', 'defense'],
  zombie: ['hp', 'mp', 'speed'],
  unknown: ['hp', 'attack', 'wisdom'],
};

/** ランクごとの＋値の上限 */
export const PLUS_MAX: Record<string, number> = { G: 3, F: 5, E: 10, D: 20, C: 35, B: 50, A: 70, S: 85, X: 100 };

/** 性格ごとの上限の補正（HP・MP・攻撃・守備・素早さ・賢さ） */
export const NATURES: { name: string; mod: readonly number[] }[] = [
  { name: 'まじめ', mod: [0, 0, 0, 0, 0, 0] },
  { name: 'がんばりや', mod: [200, -100, 0, 0, -100, 0] },
  { name: 'じょうねつか', mod: [0, 200, -100, -100, 0, 0] },
  { name: 'ゆうかん', mod: [-100, 0, 200, 0, 0, -100] },
  { name: 'まけずぎらい', mod: [0, 0, -100, 200, 0, -100] },
  { name: 'ちょとつもうしん', mod: [0, -100, 0, -100, 200, 0] },
  { name: 'れいせい', mod: [-100, 0, 0, 0, -100, 200] },
  { name: 'らくてんか', mod: [100, -100, 100, 0, -100, 0] },
  { name: 'きまぐれ', mod: [100, 0, 0, 100, -100, -100] },
  { name: 'せっきょくてき', mod: [-100, 100, -100, 0, 100, 0] },
  { name: 'たかびしゃ', mod: [-100, 100, 0, -100, 0, 100] },
  { name: 'いのちしらず', mod: [0, 0, 100, -100, 100, -100] },
  { name: 'にんじょうか', mod: [0, -100, -100, 100, 0, 100] },
];

const SIZE_RATE: Record<BuildSize, readonly number[]> = {
  S: [1, 1, 1, 1, 1, 1],
  L: [1.5, 1.5, 1.1, 1.1, 1.1, 1.1],
};

/** 系図の6枠の系統。空き（スカウトした親の祖父母など）は null */
export interface Lineage {
  parents: (string | null)[];
  /** 親1の親2体・親2の親2体 */
  grands: (string | null)[];
}

/** 能力ごとの点数（HP・MP・攻撃・守備・素早さ・賢さ。最大10点） */
export function lineagePoints({ parents, grands }: Lineage): number[] {
  const raises = (fam: string | null, stat: Stat) => (fam && FAMILY_STATS[fam]?.includes(stat) ? 1 : 0);
  const filled = grands.filter((g): g is string => g !== null);
  const varied = filled.length === 4 && new Set(filled).size === 4 ? 2 : 0;
  return STAT_KEYS.map(
    (stat) =>
      parents.reduce((n, f) => n + raises(f, stat) * 2, 0) + grands.reduce((n, f) => n + raises(f, stat), 0) + varied,
  );
}

/** 能力の上限の実数（種で上限まで上げたときの値） */
export function statCaps(
  m: Dq4Monster,
  { size, points, plus, nature }: { size: BuildSize; points: number[]; plus: number; nature: string },
): number[] {
  const mod = NATURES.find((n) => n.name === nature)?.mod ?? NATURES[0].mod;
  const act = (size === 'L' ? m.rateL : m.rateS) ?? [1, 1, 1, 1, 1, 1];
  return STAT_KEYS.map((k, i) => {
    const raised = (m.cap[k] * (5000 + points[i] * plus)) / 5000;
    // 1e-6: 小数の誤差で、ちょうどの値が1つ下に切り捨てられないように
    return Math.floor(raised * SIZE_RATE[size][i] * act[i] + 1e-6) + mod[i];
  });
}

/** 育て方を決めた1体の、仕上がりの上限（系図はいちばん良い組み合わせ・＋値はランクの最大） */
export function plannedCaps(m: Dq4Monster, size: BuildSize, raise: BuildRaise): number[] {
  const points = raise.main ? lineagePlans(m.fam, raise.main, raise.sub)[0].points : [0, 0, 0, 0, 0, 0];
  return statCaps(m, { size, points, plus: PLUS_MAX[m.rank] ?? 0, nature: raise.nature });
}

export interface LineagePlan {
  /** 本人といっしょに親にする、もう1体の系統 */
  partner: string;
  /** 祖父母の空き2枠（本人の相手・もう1体の親の相手）。どちらがどちらでもよい */
  free: [string, string];
  lineage: Lineage;
  points: number[];
}

/**
 * 「本人 × もう1体」で本人を作る系図を、もう1体の系統ごとに1つずつ出す。
 *
 * 配合で生まれる子の候補には、必ず親と同じモンスターが入る。だから本人を親にすれば、相手が何でも本人を作れる。
 * 系図は 親 = 本人・もう1体、祖父母 = 本人・A（本人を作ったときの相手）・もう1体・B（もう1体を作ったときの相手）となり、
 * A と B は自由に選べる。A・B は、いちばん上げたい能力 → 次に上げたい能力 → 点数の合計 の順に良いものを選ぶ。
 */
export function lineagePlans(family: string, main: Stat, sub: Stat | null): LineagePlan[] {
  const at = (p: number[], s: Stat | null) => (s ? p[STAT_KEYS.indexOf(s)] : 0);
  const sum = (p: number[]) => p.reduce((a, b) => a + b, 0);
  const better = (a: number[], b: number[]) => at(b, main) - at(a, main) || at(b, sub) - at(a, sub) || sum(b) - sum(a);
  const plans = FAMILY_ORDER.map((partner) => {
    let best: LineagePlan | null = null;
    FAMILY_ORDER.forEach((a, i) => {
      for (const b of FAMILY_ORDER.slice(i)) {
        const lineage: Lineage = { parents: [family, partner], grands: [family, a, partner, b] };
        const points = lineagePoints(lineage);
        if (!best || better(best.points, points) > 0) best = { partner, free: [a, b], lineage, points };
      }
    });
    return best as unknown as LineagePlan;
  });
  return plans.sort((x, y) => better(x.points, y.points));
}
