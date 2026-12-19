// 系統ボーナス（配合の親・祖父母の系統で、能力の上限が上がる）の計算。
//
// 点数: その能力を上げる系統なら、親は1体2点・祖父母は1体1点。祖父母4体が全部違う系統なら全能力に＋2点。
// 上限: 切り捨て（基礎値 ×（1 ＋ 点数 × ＋値 ÷ 5000）× サイズ × 行動回数の特性）＋ 性格
// 出典（Game-Cap「系統ボーナスの計算」）に載っているゲーム内の実測値4例と一致することを、tests/dqm4-lineage.test.ts で確かめている。
//
// 系図の決まり（GameWith「系統ボーナスの効果とおすすめ配合」）:
// - 親の系統は、親にしたモンスター自身の系統。祖父母の系統は、その親を作ったときの両親の系統
// - 配合で生まれる子の候補には、親と同じモンスターが入る。だから特殊配合・4体配合でしか作れないモンスターも、
//   1体作ったあと「本人 × 別のモンスター」で作り直せる（親と祖父母の系統を選び直せる）
// - 祖父母の系統は、その親が作れる組み合わせでなければならない（？？？系とゾンビ系の配合からスライム系は生まれない）。
//   ここでは「親にするモンスター自身 × 好きな系統」で親を作る（子の候補から親と同じモンスターを選ぶ）形だけを提案する
import { FAMILY_LABEL, FAMILY_ORDER } from './dictionary';
import { STAT_KEYS } from './build';
import type { BuildRaise, BuildSize } from './build';
import type { Dq4Monster, Dq4Recipe } from './types';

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
export function plannedCaps(m: Dq4Monster, size: BuildSize, raise: BuildRaise, given?: number[]): number[] {
  const points = given ?? (raise.main ? lineagePlans(m.fam, raise.main, raise.sub)[0].points : [0, 0, 0, 0, 0, 0]);
  return statCaps(m, { size, points, plus: PLUS_MAX[m.rank] ?? 0, nature: raise.nature });
}

