// 対戦ノート（DQM4 オンライン対戦の記録）のデータ型。
//
// 配合チャートと違い、タイトルのマスタデータ（配合ルール）には依存しない。
// モンスターは名前で持つ。系統は同梱の DQM4 一覧か、利用者が登録した辞書から引く。
// 一覧はまだ全種揃っていないので、一覧に無い名前も登録して使えるようにしている。

export type BattleResult = 'win' | 'lose';

/** S は1枠、L は2枠を使う（パーティは4枠） */
export type MonsterSize = 'S' | 'L';

/**
 * 利用者が登録したモンスター。
 * size は「追加したときの既定のサイズ」。DQM4 のサイズはタネで個体ごとに変えられるので、
 * 実際のサイズは構築・試合の枠（Slot）ごとに持つ。
 */
export interface MonsterEntry {
  familyId: string;
  size: MonsterSize;
}

/** パーティの1枠。同じ種族でも個体によって S と L がある */
export interface Slot {
  name: string;
  size: MonsterSize;
}

/** 自分の構築 */
export interface Party {
  id: string;
  name: string;
  /** サイズ込みで4枠に収まる数だけ入る */
  members: Slot[];
  createdAt: string; // ISO文字列
}

/** 1試合の記録 */
export interface MatchRecord {
  id: string;
  playedAt: string; // ISO文字列
  partyId: string | null;
  /** 相手のモンスター（L サイズがいれば4体未満になる） */
  opponents: Slot[];
  result: BattleResult;
  /** 負けた理由などのタグ。集計は負けた試合だけで行う */
  tags: string[];
  memo: string;
  /** 対戦時の自分のランク（例: "C-II"）。未入力なら null */
  rank: string | null;
}

export interface BattleNote {
  version: 1;
  /** 利用者が登録したモンスター（名前 → 系統・サイズ） */
  monsters: Record<string, MonsterEntry>;
  parties: Party[];
  matches: MatchRecord[];
}

export const PARTY_SLOTS = 4;

export const FAMILY_IDS = [
  'slime',
  'dragon',
  'nature',
  'beast',
  'demon',
  'zombie',
  'material',
  'unknown',
] as const;

export const FAMILY_NAMES: Record<string, string> = {
  slime: 'スライム系',
  dragon: 'ドラゴン系',
  nature: '自然系',
  beast: '魔獣系',
  demon: '悪魔系',
  zombie: 'ゾンビ系',
  material: '物質系',
  unknown: '？？？系',
};

/** マスターランクマッチのランク（G〜A の7段階 × IV〜I の4段階） */
export const MATCH_RANKS: string[] = ['G', 'F', 'E', 'D', 'C', 'B', 'A'].flatMap((r) =>
  ['IV', 'III', 'II', 'I'].map((s) => `${r}-${s}`),
);

/** 負けた理由のタグ（よくあるもの。メモで補う） */
export const LOSS_TAGS = [
  '先手を取られた',
  '状態異常で崩れた',
  '耐性で技が通らない',
  '火力が足りない',
  '回復が追いつかない',
  '判定負け',
  '操作ミス',
] as const;

export function emptyNote(): BattleNote {
  return { version: 1, monsters: {}, parties: [], matches: [] };
}

/**
 * 記録フォームの書きかけ（保存前の相手・理由・メモ）。
 * スマホではタブの切り替えや再読み込みで画面が作り直されるので、試合の記録とは別に保存しておく。
 */
export interface BattleDraft {
  opponents: Slot[];
  tags: string[];
  memo: string;
}

export function emptyDraft(): BattleDraft {
  return { opponents: [], tags: [], memo: '' };
}
