// PT の1体の仕上がり: 育て方で決まる上限に、スキルとアクセサリーの分を足した値と、耐性。
// スキルの「すばやさ+48」やアクセサリーの分が上限にそのまま足される、という前提で計算する（ゲーム内では未確認）。
import { STAT_KEYS } from './build';
import type { BuildAccessory, BuildLineage, BuildMember } from './build';
import { FAMILY_LABEL, unpackResist } from './dictionary';
import type { Dq4Dictionary } from './dictionary';
import { lineagePlans, lineagePoints, plannedCaps, recipeLineages } from './lineage';
import type { Lineage, LineagePlan, RecipeLineage, Stat } from './lineage';
import type { Dq4Monster, Dq4Parent } from './types';

/** スキルの段の名前（「すばやさ+48」）と能力の対応。並びは STAT_KEYS と同じ */
const STAGE_NAME = ['最大HP', '最大MP', '攻撃力', '守備力', 'すばやさ', 'かしこさ'];

/** 3つのスキルを全部振ったときに上がる能力 */
export function skillBonus(dict: Dq4Dictionary, skills: string[]): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  for (const stage of skills.flatMap((s) => dict.skills.get(s)?.stages ?? [])) {
    const m = /^(.+)\+(\d+)$/.exec(stage.name);
    const i = m ? STAGE_NAME.indexOf(m[1]) : -1;
    if (m && i >= 0) out[i] += Number(m[2]);
  }
  return out;
}

export const ACCESSORY_KINDS = { ring: 'ゆびわ', neck: '首かざり', crown: 'かんむり' } as const;
export type AccessoryKind = keyof typeof ACCESSORY_KINDS;

/** 上がる量: 種類 → 上がる能力の数（1つ・2つ・全部）→ 強化の回数（0〜2） */
const ACCESSORY_AMOUNT: Record<AccessoryKind, Record<1 | 2 | 6, [number, number, number]>> = {
  ring: { 1: [10, 25, 40], 2: [5, 15, 25], 6: [5, 10, 15] },
  neck: { 1: [30, 45, 60], 2: [15, 25, 40], 6: [10, 15, 25] },
  crown: { 1: [50, 75, 100], 2: [25, 40, 60], 6: [15, 25, 40] },
};

/** アクセサリーの名前に使う能力の呼び名（命＝HP、力＝攻撃 など） */
export const ACCESSORY_STAT = ['命', '不思議', '力', '守り', '素早さ', '賢さ'];

/** 強化の回数（0〜2）。前の保存形式には level が無く、付けた特性の数を強化の回数としていた */
export function accessoryLevel(acc: BuildAccessory): 0 | 1 | 2 {
  return Math.min(2, Math.max(acc.level ?? 0, acc.traits.length)) as 0 | 1 | 2;
}

/** 特性を付けられるのは、かんむりだけ（コナモノのステータス計算の仕様。ゆびわ・首かざりは強化しても特性は付かない） */
export function accessoryTakesTraits(kind: AccessoryKind): boolean {
  return kind === 'crown';
}

/** 上がる量は、種類・上がる能力の数・強化の回数で決まる。サイズや行動回数の倍率はかけずに足す */
export function accessoryBonus(acc: BuildAccessory | undefined): number[] {
  if (!acc) return [0, 0, 0, 0, 0, 0];
  const n = ACCESSORY_AMOUNT[acc.kind][acc.stats.length as 1 | 2 | 6][accessoryLevel(acc)];
  return STAT_KEYS.map((k) => (acc.stats.includes(k) ? n : 0));
}

export function accessoryName(acc: BuildAccessory): string {
  const stats = acc.stats.length === 6 ? '万能' : STAT_KEYS.flatMap((k, i) => (acc.stats.includes(k) ? [ACCESSORY_STAT[i]] : [])).join('と');
  return `${stats}の${ACCESSORY_KINDS[acc.kind]}${'＋'.repeat(accessoryLevel(acc))}`;
}

/** 仕上がりの能力（上限＋スキル＋アクセサリー） */
export function memberStats(dict: Dq4Dictionary, m: BuildMember, points?: number[]): number[] {
  const given = points ?? (m.raise.lineage ? lineagePoints(lineageFamilies(dict, m.raise.lineage)) : bestLineage(dict, m.monster, m.raise.main, m.raise.sub)?.points);
  const caps = plannedCaps(dict.monsters.get(m.monster)!, m.size, m.raise, given);
  const skill = skillBonus(dict, m.skills);
  const acc = accessoryBonus(m.acc);
  return caps.map((v, i) => v + skill[i] + acc[i]);
}

/** ガードの特性の名前で使う呼び名（耐性の項目名と違うものだけ） */
const GUARD_NAME: Record<string, string> = { 混乱: 'こんらん', 眠り: 'ねむり', 毒: 'どく' };

/** 耐性の値。スキルの「○○ガード大」は1つで＋25、アクセサリーの「○○ガード小」は＋10 */
export function memberResist(dict: Dq4Dictionary, m: BuildMember): { key: string; value: number }[] {
  const monster = dict.monsters.get(m.monster)!;
  if (!monster.res) return [];
  const stages = m.skills.flatMap((s) => dict.skills.get(s)?.stages ?? []).map((s) => s.name);
  return unpackResist(monster.res, m.size).map(({ key, value }) => {
    const name = GUARD_NAME[key] ?? key;
    const big = stages.filter((s) => s === `${name}ガード大`).length;
    const small = m.acc?.traits.includes(`${name}ガード小`) ? 1 : 0;
    return { key, value: value + big * 25 + small * 10 };
  });
}

