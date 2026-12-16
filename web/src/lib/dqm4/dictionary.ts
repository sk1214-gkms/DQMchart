// DQM4 じてん: データから「逆引き」の表を作り、名前で検索する。
//
// 攻略サイトでは「特技 → 覚えるスキル → そのスキルを持つモンスター」をたどるのに検索を何度もする。
// ここでは読み込んだときに逆向きの表を全部作っておき、どの項目からも1回押すだけで隣へ移れるようにする。
import { normalizeForSearch } from '@/lib/battle/monsters';
import { RESIST_KEYS, RESIST_LABEL } from './types';
import type {
  Dq4Data,
  Dq4Expedition,
  Dq4Kind,
  Dq4Monster,
  Dq4Move,
  Dq4Parent,
  Dq4Resist,
  Dq4Skill,
  Dq4Trait,
} from './types';

export const KIND_LABEL: Record<Dq4Kind, string> = {
  monster: 'モンスター',
  skill: 'スキル',
  move: '特技',
  trait: '特性',
};

/** 同じ点数のときに上に出す順（名前で探す人が多い順） */
const KIND_ORDER: Dq4Kind[] = ['monster', 'skill', 'move', 'trait'];

export const RANK_ORDER = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X'];

export const FAMILY_LABEL: Record<string, string> = {
  slime: 'スライム系',
  dragon: 'ドラゴン系',
  nature: '自然系',
  beast: '魔獣系',
  material: '物質系',
  demon: '悪魔系',
  zombie: 'ゾンビ系',
  unknown: '？？？系',
};
export const FAMILY_ORDER = Object.keys(FAMILY_LABEL);

/** スキルのどの段で覚えるか */
export interface SkillUse {
  skill: Dq4Skill;
  pt: number;
  power?: string;
}

export interface TraitHolder {
  monster: Dq4Monster;
  lv: number;
  l: boolean;
}

/** このスキルを進化に使う先 */
export interface SkillEvolution {
  to: string;
  /** いっしょに最大まで振るスキル（need が 2 で候補が複数なら、そのうちどれか） */
  partners: string[];
  need: number | null;
}

export interface MakeUse {
  child: Dq4Monster;
  kind: string;
  /** もう一方の親（モンスター・系統など）。4体配合では、ほかの祖父母3体 */
  others: Dq4Parent[];
}

export interface SearchEntry {
  kind: Dq4Kind;
  name: string;
  /** 検索用に整えた名前と読み */
  keys: string[];
  /** 検索用に整えた効果の説明（特技・特性。「マヒ」で、マヒさせる特技・防ぐ特性も出すため） */
  text?: string;
}

