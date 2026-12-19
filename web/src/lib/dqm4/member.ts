// PT の1体の仕上がり: 育て方で決まる上限に、スキルとアクセサリーの分を足した値と、耐性。
// スキルの「すばやさ+48」やアクセサリーの分が上限にそのまま足される、という前提で計算する（ゲーム内では未確認）。
import { STAT_KEYS } from './build';
import type { BuildAccessory, BuildMember } from './build';
import { unpackResist } from './dictionary';
import type { Dq4Dictionary } from './dictionary';
import { plannedCaps } from './lineage';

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
export function memberStats(dict: Dq4Dictionary, m: BuildMember): number[] {
  const caps = plannedCaps(dict.monsters.get(m.monster)!, m.size, m.raise);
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
