// DQM4 じてんの実データ（src/data/dqm4/*.json）の確かめ。
// 取り込み（tools/import-gamecap-dqm4.py）をやり直したときに、名前のつながりが切れていないかを見る。
import { describe, expect, it } from 'vitest';
import monstersJson from '@/data/dqm4/monsters.json';
import movesJson from '@/data/dqm4/moves.json';
import skillsJson from '@/data/dqm4/skills.json';
import traitsJson from '@/data/dqm4/traits.json';
import { RANK_ORDER, FAMILY_ORDER, buildDictionary, search, unpackResist } from '@/lib/dqm4/dictionary';
import type { Dq4Data } from '@/lib/dqm4/types';

const data = {
  source: monstersJson.source,
  fetched: monstersJson.fetched,
  monsters: monstersJson.monsters,
  skills: skillsJson.skills,
  moves: movesJson.moves,
  traits: traitsJson.traits,
} as unknown as Dq4Data;
const dict = buildDictionary(data);

const unique = (names: string[]) => new Set(names).size === names.length;

describe('DQM4 じてんのデータ', () => {
  it('図鑑の全種（No.1〜573）がそろい、番号・名前に重なりがない', () => {
    expect(data.monsters.map((m) => m.no)).toEqual(Array.from({ length: 573 }, (_, i) => i + 1));
    expect(unique(data.monsters.map((m) => m.name))).toBe(true);
  });

  it('スキル・特技・特性の名前に重なりがない', () => {
    expect(unique(data.skills.map((s) => s.name))).toBe(true);
    expect(unique(data.moves.map((m) => m.name))).toBe(true);
    expect(unique(data.traits.map((t) => t.name))).toBe(true);
  });

  it('系統・ランク・サイズは決まった値だけ', () => {
    for (const m of data.monsters) {
      expect(FAMILY_ORDER, m.name).toContain(m.fam);
      expect(RANK_ORDER, m.name).toContain(m.rank);
      expect(['S', 'L'], m.name).toContain(m.size);
    }
  });

  it('モンスターのスキル・特性・配合の親は、すべて一覧にある', () => {
    for (const m of data.monsters) {
      expect(m.skill && dict.skills.has(m.skill), `${m.name} のスキル ${m.skill}`).toBe(true);
      for (const s of m.scout2 ?? []) expect(dict.skills.has(s), `${m.name} のスカウト時のスキル ${s}`).toBe(true);
      expect(m.traits?.length, `${m.name} の特性`).toBeGreaterThan(0);
      for (const t of m.traits ?? []) expect(dict.traits.has(t.name), `${m.name} の特性 ${t.name}`).toBe(true);
      for (const way of m.get ?? []) {
        if (way.how !== 'breed') continue;
        for (const r of way.recipes) {
          for (const p of r.parents ?? []) if ('m' in p) expect(dict.monsters.has(p.m), `${m.name} の親 ${p.m}`).toBe(true);
          for (const g of (r.grand ?? []).flat()) expect(dict.monsters.has(g), `${m.name} の祖父母 ${g}`).toBe(true);
        }
      }
    }
  });

  it('スキルの段が指す特技・特性は、すべて一覧にある', () => {
    for (const s of data.skills) {
      for (const st of s.stages ?? []) {
        if (st.type === 'effect') continue; // 「攻撃力+16」のような、一覧に無い能力アップ
        const map = st.type === 'move' ? dict.moves : dict.traits;
        expect(map.has(st.name), `${s.name} ${st.pt}pt の ${st.name}`).toBe(true);
      }
      // ポイントは小さい順に並び、最大を超えない
      const pts = (s.stages ?? []).map((st) => st.pt);
      expect(pts, s.name).toEqual([...pts].sort((a, b) => a - b));
      if (s.max && pts.length > 0) expect(Math.max(...pts), s.name).toBeLessThanOrEqual(s.max);
    }
  });

  it('特技・特性には効果の説明（このアプリの言葉）が全部ついている', () => {
    expect(data.moves.filter((m) => !m.sum).map((m) => m.name)).toEqual([]);
    expect(data.traits.filter((t) => !t.sum).map((t) => t.name)).toEqual([]);
  });

  it('耐性は全19項目そろい、効き方は決まった名前だけ', () => {
    for (const m of data.monsters) {
      expect(m.res, m.name).toBeDefined();
      for (const size of ['S', 'L'] as const) {
        const items = unpackResist(m.res!, size);
        expect(items, m.name).toHaveLength(19);
        for (const x of items) expect(['弱点', '普通', '軽減', '激減', '無効', '回復'], `${m.name} ${x.key}`).toContain(x.label);
      }
    }
  });

  it('よく引く名前が、ひらがなで見つかる', () => {
    expect(search(dict, 'めらぞーま').hits[0]).toMatchObject({ kind: 'move', name: 'メラゾーマ' });
    expect(search(dict, 'ひのごくい').hits[0]).toMatchObject({ kind: 'skill', name: '火の極意' });
    expect(search(dict, 'すらいむ').hits[0]).toMatchObject({ kind: 'monster', name: 'スライム' });
  });

  it('多くの特技は、覚えるスキルが少なくとも1つある', () => {
    const orphan = data.moves.filter((m) => !dict.moveSkills.has(m.name));
    // 敵専用の特技などで覚えるスキルが無いものはある。急に増えたら取り込みの読み落としを疑う
    expect(orphan.length, orphan.map((m) => m.name).join('・')).toBeLessThan(data.moves.length * 0.1);
  });
});