export interface LineagePlan {
  /** 本人といっしょに親にする、もう1体の系統 */
  partner: string;
  /** 祖父母の空き2枠。[0] は本人側（本人を作り直すときの相手）、[1] はもう1体の側（もう1体を作るときの相手） */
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
  const better = comparePoints(main, sub);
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

/** 点数の良さを比べる（いちばん上げたい能力 → 次に上げたい能力 → 合計）。b のほうが良ければ正 */
function comparePoints(main: Stat, sub: Stat | null) {
  const at = (p: number[], s: Stat | null) => (s ? p[STAT_KEYS.indexOf(s)] : 0);
  const sum = (p: number[]) => p.reduce((a, b) => a + b, 0);
  return (a: number[], b: number[]) => at(b, main) - at(a, main) || at(b, sub) - at(a, sub) || sum(b) - sum(a);
}

const label = (fam: string | null) => (fam ? FAMILY_LABEL[fam] ?? fam : '自由');

/**
 * 系図を、両親と祖父母の4枠ごとに、作る順まで書いた文にする。
 * 例: しんりゅう × スライム系 なら「スライム系のモンスターを スライム系 × ゾンビ系 で作る → しんりゅうを しんりゅう × ？？？系 で作り直す → 2体を配合」
 */
export function planLines(name: string, family: string, plan: LineagePlan): string[] {
  const [a, b] = plan.free;
  const p = label(plan.partner);
  return [
    `両親: ${name}（${label(family)}） × ${p}のモンスター`,
    `祖父母: ${name}側 = ${name}・${label(a)}／${p}側 = ${p}・${label(b)}`,
    `作る順: ①${p}のモンスターと${label(b)}のモンスターを配合し、子の候補から${p}のモンスター（親と同じもの）を選ぶ ②${name}と${label(a)}のモンスターを配合し、子の候補から${name}を選ぶ ③②の${name} × ①で${name}を選ぶ`,
  ];
}

/** 配合のレシピのまま作ったときの系図（いちばん良い形） */
export interface RecipeLineage {
  /** レシピの書き方（「神獣カシャル × にじくじゃく」など） */
  recipe: string;
  /** 両親・祖父母の6枠の名前（モンスターの名前か「スライム系」）。lineage と同じ並び */
  names: { parents: string[]; grands: string[] };
  /** 4体配合（祖父母がレシピで決まる） */
  four: boolean;
  lineage: Lineage;
  points: number[];
}

/**
 * レシピ（図鑑の組み合わせ・特殊配合・4体配合など）から直接作った1体目の系図。
 * 親はレシピで決まる。親を作るときは「親自身 × 好きな系統」で作った前提で、祖父母の空きを選ぶ。
 * 4体配合は祖父母4体が決まり、親は2組それぞれから、どちらかの祖父母と同じモンスターを選ぶ前提にする。
 */
export function recipeLineages(recipes: Dq4Recipe[], famOf: (monster: string) => string | null, main: Stat, sub: Stat | null): RecipeLineage[] {
  const better = comparePoints(main, sub);
  const out: RecipeLineage[] = [];
  for (const r of recipes) {
    let best: RecipeLineage | null = null;
    const consider = (next: Omit<RecipeLineage, 'points'>) => {
      const points = lineagePoints(next.lineage);
      if (!best || better(best.points, points) > 0) best = { ...next, points };
    };
    if (r.grand) {
      const names = r.grand.flat();
      const g = names.map(famOf);
      const recipe = r.grand.map((pair) => pair.join(' × ')).join(' と ');
      for (const i of [0, 1])
        for (const j of [2, 3]) consider({ recipe, four: true, names: { parents: [names[i], names[j]], grands: names }, lineage: { parents: [g[i], g[j]], grands: g } });
    } else if (r.parents?.length === 2) {
      const fams = r.parents.map((p) => ('m' in p ? famOf(p.m) : 'fam' in p ? p.fam : null));
      const pn = r.parents.map((p) => ('m' in p ? p.m : 'fam' in p ? label(p.fam) : p.text));
      const recipe = pn.join(' × ');
      if (fams.some((f) => !f)) continue;
      for (const a of FAMILY_ORDER)
        for (const b of FAMILY_ORDER)
          consider({
            recipe,
            four: false,
            names: { parents: pn, grands: [pn[0], label(a), pn[1], label(b)] },
            lineage: { parents: fams, grands: [fams[0], a, fams[1], b] },
          });
    }
    if (best) out.push(best);
  }
  return out.sort((x, y) => better(x.points, y.points));
}

/** レシピから直接作る系図を、両親と祖父母の4枠ごとに、作る順まで書いた文にする */
export function recipeLines(name: string, r: RecipeLineage): string[] {
  const [p1, p2] = r.names.parents;
  const g = r.names.grands;
  const fam = (i: number) => label(r.lineage.parents[i]);
  const show = (n: string, i: number) => (n === fam(i) ? n : `${n}（${fam(i)}）`);
  if (r.four) {
    return [
      `両親: ${show(p1, 0)} × ${show(p2, 1)}`,
      `祖父母: ${p1}側 = ${g[0]}・${g[1]}／${p2}側 = ${g[2]}・${g[3]}（4体配合のレシピのとおり）`,
      `作る順: ①${g[0]}×${g[1]}で${p1}を選ぶ ②${g[2]}×${g[3]}で${p2}を選ぶ ③2体を配合して${name}`,
    ];
  }
  const own = (n: string, i: number) => (n === fam(i) ? `${n}のモンスター` : n);
  return [
    `両親: ${show(p1, 0)} × ${show(p2, 1)}（レシピのとおり）`,
    `祖父母: ${p1}側 = ${p1}・${g[1]}／${p2}側 = ${p2}・${g[3]}`,
    `作る順: ①${own(p1, 0)}と${g[1]}のモンスターを配合し、子の候補から${own(p1, 0)}（親と同じもの）を選ぶ ②${own(p2, 1)}も同じように${g[3]}のモンスターと配合して作る ③2体を配合して${name}`,
  ];
}
