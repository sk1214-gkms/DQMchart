// 対戦PTの組み立て（/dqm4/build）の計算部分。
// 特性 → モンスターを比べる → 特技からスキル → スキルの手に入れ方、の順に1体ずつ決めてPTに入れる。
import type { Dq4Dictionary } from './dictionary';
import type { Dq4Monster, Dq4MonsterTrait, Dq4SkillWay } from './types';

export type BuildSize = 'S' | 'L';
/** 組みかけの PT を残すキー（行動順の画面からも読む） */
export const BUILD_KEY = 'dqm4-build-v1';
/** 1体が持てるスキルの数 */
export const MAX_SKILLS = 3;
/** PT の枠（S は1枠・L は2枠） */
export const PARTY_SLOTS = 4;

/** 育て方: 系統ボーナスで上げたい能力と、性格 */
export interface BuildRaise {
  main: (typeof STAT_KEYS)[number] | null;
  sub: (typeof STAT_KEYS)[number] | null;
  nature: string;
}

export interface BuildMember {
  monster: string;
  size: BuildSize;
  skills: string[];
  raise: BuildRaise;
}

/** 決めている途中の1体 */
export interface BuildDraft {
  traits: string[];
  size: BuildSize;
  monster: string | null;
  moves: string[];
  mode: 'and' | 'or';
  skills: string[];
  raise: BuildRaise;
}

export interface BuildState {
  members: BuildMember[];
  draft: BuildDraft;
}

export const STAT_KEYS = ['hp', 'mp', 'attack', 'defense', 'speed', 'wisdom'] as const;

export const EMPTY_DRAFT: BuildDraft = {
  traits: [],
  size: 'S',
  monster: null,
  moves: [],
  mode: 'and',
  skills: [],
  raise: { main: null, sub: null, nature: 'まじめ' },
};

export type StatKey = (typeof STAT_KEYS)[number] | 'total';
export const STAT_LABEL: Record<StatKey, string> = {
  hp: 'HP',
  mp: 'MP',
  attack: '攻撃',
  defense: '守備',
  speed: '素早さ',
  wisdom: '賢さ',
  total: '合計',
};

/** base: 基礎値（種族ごとの元の値）／ cap: そのサイズにしたときの上限（行動回数の特性の分も入る） */
export type StatBasis = 'base' | 'cap';

export function statsOf(m: Dq4Monster, size: BuildSize, basis: StatBasis): number[] {
  const base = STAT_KEYS.map((k) => m.cap[k]);
  if (basis === 'base') return base;
  return size === 'L' ? (m.capL ?? base) : (m.capS ?? base);
}

export function statValue(values: number[], key: StatKey): number {
  return key === 'total' ? values.reduce((a, b) => a + b, 0) : values[STAT_KEYS.indexOf(key)];
}

/** そのサイズで使える特性（L では S の特性も使える） */
export function usableTraits(m: Dq4Monster, size: BuildSize): Dq4MonsterTrait[] {
  return (m.traits ?? []).filter((t) => size === 'L' || !t.l);
}

/** 選んだ特性を、そのサイズで全部使えるモンスター（選んだ能力の高い順） */
export function candidates(dict: Dq4Dictionary, traits: string[], size: BuildSize, sort: StatKey, basis: StatBasis): Dq4Monster[] {
  if (traits.length === 0) return [];
  return dict.data.monsters
    .filter((m) => {
      const have = new Set(usableTraits(m, size).map((t) => t.name));
      return traits.every((t) => have.has(t));
    })
    .sort((a, b) => statValue(statsOf(b, size, basis), sort) - statValue(statsOf(a, size, basis), sort) || a.no - b.no);
}

export interface SkillSource {
  skill: string;
  /** はじめから持っているモンスター */
  holders: Dq4Monster[];
  /** スカウトしたとき2つ目に持っていることがあるモンスター */
  scouts: Dq4Monster[];
  ways: Dq4SkillWay[];
  /** 進化で作るとき: 材料のスキルのうち need 個を最大まで振って配合する */
  recipes: { need: number | null; from: SkillSource[] }[];
  /** 同じ枝の上のほうに出てきたスキル（ここから先はさかのぼらない） */
  repeated?: boolean;
}

/** スキルの手に入れ方。進化で作るものは、材料のスキルまでさかのぼる */
export function skillSource(dict: Dq4Dictionary, name: string, above: string[] = []): SkillSource {
  const skill = dict.skills.get(name);
  const repeated = above.includes(name);
  return {
    skill: name,
    holders: dict.skillMonsters.get(name) ?? [],
    scouts: dict.skillScouts.get(name) ?? [],
    ways: skill?.ways ?? [],
    recipes: repeated
      ? []
      : (skill?.from ?? []).map((e) => ({ need: e.need, from: e.from.map((f) => skillSource(dict, f, [...above, name])) })),
    ...(repeated ? { repeated } : {}),
  };
}

export function slotsOf(members: { size: BuildSize }[]): number {
  return members.reduce((n, m) => n + (m.size === 'L' ? 2 : 1), 0);
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const raiseOf = (v: unknown): BuildRaise => {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const stat = (x: unknown) => STAT_KEYS.find((k) => k === x) ?? null;
  const main = stat(r.main);
  return { main, sub: main && stat(r.sub) !== main ? stat(r.sub) : null, nature: typeof r.nature === 'string' ? r.nature : 'まじめ' };
};
const sizeOf = (v: unknown): BuildSize => (v === 'L' ? 'L' : 'S');

/** 保存した内容を読む。壊れていたり、データから消えた名前が入っていたりしても、読める分だけ使う */
export function parseBuild(json: string | null, dict: Dq4Dictionary): BuildState {
  let raw: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(json ?? '{}');
    if (v && typeof v === 'object') raw = v as Record<string, unknown>;
  } catch {
    // 壊れていたら空から始める
  }
  const skillsIn = (v: unknown) => [...new Set(strings(v))].filter((s) => dict.skills.has(s)).slice(0, MAX_SKILLS);
  const members: BuildMember[] = [];
  for (const m of Array.isArray(raw.members) ? (raw.members as Record<string, unknown>[]) : []) {
    const monster = typeof m?.monster === 'string' ? m.monster : '';
    const next = { monster, size: sizeOf(m?.size), skills: skillsIn(m?.skills), raise: raiseOf(m?.raise) };
    if (!dict.monsters.has(monster) || members.some((x) => x.monster === monster)) continue;
    if (slotsOf([...members, next]) <= PARTY_SLOTS) members.push(next);
  }
  const d = (raw.draft && typeof raw.draft === 'object' ? raw.draft : {}) as Record<string, unknown>;
  return {
    members,
    draft: {
      traits: [...new Set(strings(d.traits))].filter((t) => dict.traits.has(t)),
      size: sizeOf(d.size),
      monster: typeof d.monster === 'string' && dict.monsters.has(d.monster) ? d.monster : null,
      moves: [...new Set(strings(d.moves))].filter((m) => dict.moves.has(m)),
      mode: d.mode === 'or' ? 'or' : 'and',
      skills: skillsIn(d.skills),
      raise: raiseOf(d.raise),
    },
  };
}
