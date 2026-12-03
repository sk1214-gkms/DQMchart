// 対戦ノート（DQM4 オンライン対戦の記録）のデータ型。
//
// 配合チャートと違い、タイトルのマスタデータには依存しない。
// モンスターは名前で持ち、系統とサイズは利用者が自分で登録した辞書から引く。
// 発売直後でモンスター一覧が固まっていなくても使えるようにするため。

export type BattleResult = 'win' | 'lose';

/** S は1枠、L は2枠を使う（パーティは4枠） */
export type MonsterSize = 'S' | 'L';

export interface MonsterEntry {
  familyId: string;
  size: MonsterSize;
}

/** 自分の構築 */
export interface Party {
  id: string;
  name: string;
  /** モンスター名。サイズ込みで4枠に収まる数だけ入る */
  members: string[];
  createdAt: string; // ISO文字列
}

/** 1試合の記録 */
export interface MatchRecord {
  id: string;
  playedAt: string; // ISO文字列
  partyId: string | null;
  /** 相手のモンスター名（L サイズがいれば4体未満になる） */
  opponents: string[];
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
