// 対戦ノートの保存と読み込み。
//
// 保存先はブラウザ（localStorage）だけ。個人の記録なのでサーバーには送らない。
// 端末を替えるときや消えたときのために、JSON での書き出し・読み込みを用意している。
// 読み込むファイルは手で編集されたり別物だったりするので、形を確かめてから使う。
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import type {
  BattleNote,
  BattleResult,
  MatchRecord,
  MonsterEntry,
  MonsterSize,
  Party,
} from './types';
import { FAMILY_IDS, emptyNote } from './types';

export const STORAGE_KEY = 'battle-note-v1';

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
  return { id, name, members: strList(v.members).slice(0, 4), createdAt };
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
    opponents: strList(v.opponents).slice(0, 4),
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
