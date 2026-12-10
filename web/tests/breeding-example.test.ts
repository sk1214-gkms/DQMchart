// ホームの「特殊配合の例」が全タイトルで出せるか、選び方が壊れていないかを確かめる。
import { describe, expect, it } from 'vitest';
import { breedingExamples, defaultExampleIndex, nextExampleIndex } from '@/lib/breedingExample';
import { listTitles } from '@/lib/titles';

describe('ホームの配合の例', () => {
  for (const data of listTitles()) {
    it(`${data.name}: 親2体がモンスターで決まった特殊配合が見本になる`, () => {
      const list = breedingExamples(data);
      expect(list.length).toBeGreaterThan(0);
      const recipeIds = new Set(data.specialRecipes.map((r) => r.id));
      for (const e of list) {
        expect(recipeIds.has(e.recipeId)).toBe(true);
        expect(e.parents).toHaveLength(2);
      }
      const i = defaultExampleIndex(data.id, list);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(list.length);
      // 最初の見本は親2体の系統が違うもの
      expect(list[i].parents[0].familyId).not.toBe(list[i].parents[1].familyId);
    });
  }

  it('最初の見本は同じタイトルなら毎回同じ', () => {
    const list = breedingExamples(listTitles()[0]);
    expect(defaultExampleIndex('dqm3', list)).toBe(defaultExampleIndex('dqm3', list));
  });

  it('「ほかの配合」は今と違う番号を範囲内で選ぶ', () => {
    for (const r of [0, 0.2, 0.5, 0.999]) {
      for (const cur of [0, 3, 9]) {
        const n = nextExampleIndex(cur, 10, r);
        expect(n).not.toBe(cur);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(10);
      }
    }
    expect(nextExampleIndex(0, 1, 0.7)).toBe(0);
  });
});
