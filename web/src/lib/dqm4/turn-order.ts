// 行動順: 毎ラウンド「素早さ × 乱数の倍率」の大きい順に動く、という前提での計算。
//
// DQM4 の倍率の幅は確かめられていない（2026-12-16 時点で、実測した資料が見つからなかった）。
// 幅は画面で変えられるようにし、実戦で見た行動順から、ありえない幅を絞り込めるようにする。
//
// 先に動く確率は「最大の倍率 ÷ 最小の倍率」だけで決まる。実測の先行率（tests/dqm4-turn-order.test.ts の表）は
// この比が 1.25 のときによく合い、0.75〜1.25倍（比 1.67）では先行率が10ポイント以上低く出る。だから比 1.25 の幅を初期値にする。

export interface SpeedRange {
  min: number;
  max: number;
}

/** 言われている倍率の説。先頭を画面の初期値にする（どれも未確認） */
export const RANGE_PRESETS: { id: string; label: string; note: string; range: SpeedRange }[] = [
  { id: 'measured', label: '1〜1.25倍', note: '実測の先行率に合う説', range: { min: 1, max: 1.25 } },
  { id: 'narrow', label: '0.75〜1.25倍', note: '前の初期値', range: { min: 0.75, max: 1.25 } },
  { id: 'wide', label: '0.75〜1.5倍', note: '広めの説', range: { min: 0.75, max: 1.5 } },
];

/** ピオラをかけたときの倍率（Game-Cap の素早さランキングの「ピオラ込み」。重ねがけはできない） */
export const PIORA_RATE = 1.8;

/** いちばん遅いときの a が、いちばん速いときの b より速いか（＝必ず先に動ける） */
export function alwaysFirst(a: number, b: number, r: SpeedRange): boolean {
  return a * r.min > b * r.max;
}

/** b より必ず先に動くのに要る素早さ。rate は自分にかかっている倍率（ピオラなど。かける前の値で返す） */
export function speedToAlways(b: number, r: SpeedRange, rate = 1): number {
  return Math.floor((b * r.max) / (r.min * rate) + 1e-9) + 1;
}

/** b の素早さがこれ以下なら、a が必ず先に動ける。rate は b にかかっている倍率（かける前の値で返す） */
export function slowestLimit(a: number, r: SpeedRange, rate = 1): number {
  return Math.max(0, Math.ceil((a * r.min) / (r.max * rate) - 1e-9) - 1);
}

/** a が b より先に動く確率。倍率が幅の中で均等に、1体ずつ別々に決まるとしたとき */
export function firstChance(a: number, b: number, { min, max }: SpeedRange): number {
  if (a <= 0 || b <= 0) return a > b ? 1 : a < b ? 0 : 0.5;
  const width = max - min;
  if (width <= 0) return a > b ? 1 : a < b ? 0 : 0.5;
  // a の倍率が x のとき、b の倍率が a·x/b より小さければ a が先。x について積み上げる
  const k = a / b;
  const from = Math.min(max, Math.max(min, min / k)); // これより小さい x では必ず後
  const to = Math.min(max, Math.max(min, max / k)); // これより大きい x では必ず先
  const middle = (k * (to * to - from * from)) / 2 - min * (to - from);
  return Math.min(1, Math.max(0, (middle / width + (max - to)) / width));
}

/** 実戦で見た行動順: first が second より先に動いた（数字はそのときの素早さ） */
export interface Observation {
  first: number;
  second: number;
}

/**
 * 見た行動順から言える、「最大の倍率 ÷ 最小の倍率」の下限。
 * 遅いほうが先に動いたなら、その素早さの比より幅が広いはず。逆転を見ていなければ1（何も言えない）
 */
export function observedRatio(list: Observation[]): number {
  return list.reduce((m, o) => (o.first > 0 && o.second > o.first ? Math.max(m, o.second / o.first) : m), 1);
}

/** 見た行動順と矛盾しない幅か */
export function fitsObservations(r: SpeedRange, list: Observation[]): boolean {
  const ratio = observedRatio(list);
  return ratio === 1 || r.max / r.min > ratio;
}
