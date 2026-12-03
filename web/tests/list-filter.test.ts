// 図鑑の絞り込みと、系統・ランクのチップに出す件数を確かめる。
// チップの数は「押したら何体出るか」と一致していないといけない（「めたる」で S 31 と出て、押すと0件になった）。
import { describe, expect, it } from 'vitest';
import { facetCounts, filterMonsters } from '@/app/list/filter';
import type { ListConditions } from '@/app/list/filter';
import { normalizeForSearch } from '@/lib/battle/monsters';
import { listTitles } from '@/lib/titles';
import type { Monster } from '@/lib/engine/types';

const none: ListConditions = { text: '', families: new Set(), ranks: new Set(), reachable: null };

function namesOf(monsters: Monster[]): Map<string, string> {
  return new Map(monsters.map((m) => [m.id, normalizeForSearch(m.name)]));
}

describe('図鑑の件数', () => {
  const dqm3 = listTitles().find((t) => t.id === 'dqm3');
  if (!dqm3) throw new Error('dqm3 のデータがない');
  const names = namesOf(dqm3.monsters);

  it('条件が無ければ、系統・ランクの数の合計は全体の数になる', () => {
    const c = facetCounts(dqm3.monsters, names, none);
    const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    expect(sum(c.fam)).toBe(dqm3.monsters.length);
    expect(sum(c.rank)).toBe(dqm3.monsters.length);
  });

  it('名前で絞ると、ランクの数も名前に合うものだけを数える（「めたる」で S を押して0件にならない）', () => {
    const cond = { ...none, text: normalizeForSearch('めたる') };
    const hits = filterMonsters(dqm3.monsters, names, cond);
    expect(hits.length).toBeGreaterThan(0);
    const c = facetCounts(dqm3.monsters, names, cond);
    for (const r of dqm3.ranks) {
      const n = c.rank.get(r.id) ?? 0;
      const pressed = filterMonsters(dqm3.monsters, names, { ...cond, ranks: new Set([r.id]) });
      expect(pressed.length, `${r.id}ランク`).toBe(n);
    }
    for (const f of dqm3.families) {
      const n = c.fam.get(f.id) ?? 0;
      const pressed = filterMonsters(dqm3.monsters, names, { ...cond, families: new Set([f.id]) });
      expect(pressed.length, f.name).toBe(n);
    }
  });

  it('系統の数はランクの条件で、ランクの数は系統の条件で絞る（同じ軸の選択は数に入れない）', () => {
    const fam = dqm3.families[0].id;
    const rank = dqm3.ranks[0].id;
    const cond = { ...none, families: new Set([fam]), ranks: new Set([rank]) };
    const c = facetCounts(dqm3.monsters, names, cond);
    // ランクの数は「その系統で、そのランク」
    for (const r of dqm3.ranks) {
      const expected = dqm3.monsters.filter((m) => m.familyId === fam && m.rank === r.id).length;
      expect(c.rank.get(r.id) ?? 0, `${r.id}ランク`).toBe(expected);
    }
    // 系統の数は「そのランクで、その系統」。選んでいない系統も数える（押すと足される）
    for (const f of dqm3.families) {
      const expected = dqm3.monsters.filter((m) => m.familyId === f.id && m.rank === rank).length;
      expect(c.fam.get(f.id) ?? 0, f.name).toBe(expected);
    }
  });

  it('入手できないものを隠すときは、その分も数から除く', () => {
    const reachable = new Set(dqm3.monsters.slice(0, 50).map((m) => m.id));
    const c = facetCounts(dqm3.monsters, names, { ...none, reachable });
    const sum = [...c.rank.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBe(50);
    expect(filterMonsters(dqm3.monsters, names, { ...none, reachable })).toHaveLength(50);
  });
});
