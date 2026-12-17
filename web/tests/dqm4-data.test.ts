// DQM4 じてんの実データ（src/data/dqm4/*.json）の確かめ。
// 取り込み（tools/import-gamecap-dqm4.py）をやり直したときに、名前のつながりが切れていないかを見る。
import { describe, expect, it } from 'vitest';
import expeditionsJson from '@/data/dqm4/expeditions.json';
import monstersJson from '@/data/dqm4/monsters.json';
import movesJson from '@/data/dqm4/moves.json';
import skillsJson from '@/data/dqm4/skills.json';
import traitsJson from '@/data/dqm4/traits.json';
import { RANK_ORDER, FAMILY_ORDER, bestExpeditions, buildDictionary, materialPlaces, search, skillsByMoves, unpackResist } from '@/lib/dqm4/dictionary';
import type { Dq4Data } from '@/lib/dqm4/types';

const data = {
  source: monstersJson.source,
  fetched: monstersJson.fetched,
  monsters: monstersJson.monsters,
  skills: skillsJson.skills,
  moves: movesJson.moves,
  traits: traitsJson.traits,
  expeditions: expeditionsJson.expeditions,
} as unknown as Dq4Data;
const dict = buildDictionary(data);

/** 行動回数の特性だけでは上限を説明できないモンスター（HP が特別に低いメタル系） */
const metal: string[] = [];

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

  it('能力の値（基礎値）は6つとも入っている', () => {
    for (const m of data.monsters) for (const [k, v] of Object.entries(m.cap)) expect(v, `${m.name} ${k}`).toBeGreaterThan(0);
  });

  it('L の上限は、基礎値 × サイズの倍率 × 行動回数の特性の倍率とだいたい一致する', () => {
    const size = [1.5, 1.5, 1.1, 1.1, 1.1, 1.1];
    const act: Record<string, number> = { '1～2回行動': 0.9, '1～3回行動': 0.8, '2回行動': 0.8, '2～3回行動': 0.7 };
    for (const m of data.monsters) {
      expect(m.capL, m.name).toHaveLength(6);
      // メタル系の一部は HP などに別の倍率が掛かるので、攻撃力より後ろで比べる
      const mult = Math.min(1, ...(m.traits ?? []).map((t) => act[t.name] ?? 1));
      const base = Object.values(m.cap);
      const off = [0, 1, 2, 3, 4, 5].filter((i) => Math.abs(m.capL![i] - base[i] * size[i] * mult) > 1.01);
      if (off.length > 0) metal.push(m.name);
    }
    expect(metal.length, metal.join('・')).toBeLessThanOrEqual(6);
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

  it('L サイズの耐性は、状態異常6種だけが S より50高い', () => {
    // ふだん L サイズの110体で、L の値を S の値で上書きしていたことがある（2026-12-16 に修正）
    const status = ['混乱', '眠り', 'マヒ', '休み', '毒', '即死'];
    for (const m of data.monsters) {
      const s = unpackResist(m.res!, 'S');
      unpackResist(m.res!, 'L').forEach((l, i) => {
        expect(l.value - s[i].value, `${m.name} ${l.key}`).toBe(status.includes(l.key) ? 50 : 0);
      });
    }
  });

  it('特性は、全員が S で使える3つと、L だけで使える3つを持つ', () => {
    for (const m of data.monsters) {
      expect(m.traits?.filter((t) => !t.l), `${m.name} の S の特性`).toHaveLength(3);
      expect(m.traits?.filter((t) => t.l), `${m.name} の L だけの特性`).toHaveLength(3);
    }
  });

  it('どの特性にも手に入れ方（モンスター・スキル・アクセサリー）がある', () => {
    const none = data.traits.filter((t) => !dict.traitMonsters.has(t.name) && !dict.traitSkills.has(t.name) && !t.acc);
    expect(none.map((t) => t.name)).toEqual([]);
    expect(data.traits.filter((t) => t.acc)).toHaveLength(121);
    for (const t of data.traits) {
      if (!t.acc) continue;
      expect(t.acc.gold, t.name).toBeGreaterThan(0);
      expect(t.acc.mats.length, t.name).toBeGreaterThan(0);
    }
  });

  it('強化の素材は、どれも探検隊のどこかでもらえる', () => {
    expect(data.expeditions).toHaveLength(15);
    for (const t of data.traits) {
      const mats = (t.acc?.mats ?? []).map(([name]) => name);
      for (const m of mats) expect(materialPlaces(dict, m).length, `${t.name} の ${m}`).toBeGreaterThan(0);
      // 「まとめて集めるなら」に出す探検先では、言っている数だけ本当にもらえる
      const best = bestExpeditions(dict, mats);
      for (const e of best.places) expect(mats.filter((m) => e.mats.includes(m)), t.name).toHaveLength(best.count);
    }
    expect(materialPlaces(dict, 'スライムゼリー').map((e) => e.place)).toContain('カラット荒野');
  });

  it('宝箱に入っている証の場所が入っている', () => {
    const chest = (name: string) => dict.skills.get(name)?.ways?.filter((w) => w.how === '証：宝箱').map((w) => w.at);
    expect(chest('慈愛')).toEqual(['豊作の神殿・1階']);
    expect(chest('神の使い')).toEqual(['愁嘆の魔巣・2階']);
  });

  it('特技の AND / OR 検索が、全スキルを1件ずつ調べた結果と一致する', () => {
    const learns = (skill: (typeof data.skills)[number], move: string) =>
      (skill.stages ?? []).some((st) => st.type === 'move' && st.name === move);
    const moves = data.moves.map((m) => m.name);
    for (let i = 0; i < moves.length; i++) {
      const picked = [moves[i], moves[(i * 7 + 3) % moves.length], moves[(i * 13 + 5) % moves.length]].slice(0, 2 + (i % 2));
      for (const mode of ['and', 'or'] as const) {
        const want = data.skills
          .filter((s) => (mode === 'and' ? picked.every((m) => learns(s, m)) : picked.some((m) => learns(s, m))))
          .map((s) => s.name);
        const got = skillsByMoves(dict, picked, mode).map((m) => m.skill.name);
        expect([...got].sort(), `${mode} ${picked.join('・')}`).toEqual([...want].sort());
      }
    }
  });

  it('よく引く名前が、ひらがなで見つかる', () => {
    expect(search(dict, 'めらぞーま').hits[0]).toMatchObject({ kind: 'move', name: 'メラゾーマ' });
    expect(search(dict, 'ひのごくい').hits[0]).toMatchObject({ kind: 'skill', name: '火の極意' });
    expect(search(dict, 'すらいむ').hits[0]).toMatchObject({ kind: 'monster', name: 'スライム' });
  });

  it('どの特技にも、覚えるスキルが少なくとも1つある', () => {
    expect(data.moves.filter((m) => !dict.moveSkills.has(m.name)).map((m) => m.name)).toEqual([]);
  });
});

describe('ひらがなでの検索', () => {
  it('漢字を含む名前には、漢字の残らない読みがある', () => {
    const kanji = /[一-鿿々]/;
    const all = [...dict.data.monsters, ...dict.data.skills, ...dict.data.moves, ...dict.data.traits];
    expect(all.filter((x) => kanji.test(x.name) && (!x.kana || kanji.test(x.kana))).map((x) => x.name)).toEqual([]);
  });

  it.each([
    ['しんがんたぬき', '心眼たぬき'],
    ['りゅうじんおう', '竜神王'],
    ['らぷそーん', '暗黒神ラプソーン'],
    ['しょうひ', '消費MPせつやく'],
    ['こうげきりょくあっぷ4', '攻撃力アップ4'],
    ['ひっちゅうけん', '必中拳'],
  ])('%s で %s が見つかる', (q, name) => {
    expect(search(dict, q, null).hits.map((h) => h.name)).toContain(name);
  });
});
