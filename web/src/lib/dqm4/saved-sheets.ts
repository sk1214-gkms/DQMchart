// 保存した構築シート: 共有リンクの中身（#s= のうしろ）を、題名と顔ぶれと一緒にブラウザへ残す。
// 一覧はこの端末のこのブラウザだけにある。別の端末や、別のアドレス（試し用と本番）には移らない。
export const SAVED_SHEETS_KEY = 'dqm4-sheets-v1';
export const SAVED_SHEETS_MAX = 50;

export type SavedSheet = {
  /** 共有リンクの #s= のうしろ。同じ中身なら同じ文字列になる */
  code: string;
  title: string;
  monsters: string[];
  /** ISO 形式の日時 */
  savedAt: string;
};

const isSaved = (x: unknown): x is SavedSheet => {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Record<string, unknown>;
  return (
    typeof s.code === 'string' &&
    s.code.length > 0 &&
    typeof s.title === 'string' &&
    Array.isArray(s.monsters) &&
    s.monsters.every((m) => typeof m === 'string') &&
    typeof s.savedAt === 'string'
  );
};

/** 壊れた値は読み飛ばす。全部読めなければ空 */
export function parseSaved(raw: string | null): SavedSheet[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isSaved) : [];
  } catch {
    return [];
  }
}

/** 先頭に足す。同じ中身がもうあれば、先頭へ移して題名と日時を新しくする。いっぱいなら null */
export function addSaved(list: SavedSheet[], entry: SavedSheet): SavedSheet[] | null {
  const rest = list.filter((s) => s.code !== entry.code);
  if (rest.length >= SAVED_SHEETS_MAX) return null;
  return [entry, ...rest];
}

export function removeSaved(list: SavedSheet[], code: string): SavedSheet[] {
  return list.filter((s) => s.code !== code);
}

/** 消したものを、消す前の位置に戻す。そのあいだに同じものを保存し直していれば、そのまま */
export function restoreSaved(list: SavedSheet[], entry: SavedSheet, index: number): SavedSheet[] {
  if (list.some((s) => s.code === entry.code)) return list;
  const next = [...list];
  next.splice(Math.min(Math.max(index, 0), next.length), 0, entry);
  return next;
}
