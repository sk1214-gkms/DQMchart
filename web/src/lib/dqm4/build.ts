// 対戦PT（/dqm4/build）の計算と保存。
// 画面はゲームの「パーティ編成」と同じ考え方: 4枠の PT を直接編集し、空いている枠を押して選ぶ。
import { FAMILY_LABEL } from './dictionary';
import type { Dq4Dictionary } from './dictionary';
import type { Dq4Monster, Dq4MonsterTrait, Dq4SkillWay } from './types';

export type BuildSize = 'S' | 'L';
/** PT を残すキー（行動順の画面からも読む） */
export const BUILD_KEY = 'dqm4-build-v2';
/** 前の形（確定した PT と、決めている途中の1体に分かれていた）。読むだけで、書かない */
export const OLD_BUILD_KEY = 'dqm4-build-v1';
/** 1体が持てるスキルの数 */
export const MAX_SKILLS = 3;
/** PT の枠（S は1枠・L は2枠） */
export const PARTY_SLOTS = 4;

export const STAT_KEYS = ['hp', 'mp', 'attack', 'defense', 'speed', 'wisdom'] as const;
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

/** 育て方: 系統ボーナスで上げたい能力と、性格 */
export interface BuildRaise {
  main: (typeof STAT_KEYS)[number] | null;
  sub: (typeof STAT_KEYS)[number] | null;
  nature: string;
  /** 実際の系図（指定したときだけ）。あると、main・sub からの提案ではなく、これで系統ボーナスを数える */
  lineage?: BuildLineage;
}

/**
 * 実際に使った親・祖父母。1枠ずつ、モンスターの名前か系統 ID（slime など）。空き（スカウトした親の祖父母など）は ''。
 * grands は 親1の親2体・親2の親2体 の順
 */
export interface BuildLineage {
  parents: [string, string];
  grands: [string, string, string, string];
}

export const EMPTY_RAISE: BuildRaise = { main: null, sub: null, nature: 'まじめ' };

/** アクセサリー。上がる能力は1つ・2つ・全部（6つ）のどれか、特性は強化の回数（2回まで）と同じ数 */
export interface BuildAccessory {
  kind: 'ring' | 'neck' | 'crown';
  stats: (typeof STAT_KEYS)[number][];
  /** 付けた特性（かんむりだけ。強化の回数まで） */
  traits: string[];
  /** 強化の回数（0〜2）。無ければ特性の数（前の保存形式） */
  level?: number;
}

export interface BuildMember {
  monster: string;
  size: BuildSize;
  skills: string[];
  raise: BuildRaise;
  acc?: BuildAccessory;
  /** 構築シートに書く役割（自由な文） */
  role?: string;
}

/** 構築シートの文章 */
export interface BuildSheet {
  title: string;
  aim: string;
  /** 行動順の図に並べる相手 */
  rivals: { name: string; speed: number }[];
  /** 相手別の動き */
  plans: { foe: string; plan: string }[];
}

export const EMPTY_SHEET: BuildSheet = { title: '', aim: '', rivals: [], plans: [] };

/** base: 基礎値（種族ごとの元の値）／ cap: そのサイズにしたときの上限（行動回数の特性の分も入る） */
export type StatBasis = 'base' | 'cap';

/** 探している条件（画面を行き来しても残す） */
export interface BuildFind {
  traits: string[];
  size: BuildSize;
  sort: StatKey;
  basis: StatBasis;
  moves: string[];
  mode: 'and' | 'or';
}

export interface BuildState {
  members: BuildMember[];
  /** 編集している枠（members.length なら、これから足す1体） */
  active: number;
  find: BuildFind;
  sheet?: BuildSheet;
}

export const EMPTY_FIND: BuildFind = { traits: [], size: 'S', sort: 'total', basis: 'base', moves: [], mode: 'and' };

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

