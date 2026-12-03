// 対戦ノートの保存と読み込み。
//
// 保存先はブラウザ（localStorage）だけ。個人の記録なのでサーバーには送らない。
// 端末を替えるときや消えたときのために、JSON での書き出し・読み込みを用意している。
// 読み込むファイルは手で編集されたり別物だったりするので、形を確かめてから使う。
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import type {
  BattleDraft,
  BattleNote,
  BattleResult,
  MatchRecord,
  MonsterEntry,
  MonsterSize,
  Party,
  Slot,
} from './types';
import { FAMILY_IDS, emptyDraft, emptyNote } from './types';

export const STORAGE_KEY = 'battle-note-v1';
/** 記録フォームの書きかけ（BattleDraft） */
export const DRAFT_KEY = 'battle-draft-v1';
/** 最後に書き出した日時（ISO 文字列） */
export const EXPORT_KEY = 'battle-export-v1';
/** 記録のとき選んでいる構築の id */
export const PARTY_KEY = 'battle-party-v1';
/** 構築の編集の書きかけ（Party の形）。タブを切り替えても、編集の途中から続けられるように */
export const PARTY_DRAFT_KEY = 'battle-party-draft-v1';

const EMPTY_SNAPSHOT = '';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/**
 * 枠の並び。名前だけの古い形（string[]）も S サイズとして読む。
 * 4枠を超える分は捨てる（L は2枠）。
 */
function slotList(v: unknown): Slot[] {
  if (!Array.isArray(v)) return [];
  const slots: Slot[] = [];
  let used = 0;
  for (const x of v) {
    let slot: Slot | null = null;
    if (typeof x === 'string' && x.trim()) slot = { name: x, size: 'S' };
    else if (isObject(x) && typeof x.name === 'string' && x.name.trim()) {
      slot = { name: x.name, size: x.size === 'L' ? 'L' : 'S' };
    }
    if (!slot) continue;
    const cost = slot.size === 'L' ? 2 : 1;
    if (used + cost > 4) break;
    used += cost;
    slots.push(slot);
  }
  return slots;
}

function isDate(v: string): boolean {
  return !Number.isNaN(new Date(v).getTime());
}

function parseEntry(v: unknown): MonsterEntry | null {
  if (!isObject(v)) return null;
  const familyId = str(v.familyId);
  if (!familyId || !(FAMILY_IDS as readonly string[]).includes(familyId)) return null;
  const size: MonsterSize = v.size === 'L' ? 'L' : 'S';
  return { familyId, size };
}

function parseParty(v: unknown): Party | null {
  if (!isObject(v)) return null;
  const id = str(v.id);
  const name = str(v.name);
  const createdAt = str(v.createdAt);
  if (!id || name === null || !createdAt || !isDate(createdAt)) return null;
  return { id, name, members: slotList(v.members), createdAt };
}

function parseMatch(v: unknown): MatchRecord | null {
  if (!isObject(v)) return null;
  const id = str(v.id);
  const playedAt = str(v.playedAt);
  const result = v.result === 'win' || v.result === 'lose' ? (v.result as BattleResult) : null;
  if (!id || !playedAt || !isDate(playedAt) || !result) return null;
  return {
    id,
    playedAt,
    partyId: str(v.partyId),
    opponents: slotList(v.opponents),
    result,
    tags: strList(v.tags),
    memo: str(v.memo) ?? '',
    rank: str(v.rank),
  };
}

/**
 * JSON 文字列から対戦ノートを読む。形の合わない項目は捨てる。
 * 全体が読めないときは null（呼び出し側で「読めなかった」と伝える）。
 */
export function parseNote(json: string): BattleNote | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.version !== 1) return null;
  const monsters: Record<string, MonsterEntry> = {};
  if (isObject(raw.monsters)) {
    for (const [name, v] of Object.entries(raw.monsters)) {
      const entry = parseEntry(v);
      if (entry && name.trim()) monsters[name] = entry;
    }
  }
  const parties = Array.isArray(raw.parties)
    ? raw.parties.map(parseParty).filter((p): p is Party => p !== null)
    : [];
  const matches = Array.isArray(raw.matches)
    ? raw.matches.map(parseMatch).filter((m): m is MatchRecord => m !== null)
    : [];
  return { version: 1, monsters, parties, matches };
}

// ---- useSyncExternalStore 用（スナップショットは生の文字列＝参照が安定する） ----

export function subscribeNote(cb: () => void): () => void {
  return subscribeKey(STORAGE_KEY, cb);
}

export function getNoteSnapshot(): string {
  return getKey(STORAGE_KEY) ?? EMPTY_SNAPSHOT;
}

export function getNoteServerSnapshot(): string {
  return EMPTY_SNAPSHOT;
}

export function noteFromSnapshot(snapshot: string): BattleNote {
  if (!snapshot) return emptyNote();
  return parseNote(snapshot) ?? emptyNote();
}

export function saveNote(note: BattleNote): void {
  setKey(STORAGE_KEY, JSON.stringify(note));
}

// ---- 記録フォームの書きかけ ----

