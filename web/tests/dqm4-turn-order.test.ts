// 行動順の計算（src/lib/dqm4/turn-order.ts）。倍率の幅そのものは未確認なので、幅を渡したときの計算が正しいかだけを見る。
import { describe, expect, it } from 'vitest';
import {
  RANGE_PRESETS,
  alwaysFirst,
  firstChance,
  fitsObservations,
  observedRatio,
  slowestLimit,
  speedToAlways,
} from '@/lib/dqm4/turn-order';

const wide = { min: 0.75, max: 1.5 };
const narrow = { min: 0.75, max: 1.25 };
const measured = { min: 1, max: 1.25 };

/** 倍率を細かく総当たりして数えた確率（式とは別の数え方） */
function byCounting(a: number, b: number, { min, max }: { min: number; max: number }): number {
  const n = 800;
  const at = (i: number) => min + ((i + 0.5) / n) * (max - min);
  let first = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (a * at(i) > b * at(j)) first++;
  return first / (n * n);
}

describe('必ず先に動けるか', () => {
  it('0.75〜1.5倍なら、相手の2倍を超える素早さが要る（ちょうど2倍では同じ速さになりうる）', () => {
    expect(alwaysFirst(801, 400, wide)).toBe(true);
    expect(alwaysFirst(800, 400, wide)).toBe(false);
    expect(speedToAlways(400, wide)).toBe(801);
    expect(slowestLimit(801, wide)).toBe(400);
  });

  it('1〜1.25倍（画面の初期値）なら、相手の1.25倍を超える素早さが要る', () => {
    expect(RANGE_PRESETS[0].range).toEqual(measured);
    expect(speedToAlways(400, measured)).toBe(501);
    expect(alwaysFirst(500, 400, measured)).toBe(false);
    expect(alwaysFirst(501, 400, measured)).toBe(true);
  });

  it('0.75〜1.25倍なら、相手の約1.67倍を超える素早さが要る', () => {
    expect(speedToAlways(300, narrow)).toBe(501);
    expect(alwaysFirst(500, 300, narrow)).toBe(false);
    expect(alwaysFirst(501, 300, narrow)).toBe(true);
  });

  it('要る素早さ・許される上限は、どの値でも判定とぴったり合う', () => {
    for (const r of [wide, narrow, { min: 0.9, max: 1.1 }]) {
      for (let v = 1; v <= 1300; v += 7) {
        const need = speedToAlways(v, r);
        expect(alwaysFirst(need, v, r), `${v} に ${need}`).toBe(true);
        expect(alwaysFirst(need - 1, v, r), `${v} に ${need - 1}`).toBe(false);
        const limit = slowestLimit(v, r);
        expect(alwaysFirst(v, limit, r), `${v} に対する ${limit}`).toBe(true);
        expect(alwaysFirst(v, limit + 1, r), `${v} に対する ${limit + 1}`).toBe(false);
      }
    }
  });
});

describe('ピオラ（1.8倍）がかかっているとき', () => {
  it('かける前の素早さで、要る値・許される上限がぴったり出る', () => {
    for (let v = 5; v <= 1300; v += 11) {
      const need = speedToAlways(v, wide, 1.8);
      expect(alwaysFirst(need * 1.8, v, wide), `${v} に ${need}`).toBe(true);
      expect(alwaysFirst((need - 1) * 1.8, v, wide), `${v} に ${need - 1}`).toBe(false);
      const limit = slowestLimit(v, wide, 1.8);
      expect(alwaysFirst(v, limit * 1.8, wide), `${v} に対する ${limit}`).toBe(true);
      expect(alwaysFirst(v, (limit + 1) * 1.8, wide), `${v} に対する ${limit + 1}`).toBe(false);
    }
  });
});

describe('先に動く確率', () => {
  it('総当たりで数えた値と合う', () => {
    for (const r of [wide, narrow]) {
      for (const [a, b] of [[500, 500], [600, 500], [500, 600], [900, 500], [300, 560], [1000, 990]]) {
        expect(firstChance(a, b, r), `${a} 対 ${b}`).toBeCloseTo(byCounting(a, b, r), 2);
      }
    }
  });

  it('同じ素早さなら半々、必ず先なら1、立場を入れ替えると合わせて1', () => {
    expect(firstChance(500, 500, wide)).toBeCloseTo(0.5, 6);
    expect(firstChance(801, 400, wide)).toBe(1);
    expect(firstChance(400, 801, wide)).toBe(0);
    for (const [a, b] of [[600, 500], [700, 420], [333, 512]]) {
      expect(firstChance(a, b, wide) + firstChance(b, a, wide)).toBeCloseTo(1, 6);
    }
  });
});

describe('実戦の行動順から幅を絞る', () => {
  it('遅いほうが先に動いた記録だけが、幅の下限になる', () => {
    expect(observedRatio([{ first: 600, second: 400 }])).toBe(1);
    expect(observedRatio([{ first: 400, second: 600 }, { first: 400, second: 720 }])).toBeCloseTo(1.8, 6);
  });

  it('1.8倍の差で逆転を見たら、0.75〜1.25倍（比1.67）はありえず、0.75〜1.5倍（比2）は残る', () => {
    const seen = [{ first: 400, second: 720 }];
    expect(fitsObservations(narrow, seen)).toBe(false);
    expect(fitsObservations(wide, seen)).toBe(true);
    expect(fitsObservations(narrow, [])).toBe(true);
  });
});

describe('実測の先行率', () => {
  // 素早さ1280・1200・1197・1117 のモンスターどうしで、左が先に動いた割合（実戦で数えたもの）
  const table: [number, number, number][] = [
    [1280, 1200, 0.75],
    [1280, 1197, 0.76],
    [1280, 1117, 0.92],
    [1200, 1197, 0.51],
    [1200, 1117, 0.77],
    [1197, 1117, 0.76],
  ];

  it('初期値の幅（比1.25）は、どの組でも実測と2ポイント以内で合う', () => {
    for (const [a, b, seen] of table) expect(Math.abs(firstChance(a, b, RANGE_PRESETS[0].range) - seen), `${a} と ${b}`).toBeLessThan(0.02);
  });

  it('0.75〜1.25倍では、先行率が実測より10ポイント以上低く出る組がある', () => {
    expect(table.some(([a, b, seen]) => seen - firstChance(a, b, narrow) > 0.1)).toBe(true);
  });

  it('先行率は幅の比だけで決まる（1〜1.25倍と0.8〜1倍は同じ）', () => {
    for (const [a, b] of table) expect(firstChance(a, b, measured)).toBeCloseTo(firstChance(a, b, { min: 0.8, max: 1 }), 10);
  });
});