/** 系図の1枠の系統。モンスターの名前ならそのモンスターの系統、系統 ID ならそのまま。空きは null */
export function slotFamily(dict: Dq4Dictionary, slot: string): string | null {
  if (!slot) return null;
  if (slot in FAMILY_LABEL) return slot;
  return dict.monsters.get(slot)?.fam ?? null;
}

export function lineageFamilies(dict: Dq4Dictionary, l: BuildLineage): Lineage {
  return { parents: l.parents.map((x) => slotFamily(dict, x)), grands: l.grands.map((x) => slotFamily(dict, x)) };
}

/** 1枠の書き方（モンスターなら「スライム（スライム系）」、系統なら「スライム系」、空きは「空き」） */
export function slotLabel(dict: Dq4Dictionary, slot: string): string {
  const fam = slotFamily(dict, slot);
  if (!fam) return '空き';
  return slot in FAMILY_LABEL ? FAMILY_LABEL[fam] : `${slot}（${FAMILY_LABEL[fam]}）`;
}

/** レシピの親1つが、系図の1枠に入るものと合うか */
function parentFits(dict: Dq4Dictionary, p: Dq4Parent, slot: string): boolean {
  if ('m' in p) return slot === p.m || (slot in FAMILY_LABEL && dict.monsters.get(p.m)?.fam === slot);
  if ('fam' in p) return slotFamily(dict, slot) === p.fam;
  return true;
}

/**
 * 2枠（モンスターか系統）を配合して、target（モンスターか系統）が作れるか。
 * 作れるのは: どちらかが target と同じ（子の候補に親と同じモンスターが入る）、またはデータのレシピに合うとき。
 * 4体配合はひ孫の代まで見ないと分からないので、作れる扱いにする
 */
function canMake(dict: Dq4Dictionary, target: string, a: string, b: string): boolean {
  const fam = slotFamily(dict, target);
  const isFamily = target in FAMILY_LABEL;
  if (isFamily ? [a, b].some((x) => slotFamily(dict, x) === fam) : [a, b].some((x) => x === target || (x in FAMILY_LABEL && x === fam))) return true;
  const candidates: Dq4Monster[] = isFamily ? dict.data.monsters.filter((m) => m.fam === fam) : [dict.monsters.get(target)!];
  return candidates.some((m) =>
    (m.get ?? []).some(
      (g) =>
        g.how === 'breed' &&
        g.recipes.some((r) => {
          if (r.grand) return true;
          const [x, y] = r.parents ?? [];
          return Boolean(x && y) && ((parentFits(dict, x, a) && parentFits(dict, y, b)) || (parentFits(dict, x, b) && parentFits(dict, y, a)));
        }),
    ),
  );
}

/** 指定された系図で、データ上は作れない（かもしれない）つながりの説明。空きの枠がからむところは見ない */
export function lineageProblems(dict: Dq4Dictionary, child: string, l: BuildLineage): string[] {
  const out: string[] = [];
  const pair = (target: string, a: string, b: string, who: string) => {
    if (!target || !a || !b || canMake(dict, target, a, b)) return;
    out.push(`${who}「${slotLabel(dict, target)}」は、「${slotLabel(dict, a)} × ${slotLabel(dict, b)}」からは作れない（親と同じものが入っておらず、データのレシピにも無い）`);
  };
  pair(child, l.parents[0], l.parents[1], '本人');
  pair(l.parents[0], l.grands[0], l.grands[1], '親1');
  pair(l.parents[1], l.grands[2], l.grands[3], '親2');
  return out;
}

/** 特殊配合・4体配合など、名前の決まった組み合わせでしか作れない（フィールドにも、系統で決まる配合にもいない）ときの、そのレシピ */
export function fixedRecipes(m: Dq4Monster) {
  const gets = m.get ?? [];
  const recipes = gets.flatMap((g) => (g.how === 'breed' ? g.recipes : []));
  const open = gets.some((g) => g.how === 'field') || recipes.some((r) => /^(系統配合|ランク配合)/.test(r.kind));
  return open ? [] : recipes;
}

export type BestLineage =
  | { kind: 'remake'; plan: LineagePlan; points: number[]; recipe?: RecipeLineage }
  | { kind: 'recipe'; recipe: RecipeLineage; points: number[]; plan: LineagePlan };

/**
 * いちばん上がる系図。ふつうは「本人 × もう1体」で作り直す形（lineagePlans）。
 * レシピでしか作れないモンスターは、レシピから直接作った1体目のほうが上がることがまれにあるので、比べて良いほうを選ぶ（同じなら作り直す形）
 */
export function bestLineage(dict: Dq4Dictionary, monster: string, main: Stat | null, sub: Stat | null): BestLineage | null {
  if (!main) return null;
  const m = dict.monsters.get(monster)!;
  const plan = lineagePlans(m.fam, main, sub)[0];
  const recipe = recipeLineages(fixedRecipes(m), (n) => dict.monsters.get(n)?.fam ?? null, main, sub)[0];
  if (!recipe) return { kind: 'remake', plan, points: plan.points };
  const i = STAT_KEYS.indexOf(main);
  const j = sub ? STAT_KEYS.indexOf(sub) : -1;
  const sum = (p: number[]) => p.reduce((a, b) => a + b, 0);
  const diff = recipe.points[i] - plan.points[i] || (j >= 0 ? recipe.points[j] - plan.points[j] : 0) || sum(recipe.points) - sum(plan.points);
  return diff > 0 ? { kind: 'recipe', recipe, points: recipe.points, plan } : { kind: 'remake', plan, points: plan.points, recipe };
}