/** 選んだ特性を、そのサイズで全部使えるモンスター（選んだ能力の高い順）。特性を選んでいなければ全員 */
export function candidates(
  dict: Dq4Dictionary,
  traits: string[],
  size: BuildSize,
  sort: StatKey,
  basis: StatBasis,
): Dq4Monster[] {
  return dict.data.monsters
    .filter((m) => {
      if (traits.length === 0) return true;
      const have = new Set(usableTraits(m, size).map((t) => t.name));
      return traits.every((t) => have.has(t));
    })
    .sort(
      (a, b) =>
        statValue(statsOf(b, size, basis), sort) - statValue(statsOf(a, size, basis), sort) || a.no - b.no,
    );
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

/** スキルの手に入れ方を一言で（一覧の行に出す） */
export function sourceSummary(dict: Dq4Dictionary, name: string): string {
  const s = skillSource(dict, name);
  if (s.holders.length > 0) {
    return `${s.holders.slice(0, 2).map((m) => m.name).join('、')}${s.holders.length > 2 ? ` ほか${s.holders.length - 2}体` : ''}が持つ`;
  }
  if (s.recipes.length > 0) return '進化で作る';
  if (s.scouts.length > 0) return 'スカウトで付くことがある';
  if (s.ways.length > 0) return s.ways[0].how.startsWith('証') ? '証で覚える' : `${s.ways[0].how}から`;
  return '手に入れ方は不明';
}

export function slotsOf(members: { size: BuildSize }[]): number {
  return members.reduce((n, m) => n + (m.size === 'L' ? 2 : 1), 0);
}

/** index の枠を size にしても（空き枠なら足しても）、4枠に収まるか */
export function fits(members: BuildMember[], index: number, size: BuildSize): boolean {
  return slotsOf([...members.filter((_, i) => i !== index), { size }]) <= PARTY_SLOTS;
}

/** 編集中の枠にモンスターを入れる。入れ替えでは、決めてあるスキルと育て方を残す */
export function putMonster(state: BuildState, monster: string, size: BuildSize): BuildState {
  const { members, active } = state;
  if (members.some((m, i) => m.monster === monster && i !== active) || !fits(members, active, size)) return state;
  const current = members[active];
  const next: BuildMember = current
    ? { ...current, monster, size }
    : { monster, size, skills: [], raise: EMPTY_RAISE };
  return { ...state, members: current ? members.map((m, i) => (i === active ? next : m)) : [...members, next] };
}

export function patchMember(state: BuildState, patch: Partial<BuildMember>): BuildState {
  return { ...state, members: state.members.map((m, i) => (i === state.active ? { ...m, ...patch } : m)) };
}

export function removeMember(state: BuildState, index: number): BuildState {
  const members = state.members.filter((_, i) => i !== index);
  return { ...state, members, active: Math.max(0, Math.min(index, members.length - 1)) };
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const sizeOf = (v: unknown): BuildSize => (v === 'L' ? 'L' : 'S');
const raiseOf = (v: unknown, dict: Dq4Dictionary): BuildRaise => {
  const r = record(v);
  const stat = (x: unknown) => STAT_KEYS.find((k) => k === x) ?? null;
  const main = stat(r.main);
  const lineage = lineageOf(r.lineage, dict);
  return {
    main,
    sub: main && stat(r.sub) !== main ? stat(r.sub) : null,
    nature: typeof r.nature === 'string' ? r.nature : 'まじめ',
    ...(lineage ? { lineage } : {}),
  };
};

/** 系図の1枠は、データにあるモンスターの名前か系統 ID だけ残す。全部空なら系図なし */
function lineageOf(v: unknown, dict: Dq4Dictionary): BuildLineage | undefined {
  if (!v) return undefined;
  const l = record(v);
  const slot = (x: unknown) => (typeof x === 'string' && (dict.monsters.has(x) || x in FAMILY_LABEL) ? x : '');
  const list = (x: unknown, n: number) => Array.from({ length: n }, (_, i) => slot(Array.isArray(x) ? x[i] : undefined));
  const parents = list(l.parents, 2) as BuildLineage['parents'];
  const grands = list(l.grands, 4) as BuildLineage['grands'];
  return [...parents, ...grands].some(Boolean) ? { parents, grands } : undefined;
}

/**
 * 保存した内容を読む。壊れていたり、データから消えた名前が入っていたりしても、読める分だけ使う。
 * 前の形（draft がある）なら、途中だった1体も PT の最後に入れて引き継ぐ。
 */
/** 自由な文は長さだけ抑える（共有リンクから来ることもある） */
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

function accOf(v: unknown, dict: Dq4Dictionary): BuildAccessory | undefined {
  const a = record(v);
  const kind = (['ring', 'neck', 'crown'] as const).find((k) => k === a.kind);
  const stats = STAT_KEYS.filter((k) => strings(a.stats).includes(k));
  if (!kind || ![1, 2, 6].includes(stats.length)) return undefined;
  const traits = [...new Set(strings(a.traits))].filter((t) => dict.traits.get(t)?.acc).slice(0, 2);
  const raw = Number(a.level);
  // 前の保存形式（level なし）は、特性の数だけ強化した扱い。特性の数より少ない強化はありえないので上げる
  const level = Math.max(traits.length, Number.isInteger(raw) ? Math.min(2, Math.max(0, raw)) : traits.length);
  return { kind, stats, traits, level };
}

function sheetOf(v: unknown): BuildSheet | undefined {
  if (!v) return undefined;
  const s = record(v);
  const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, 12).map(record) : []);
  return {
    title: text(s.title, 60),
    aim: text(s.aim, 300),
    rivals: list(s.rivals).map((r) => ({ name: text(r.name, 30), speed: Math.min(9999, Math.max(0, Math.floor(Number(r.speed) || 0))) })),
    plans: list(s.plans).map((p) => ({ foe: text(p.foe, 40), plan: text(p.plan, 400) })),
  };
}

