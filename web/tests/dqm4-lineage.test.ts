// 系統ボーナスの計算（src/lib/dqm4/lineage.ts）。
// 実測値は、出典（Game-Cap「系統ボーナスの計算」の「計算の例」）に載っている、サイレスを Lv100 にして種で上限まで上げた数値。
import { describe, expect, it } from 'vitest';
import monstersJson from '@/data/dqm4/monsters.json';
import { STAT_KEYS } from '@/lib/dqm4/build';
import { FAMILY_ORDER } from '@/lib/dqm4/dictionary';
import { FAMILY_STATS, NATURES, PLUS_MAX, lineagePlans, lineagePoints, statCaps } from '@/lib/dqm4/lineage';
import type { Dq4Monster } from '@/lib/dqm4/types';

const monsters = monstersJson.monsters as unknown as Dq4Monster[];
const byName = (name: string) => monsters.find((m) => m.name === name)!;
const fam = (name: string) => byName(name).fam;
const none = [null, null, null, null];

describe('ゲーム内の実測値と一致する（サイレス・S サイズ）', () => {
  const cases = [
    { title: 'スカウトしただけ', parents: [null, null], grands: none, plus: 0, nature: 'せっきょくてき', want: [1260, 570, 500, 530, 560, 440] },
    { title: '祖父母なし', parents: ['ガルーダ', 'きめんどうし'], grands: none, plus: 20, nature: 'がんばりや', want: [1560, 373, 604, 538, 363, 443] },
    {
      title: '祖父母に同じ系統が2体（バラバラの＋2点なし）',
      parents: ['ガルーダ', 'きめんどうし'],
      grands: ['あばれうしどり', 'トルトリーナ', 'ドルイド', 'ミステリドール'],
      plus: 20,
      nature: 'きまぐれ',
      want: [1460, 475, 612, 646, 365, 348],
    },
    {
      title: '祖父母が全部違う系統（＋2点あり）',
      parents: ['ガルーダ', 'きめんどうし'],
      grands: ['あばれうしどり', 'スマイルリザード', 'ドルイド', 'ミステリドール'],
      plus: 20,
      nature: 'じょうねつか',
      want: [1376, 681, 516, 449, 469, 450],
    },
  ];
  for (const c of cases) {
    it(c.title, () => {
      const f = (names: (string | null)[]) => names.map((n) => (n ? fam(n) : null));
      const points = lineagePoints({ parents: f(c.parents), grands: f(c.grands) });
      expect(statCaps(byName('サイレス'), { size: 'S', points, plus: c.plus, nature: c.nature })).toEqual(c.want);
    });
  }
});

describe('系統と性格の表', () => {
  it('どの系統も3つの能力を上げ、どの能力も上げる系統が4つある', () => {
    expect(Object.keys(FAMILY_STATS).sort()).toEqual([...FAMILY_ORDER].sort());
    for (const s of Object.values(FAMILY_STATS)) expect(new Set(s).size).toBe(3);
    for (const k of STAT_KEYS) expect(Object.values(FAMILY_STATS).filter((s) => s.includes(k))).toHaveLength(4);
  });

  it('性格は13種で、補正の合計は0', () => {
    expect(NATURES).toHaveLength(13);
    for (const n of NATURES) expect(n.mod.reduce((a, b) => a + b, 0), n.name).toBe(0);
  });

  it('全モンスターのランクに＋値の上限がある', () => {
    for (const m of monsters) expect(PLUS_MAX[m.rank], m.name).toBeGreaterThan(0);
  });
});

describe('系図の提案', () => {
  it('本人の系統がその能力を上げるなら10点、上げないなら7点まで届く', () => {
    for (const family of FAMILY_ORDER) {
      STAT_KEYS.forEach((stat, i) => {
        const best = lineagePlans(family, stat, null)[0];
        expect(best.points[i], `${family} ${stat}`).toBe(FAMILY_STATS[family].includes(stat) ? 10 : 7);
      });
    }
  });

  it('もう1体の親の系統ごとに1つずつ、良い順に出す。親と祖父母には本人ともう1体が入る', () => {
    const plans = lineagePlans('unknown', 'attack', 'hp');
    expect(plans.map((p) => p.partner).sort()).toEqual([...FAMILY_ORDER].sort());
    // 攻撃10点のまま、次に HP がいちばん上がるのは、攻撃も HP も上げるドラゴン系が相手のとき
    expect(plans[0].partner).toBe('dragon');
    expect(plans[0].points[2]).toBe(10);
    expect(plans[0].points[0]).toBeGreaterThan(plans[1].points[0]);
    for (const p of plans) {
      expect(p.lineage.parents).toEqual(['unknown', p.partner]);
      expect(p.lineage.grands).toEqual(['unknown', p.free[0], p.partner, p.free[1]]);
    }
  });
});

describe('ボーナスなしの上限', () => {
  it('出典に載っている S・L サイズの上限と、端数の1以内で一致する', () => {
    for (const m of monsters) {
      const base = STAT_KEYS.map((k) => m.cap[k]);
      for (const [size, want] of [['S', m.capS ?? base], ['L', m.capL!]] as const) {
        const got = statCaps(m, { size, points: [0, 0, 0, 0, 0, 0], plus: 0, nature: 'まじめ' });
        got.forEach((v, i) => expect(Math.abs(v - want[i]), `${m.name} ${size} ${STAT_KEYS[i]}`).toBeLessThanOrEqual(1));
      }
    }
  });
});