export interface Dq4Dictionary {
  data: Dq4Data;
  monsters: Map<string, Dq4Monster>;
  skills: Map<string, Dq4Skill>;
  moves: Map<string, Dq4Move>;
  traits: Map<string, Dq4Trait>;
  /** 特技 → 覚えるスキル（pt の小さい順） */
  moveSkills: Map<string, SkillUse[]>;
  /** 特性（「最大MP+16」のような効果も）→ 覚えるスキル */
  traitSkills: Map<string, SkillUse[]>;
  /** 特性 → 持っているモンスター（使える条件つき） */
  traitMonsters: Map<string, TraitHolder[]>;
  /** スキル → はじめから持っているモンスター */
  skillMonsters: Map<string, Dq4Monster[]>;
  /** スキル → スカウトしたとき2つ目に持っていることがあるモンスター */
  skillScouts: Map<string, Dq4Monster[]>;
  /** スキル → 進化先 */
  skillNext: Map<string, SkillEvolution[]>;
  /** モンスター → それを親にして作れるモンスター */
  monsterMakes: Map<string, MakeUse[]>;
  entries: SearchEntry[];
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

const byRank = (a: Dq4Monster, b: Dq4Monster) =>
  RANK_ORDER.indexOf(a.rank) - RANK_ORDER.indexOf(b.rank) || a.no - b.no;

export function buildDictionary(data: Dq4Data): Dq4Dictionary {
  const monsters = new Map(data.monsters.map((m) => [m.name, m]));
  const skills = new Map(data.skills.map((s) => [s.name, s]));
  const moves = new Map(data.moves.map((m) => [m.name, m]));
  const traits = new Map(data.traits.map((t) => [t.name, t]));

  const moveSkills = new Map<string, SkillUse[]>();
  const traitSkills = new Map<string, SkillUse[]>();
  const skillNext = new Map<string, SkillEvolution[]>();
  for (const skill of data.skills) {
    for (const st of skill.stages ?? []) {
      if (st.type === 'effect') continue;
      push(st.type === 'move' ? moveSkills : traitSkills, st.name, { skill, pt: st.pt, power: st.power });
    }
    for (const evo of skill.from ?? []) {
      for (const src of evo.from) {
        push(skillNext, src, { to: skill.name, partners: evo.from.filter((x) => x !== src), need: evo.need });
      }
    }
  }
  // 早く覚えられるスキルを上に（同じ pt なら読みの五十音順。漢字のままだと文字コード順になる）
  const reading = (s: Dq4Skill) => s.kana ?? s.name;
  for (const list of [...moveSkills.values(), ...traitSkills.values()]) {
    list.sort((a, b) => a.pt - b.pt || reading(a.skill).localeCompare(reading(b.skill), 'ja'));
  }

  const traitMonsters = new Map<string, TraitHolder[]>();
  const skillMonsters = new Map<string, Dq4Monster[]>();
  const skillScouts = new Map<string, Dq4Monster[]>();
  const monsterMakes = new Map<string, MakeUse[]>();
  for (const m of data.monsters) {
    for (const t of m.traits ?? []) push(traitMonsters, t.name, { monster: m, lv: t.lv, l: Boolean(t.l) });
    if (m.skill) push(skillMonsters, m.skill, m);
    for (const s of m.scout2 ?? []) push(skillScouts, s, m);
    for (const way of m.get ?? []) {
      if (way.how !== 'breed') continue;
      for (const r of way.recipes) {
        const parents: Dq4Parent[] = r.parents ?? (r.grand ?? []).flat().map((g) => ({ m: g }));
        const seen = new Set<string>();
        parents.forEach((p, i) => {
          if (!('m' in p) || seen.has(p.m)) return;
          seen.add(p.m);
          push(monsterMakes, p.m, { child: m, kind: r.kind, others: parents.filter((_, j) => j !== i) });
        });
      }
    }
  }
  // 「はじめから」→ 低いレベルの順。同じ条件ならランクの低い順（手に入れやすい順）
  for (const list of traitMonsters.values()) {
    list.sort((a, b) => Number(a.l) - Number(b.l) || a.lv - b.lv || byRank(a.monster, b.monster));
  }
  for (const list of [...skillMonsters.values(), ...skillScouts.values()]) list.sort(byRank);
  for (const list of monsterMakes.values()) list.sort((a, b) => byRank(a.child, b.child));

  const entries: SearchEntry[] = [];
  const add = (kind: Dq4Kind, name: string, kana?: string, text?: string) =>
    entries.push({
      kind,
      name,
      keys: [...new Set([name, kana].filter(Boolean).map((k) => normalizeForSearch(k!)))],
      ...(text ? { text: normalizeForSearch(text) } : {}),
    });
  for (const m of data.monsters) add('monster', m.name, m.kana);
  for (const s of data.skills) add('skill', s.name, s.kana);
  for (const m of data.moves) add('move', m.name, m.kana, m.sum);
  for (const t of data.traits) add('trait', t.name, t.kana, t.sum);

  return {
    data,
    monsters,
    skills,
    moves,
    traits,
    moveSkills,
    traitSkills,
    traitMonsters,
    skillMonsters,
    skillScouts,
    skillNext,
    monsterMakes,
    entries,
  };
}

export interface SearchHit {
  kind: Dq4Kind;
  name: string;
  /** 0 名前・読みが一致 1 先頭が一致 2 途中に含む 3 効果の説明に含む */
  score: number;
}

export interface SearchResult {
  hits: SearchHit[];
  /** 種類ごとの件数（絞り込みのボタンに出す） */
  counts: Record<Dq4Kind, number>;
}

/** 名前・読みで探す。ひらがな・カタカナ・全角半角・空白の違いは同じとみなす */
export function search(dict: Dq4Dictionary, query: string, kind?: Dq4Kind | null, limit = 80): SearchResult {
  const q = normalizeForSearch(query);
  const counts: Record<Dq4Kind, number> = { monster: 0, skill: 0, move: 0, trait: 0 };
  if (!q) return { hits: [], counts };
  const all: SearchHit[] = [];
  for (const e of dict.entries) {
    let score = 4;
    for (const k of e.keys) {
      if (k === q) score = 0;
      else if (k.startsWith(q)) score = Math.min(score, 1);
      else if (k.includes(q)) score = Math.min(score, 2);
    }
    // 名前では見つからなくても、効果の説明に含めば出す（名前で見つかったものの後ろ）。1文字だけでは多すぎるので2文字から
    if (score === 4 && q.length >= 2 && e.text?.includes(q)) score = 3;
    if (score === 4) continue;
    counts[e.kind]++;
    if (!kind || e.kind === kind) all.push({ kind: e.kind, name: e.name, score });
  }
  all.sort(
    (a, b) =>
      a.score - b.score ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      a.name.length - b.name.length ||
      a.name.localeCompare(b.name, 'ja'),
  );
  return { hits: all.slice(0, limit), counts };
}

/** 選んだ特技のうち、このスキルで覚えるもの */
export interface SkillMatch {
  skill: Dq4Skill;
  /** 覚える特技（pt の小さい順） */
  hits: { name: string; pt: number; power?: string }[];
}

/**
 * 選んだ特技からスキルを探す。
 * and: 選んだ特技を1つのスキルですべて覚えるもの ／ or: どれか1つでも覚えるもの
 * 並びは、覚える数の多い順 → 全部覚えるまでの pt が少ない順 → 読みの五十音順
 */
export function skillsByMoves(dict: Dq4Dictionary, names: string[], mode: 'and' | 'or'): SkillMatch[] {
  const wanted = [...new Set(names)].filter((n) => dict.moves.has(n));
  if (wanted.length === 0) return [];
  const found = new Map<string, SkillMatch>();
  for (const name of wanted) {
    for (const u of dict.moveSkills.get(name) ?? []) {
      const m = found.get(u.skill.name) ?? { skill: u.skill, hits: [] };
      // 同じスキルで2回覚えることがあっても、早いほうだけ数える（moveSkills は pt の小さい順）
      if (!m.hits.some((h) => h.name === name)) m.hits.push({ name, pt: u.pt, power: u.power });
      found.set(u.skill.name, m);
    }
  }
  const list = [...found.values()].filter((m) => mode === 'or' || m.hits.length === wanted.length);
  for (const m of list) m.hits.sort((a, b) => a.pt - b.pt);
  const need = (m: SkillMatch) => m.hits[m.hits.length - 1].pt;
  return list.sort(
    (a, b) =>
      b.hits.length - a.hits.length ||
      need(a) - need(b) ||
      (a.skill.kana ?? a.skill.name).localeCompare(b.skill.kana ?? b.skill.name, 'ja'),
  );
}

/** 素材 → もらえる探検先（出典の並び＝物語の進む順） */
export function materialPlaces(dict: Dq4Dictionary, material: string): Dq4Expedition[] {
  return (dict.data.expeditions ?? []).filter((e) => e.mats.includes(material));
}

/** 欲しい素材をいちばん多くまとめてもらえる探検先（同じ数なら早く行けるほうから） */
export function bestExpeditions(dict: Dq4Dictionary, materials: string[]): { count: number; places: Dq4Expedition[] } {
  const scored = (dict.data.expeditions ?? []).map((e) => ({ e, n: materials.filter((m) => e.mats.includes(m)).length }));
  const count = Math.max(0, ...scored.map((x) => x.n));
  return { count, places: count > 0 ? scored.filter((x) => x.n === count).map((x) => x.e) : [] };
}

/** 特性を持っているモンスターを、使えるサイズで分ける（S で使える特性は L でも使える。L だけの特性は S では使えない） */
export function traitHoldersBySize(dict: Dq4Dictionary, name: string): { both: TraitHolder[]; largeOnly: TraitHolder[] } {
  const all = dict.traitMonsters.get(name) ?? [];
  return { both: all.filter((h) => !h.l), largeOnly: all.filter((h) => h.l) };
}

export interface ResistItem {
  key: string;
  label: string;
  value: number;
}

/** 詰めて持っている耐性を、項目ごとに戻す（L サイズは S と違う項目だけ差し替える） */
export function unpackResist(res: Dq4Resist, size: 'S' | 'L'): ResistItem[] {
  return RESIST_KEYS.map((key, i) => {
    const diff = size === 'L' ? res.l?.[String(i)] : undefined;
    const code = diff ? diff[0] : res.s[i];
    return { key, label: RESIST_LABEL[code] ?? code, value: diff ? diff[1] : res.v[i] };
  });
}

/** 特性の使える条件の呼び名 */
export function traitWhen(lv: number, l: boolean): string {
  return `${lv === 0 ? 'はじめから' : `Lv.${lv}`}${l ? '（L）' : ''}`;
}