export function parseBuild(json: string | null, dict: Dq4Dictionary): BuildState {
  let raw: Record<string, unknown> = {};
  try {
    raw = record(JSON.parse(json ?? '{}'));
  } catch {
    // 壊れていたら空から始める
  }
  const draft = record(raw.draft);
  const members: BuildMember[] = [];
  for (const v of [...(Array.isArray(raw.members) ? raw.members : []), ...(raw.draft ? [draft] : [])]) {
    const m = record(v);
    const monster = typeof m.monster === 'string' ? m.monster : '';
    if (!dict.monsters.has(monster) || members.some((x) => x.monster === monster)) continue;
    const next: BuildMember = {
      monster,
      size: sizeOf(m.size),
      skills: [...new Set(strings(m.skills))].filter((s) => dict.skills.has(s)).slice(0, MAX_SKILLS),
      raise: raiseOf(m.raise, dict),
    };
    const acc = accOf(m.acc, dict);
    if (acc) next.acc = acc;
    if (text(m.role, 200)) next.role = text(m.role, 200);
    if (slotsOf([...members, next]) <= PARTY_SLOTS) members.push(next);
  }
  const f = raw.draft ? draft : record(raw.find);
  const active = Number.isInteger(raw.active) ? (raw.active as number) : Math.max(0, members.length - 1);
  return {
    members,
    active: Math.min(Math.max(0, active), members.length),
    find: {
      traits: [...new Set(strings(f.traits))].filter((t) => dict.traits.has(t)),
      size: sizeOf(f.size),
      sort: [...STAT_KEYS, 'total' as const].find((k) => k === f.sort) ?? 'total',
      basis: f.basis === 'cap' ? 'cap' : 'base',
      moves: [...new Set(strings(f.moves))].filter((m) => dict.moves.has(m)),
      mode: f.mode === 'or' ? 'or' : 'and',
    },
    ...(raw.sheet ? { sheet: sheetOf(raw.sheet) } : {}),
  };
}
