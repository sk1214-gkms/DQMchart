// DQM4 じてんのデータの形（src/data/dqm4/*.json。tools/import-gamecap-dqm4.py が出力する）。
// どれも名前でつながる（スキルの段 → 特技・特性の名前、モンスター → スキル・特性の名前）。
// slug は出典（Game-Cap）のページの名前。画面から元のページへ飛ぶのに使う。

export type Dq4Kind = 'monster' | 'skill' | 'move' | 'trait';

export interface Dq4Move {
  slug: string;
  name: string;
  /** 呪文・斬撃・息・踊り・拳術・打撃・足技・その他 など */
  cat: string;
  /** 消費MP。数字のほか「-」「4分の1」「半分」など */
  mp: string;
  /** 敵1体・敵全体・仲間1体・仲間全体・自分 など */
  target?: string;
  /** 属性（火・水・風・地・爆発・氷結・電撃・光・闇・即死 など） */
  el?: string;
  /** 威力の段階（小・中・大・特大・極大） */
  power?: string;
  /** 漢字を含む名前の読み（ひらがな） */
  kana?: string;
  /** 効果の説明（このアプリの言葉で短く） */
  sum?: string;
}

export interface Dq4Trait {
  slug: string;
  name: string;
  /** 行動・自動・ときどき・ガード・能力アップ など */
  cat: string;
  kana?: string;
  sum?: string;
  /** アクセサリー強化でつけられるときの、必要なゴールドと素材（名前・個数） */
  acc?: { gold: number; mats: [string, number][] };
}

/** スキルの1段（累計 pt で覚える特技・効果） */
export interface Dq4Stage {
  pt: number;
  /** 攻撃・補助・効果 など */
  kind: string;
  /** effect は「攻撃力+16」のような、特性の一覧に無い能力アップ（名前だけ） */
  type: 'move' | 'trait' | 'effect';
  name: string;
  /** 威力・成功率の数値（例「ダメージ90〜220（かしこさ100〜699）」「通常攻撃の1.2倍」） */
  power?: string;
}

/** 進化のしかた（from のうち need 個を最大まで振る） */
export interface Dq4Evolution {
  from: string[];
  need: number | null;
}

export interface Dq4SkillWay {
  /** 証：宝箱・証：通信ショップ・証：他国マスター・証：強敵・タマゴ・スカウトパーク など */
  how: string;
  /** 曜日・相手の名前 など */
  at?: string;
  /** 値段・場所 など */
  note?: string;
}

export interface Dq4Skill {
  slug: string;
  name: string;
  /** その他・耐性ガード・属性の心・能力アップ */
  cat: string;
  max: number | null;
  /** 証（アイテム）で覚えられるスキル */
  shou: boolean;
  stages?: Dq4Stage[];
  from?: Dq4Evolution[];
  /** 証の入手元・タマゴなど（モンスターが持つもの・進化のほかの手に入れ方） */
  ways?: Dq4SkillWay[];
  kana?: string;
}

export interface Dq4Place {
  region: string;
  place: string;
  time: string[];
  /** お供 など */
  tags?: string[];
}

/** 配合の親1つ（モンスター・系統・そのほかの書き方） */
export type Dq4Parent = { m: string } | { fam: string } | { text: string };

export interface Dq4Recipe {
  /** 図鑑の組み合わせ・系統配合・ランク配合（Fランク）・特殊配合・4体配合 */
  kind: string;
  /** 親2体（4体配合のときは無い） */
  parents?: Dq4Parent[];
  /** 4体配合の祖父母。親1 = 1組目の子、親2 = 2組目の子（親の種族は自由） */
  grand?: [string, string][];
}

export type Dq4Get =
  | { how: 'field'; places: Dq4Place[] }
  | { how: 'breed'; recipes: Dq4Recipe[] }
  | { how: 'other'; title: string };

export interface Dq4MonsterTrait {
  name: string;
  /** 使えるようになるレベル。0 は「はじめから」 */
  lv: number;
  /** L サイズのときだけ使える */
  l?: boolean;
}

export interface Dq4Monster {
  no: number;
  slug: string;
  name: string;
  /** 読み（ひらがな） */
  kana: string;
  rank: string;
  /** 系統 ID（slime・dragon など） */
  fam: string;
  /** 配合で生まれるときのサイズ */
  size: string;
  /** 基礎値（種族ごとの能力の上限のもと。性格・＋値・系統ボーナス・行動回数の特性の補正を入れる前） */
  cap: { hp: number; mp: number; attack: number; defense: number; speed: number; wisdom: number };
  /** S サイズの能力の上限（HP・MP・攻撃・守備・素早さ・賢さ）。基礎値と同じなら無い */
  capS?: number[];
  /** L サイズの能力の上限（並びは capS と同じ） */
  capL?: number[];
  /** 行動回数の特性などで下がる倍率（能力ごと。並びは capS と同じ）。下がらなければ無い */
  rateS?: number[];
  rateL?: number[];
  get?: Dq4Get[];
  /** はじめから持つスキル */
  skill?: string;
  /** スカウトしたときに2つ目に持っていることがあるスキル（どれか1つ） */
  scout2?: string[];
  traits?: Dq4MonsterTrait[];
  res?: Dq4Resist;
}

/** 耐性の項目（出典の表の並び）。Dq4Resist の s・v はこの順 */
export const RESIST_KEYS = [
  '火', '水', '風', '地', '爆発', '氷結', '電撃', '光', '闇',
  '弱体化', '幻惑', '封じ', 'MP吸収',
  '混乱', '眠り', 'マヒ', '休み', '毒', '即死',
] as const;

/** 効き方の1文字 → 名前 */
export const RESIST_LABEL: Record<string, string> = {
  弱: '弱点',
  普: '普通',
  軽: '軽減',
  激: '激減',
  無: '無効',
  回: '回復',
};

/**
 * 耐性（データを小さくするため詰めて持つ）。
 * s: S サイズの効き方を RESIST_KEYS の順に1文字ずつ（弱・普・軽・激・無・回）
 * v: S サイズの値（-25 弱点・0 普通・25 軽減・50 激減・100 以上 無効 など）
 * l: L サイズで S と違う項目だけ（項目の番号 → [効き方の1文字, 値]）
 * 効き方の名前は値だけでは決まらない（125 が「無効」のことも「回復」のこともある）ので、出典の表示どおり持つ
 */
export interface Dq4Resist {
  s: string;
  v: number[];
  l?: Record<string, [string, number]>;
}

/** モンスター探検隊の探検先と、そこでもらえる素材 */
export interface Dq4Expedition {
  place: string;
  region: string;
  mats: string[];
}

export interface Dq4Data {
  source: string;
  fetched: string;
  monsters: Dq4Monster[];
  skills: Dq4Skill[];
  moves: Dq4Move[];
  traits: Dq4Trait[];
  expeditions?: Dq4Expedition[];
}
