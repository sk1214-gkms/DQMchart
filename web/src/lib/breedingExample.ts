// ホームのウィンドウに見本として出す配合（親2体 → 子）を選ぶ。
// 実データの特殊配合から、親が2体ともモンスターで決まっているものだけを使う
// （「自然系なら何でも」のような系統指定・4体配合は、1行の式で見せられないので除く）。
import type { Monster, TitleData } from './engine/types';

export interface BreedingExample {
  recipeId: string;
  parents: [Monster, Monster];
  child: Monster;
}

export function breedingExamples(data: TitleData): BreedingExample[] {
  const byId = new Map(data.monsters.map((m) => [m.id, m]));
  const out: BreedingExample[] = [];
  for (const r of data.specialRecipes) {
    if (r.parents.length !== 2) continue;
    const [p, q] = r.parents.map((x) => (x.kind === 'monster' ? byId.get(x.monsterId) : undefined));
    const child = byId.get(r.childId);
    if (!p || !q || !child) continue;
    out.push({ recipeId: r.id, parents: [p, q], child });
  }
  return out;
}

/**
 * 最初に見せる見本の番号。サーバーで描いた画面とブラウザでそろうよう、乱数ではなくタイトルの ID から決める
 * （タイトルごとに別の見本になる）。
 * 親2体の系統が違うものを優先する（丸の色と形が並んで、系統どうしを掛け合わせるゲームだと伝わるように）。
 */
export function defaultExampleIndex(titleId: string, examples: BreedingExample[]): number {
  if (examples.length === 0) return 0;
  const mixed = examples.flatMap((e, i) => (e.parents[0].familyId !== e.parents[1].familyId ? [i] : []));
  const pool = mixed.length > 0 ? mixed : examples.map((_, i) => i);
  let h = 0;
  for (const ch of titleId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}

/** 今と違う見本の番号を選ぶ（「ほかの配合を見る」用）。random は 0 以上 1 未満 */
export function nextExampleIndex(current: number, count: number, random: number): number {
  if (count <= 1) return 0;
  // current を除いた count-1 個から選び、current 以上なら1つずらす
  const n = Math.floor(random * (count - 1));
  return n >= current ? n + 1 : n;
}