/** 書きかけを読む。壊れていたり無かったりすれば空にする。同じ名前の相手は1つにまとめる */
export function parseDraft(json: string | null): BattleDraft {
  if (!json) return emptyDraft();
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return emptyDraft();
  }
  if (!isObject(raw)) return emptyDraft();
  const opponents: Slot[] = [];
  for (const s of slotList(raw.opponents)) {
    if (!opponents.some((o) => o.name === s.name)) opponents.push(s);
  }
  return { opponents, tags: Array.from(new Set(strList(raw.tags))), memo: str(raw.memo) ?? '' };
}

/** 構築の編集の書きかけを読む。無いか壊れていれば null */
export function parsePartyDraft(json: string | null): Party | null {
  if (!json) return null;
  try {
    return parseParty(JSON.parse(json));
  } catch {
    return null;
  }
}

/** 書きかけに何も入っていないか（次の試合の入力を始めていないか） */
export function isDraftEmpty(draft: BattleDraft): boolean {
  return draft.opponents.length === 0 && draft.tags.length === 0 && !draft.memo.trim();
}

/**
 * 記録を取り消したときに戻す書きかけ。保存したあとトーストや一覧で付け外しした理由・直したメモも含める。
 * tags は負けで付けていた理由（勝ちに直していても、負けに戻すときのために覚えている分）を渡す
 */
export function draftFromMatch(match: MatchRecord, tags: string[]): BattleDraft {
  return {
    opponents: match.opponents.map((o) => ({ ...o })),
    tags: Array.from(new Set(tags)),
    memo: match.memo,
  };
}

// 書きかけは入力のたびに変わるので、localStorage が使えない環境（容量不足など）でも
// 入力を続けられるよう、読んだ値をここに持っておく
let draftCache: string | null | undefined;
const draftListeners = new Set<() => void>();

export function subscribeDraft(cb: () => void): () => void {
  draftListeners.add(cb);
  return () => {
    draftListeners.delete(cb);
  };
}

export function getDraftSnapshot(): string | null {
  if (draftCache === undefined) draftCache = getKey(DRAFT_KEY);
  return draftCache;
}

export function getDraftServerSnapshot(): string | null {
  return null;
}

export function saveDraft(draft: BattleDraft): void {
  draftCache = JSON.stringify(draft);
  try {
    setKey(DRAFT_KEY, draftCache);
  } catch (e) {
    // 書きかけが残らないだけで、記録はできる。画面は止めない
    console.warn('記録の書きかけを保存できませんでした', e);
  }
  draftListeners.forEach((cb) => cb());
}

// ---- 変更（元のオブジェクトは書き換えず、新しいノートを返す） ----

export function newId(): string {
  // crypto.randomUUID は https か localhost でしか使えない。
  // スマホから LAN の http で開いたときにも動くよう、自前で作る。
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function addMatch(note: BattleNote, match: Omit<MatchRecord, 'id'>): BattleNote {
  return { ...note, matches: [...note.matches, { ...match, id: newId() }] };
}

export function removeMatch(note: BattleNote, id: string): BattleNote {
  return { ...note, matches: note.matches.filter((m) => m.id !== id) };
}

/** 保存済みの試合の一部（勝ち負け・理由など）を直す。id が無ければそのまま返す */
export function updateMatch(
  note: BattleNote,
  id: string,
  patch: Partial<Omit<MatchRecord, 'id'>>,
): BattleNote {
  return { ...note, matches: note.matches.map((m) => (m.id === id ? { ...m, ...patch } : m)) };
}

export function upsertParty(note: BattleNote, party: Party): BattleNote {
  const exists = note.parties.some((p) => p.id === party.id);
  return {
    ...note,
    parties: exists
      ? note.parties.map((p) => (p.id === party.id ? party : p))
      : [...note.parties, party],
  };
}

/** 構築を消しても試合の記録は残す（集計では「構築未選択」に入る） */
export function removeParty(note: BattleNote, id: string): BattleNote {
  return { ...note, parties: note.parties.filter((p) => p.id !== id) };
}

export function registerMonster(note: BattleNote, name: string, entry: MonsterEntry): BattleNote {
  return { ...note, monsters: { ...note.monsters, [name]: entry } };
}

/** 登録を消す（一覧にある名前なら一覧の系統・サイズに戻る）。記録・構築の名前はそのまま残す */
export function unregisterMonster(note: BattleNote, name: string): BattleNote {
  const monsters = { ...note.monsters };
  delete monsters[name];
  return { ...note, monsters };
}

/**
 * 読み込んだノートを今のノートに足す。同じ id の試合・構築は読み込んだ側で上書きする。
 * 消してしまう操作にしないため、置き換えではなく合流にしている。
 */
export function mergeNotes(base: BattleNote, incoming: BattleNote): BattleNote {
  const byId = <T extends { id: string }>(a: T[], b: T[]): T[] => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) map.set(x.id, x);
    return Array.from(map.values());
  };
  return {
    version: 1,
    monsters: { ...base.monsters, ...incoming.monsters },
    parties: byId(base.parties, incoming.parties),
    matches: byId(base.matches, incoming.matches),
  };
}
