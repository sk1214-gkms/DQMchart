// 「対戦PTを組む」の計算部分（src/lib/dqm4/build.ts）を、実データで確かめる。
import { describe, expect, it } from 'vitest';
import monstersJson from '@/data/dqm4/monsters.json';
import movesJson from '@/data/dqm4/moves.json';
import skillsJson from '@/data/dqm4/skills.json';
import traitsJson from '@/data/dqm4/traits.json';
import {
  EMPTY_FIND,
  candidates,
  fits,
  parseBuild,
  patchMember,
  putMonster,
  removeMember,
  skillSource,
  slotsOf,
  statValue,
  statsOf,
} from '@/lib/dqm4/build';
import type { SkillSource } from '@/lib/dqm4/build';
import { buildDictionary } from '@/lib/dqm4/dictionary';
import type { Dq4Data } from '@/lib/dqm4/types';

const dict = buildDictionary({
  source: monstersJson.source,
  fetched: monstersJson.fetched,
  monsters: monstersJson.monsters,
  skills: skillsJson.skills,
  moves: movesJson.moves,
  traits: traitsJson.traits,
} as unknown as Dq4Data);

describe('特性でモンスターを探して比べる', () => {
  it('S では S で使える特性だけ、L では両方を見る', () => {
    const s = candidates(dict, ['ねむりブレイク大'], 'S', 'total', 'base');
    const l = candidates(dict, ['ねむりブレイク大'], 'L', 'total', 'base');
    expect(s.length).toBeGreaterThan(0);
    expect(l.length).toBeGreaterThan(s.length);
    expect(s.every((m) => m.traits!.some((t) => t.name === 'ねむりブレイク大' && !t.l))).toBe(true);
    expect(s.every((m) => l.includes(m))).toBe(true);
  });

  it('特性を2つ選ぶと、両方を使えるものだけになる', () => {
    const both = candidates(dict, ['ねむりブレイク大', 'おいうち'], 'L', 'total', 'base');
    expect(both.map((m) => m.name)).toContain('トルトリーナ');
    for (const m of both) {
      const names = m.traits!.map((t) => t.name);
      expect(names).toEqual(expect.arrayContaining(['ねむりブレイク大', 'おいうち']));
    }
  });

  it('選んだ能力の高い順に並ぶ（基礎値でも、サイズの上限でも）', () => {
    for (const basis of ['base', 'cap'] as const) {
      const v = candidates(dict, ['ねむりブレイク大'], 'L', 'attack', basis).map((m) => statValue(statsOf(m, 'L', basis), 'attack'));
      expect(v).toEqual([...v].sort((a, b) => b - a));
    }
  });
});

describe('スキルの手に入れ方', () => {
  const walk = (s: SkillSource): SkillSource[] => [s, ...s.recipes.flatMap((r) => r.from.flatMap(walk))];

  it('進化で作るスキルは、材料のスキルまでさかのぼる', () => {
    const s = skillSource(dict, '闇の爆炎SP');
    const names = walk(s).map((x) => x.skill);
    expect(s.recipes[0].need).toBe(2);
    expect(names).toEqual(expect.arrayContaining(['火の極意', '火の心']));
  });

  it('どのスキルから始めても、さかのぼりが終わる', () => {
    for (const s of dict.data.skills) expect(walk(skillSource(dict, s.name)).length, s.name).toBeLessThan(500);
  });
});

describe('PT の編集', () => {
  const empty = parseBuild(null, dict);

  it('空いている枠に足し、入れ替えではスキルと育て方を残す', () => {
    let s = putMonster(empty, 'スライム', 'S');
    s = patchMember(s, { skills: ['火の心'], raise: { main: 'speed', sub: null, nature: 'まじめ' } });
    s = putMonster(s, 'ドラゴン', 'S');
    expect(s.members).toEqual([{ monster: 'ドラゴン', size: 'S', skills: ['火の心'], raise: { main: 'speed', sub: null, nature: 'まじめ' } }]);
  });

  it('L は2枠使い、4枠を超えるものと、もういるモンスターは入らない', () => {
    let s = putMonster(empty, 'ダークドレアム', 'L');
    s = putMonster({ ...s, active: 1 }, 'スライム', 'S');
    expect(slotsOf(s.members)).toBe(3);
    const at = { ...s, active: 2 };
    expect(putMonster(at, 'ギャオース', 'L')).toBe(at);
    expect(putMonster(at, 'スライム', 'S')).toBe(at);
    expect(fits(s.members, 2, 'S')).toBe(true);
    expect(fits(s.members, 1, 'L')).toBe(true);
    expect(putMonster(at, 'ギャオース', 'S').members).toHaveLength(3);
  });

  it('外すと、編集中の枠は残ったものを指す', () => {
    let s = putMonster(empty, 'スライム', 'S');
    s = putMonster({ ...s, active: 1 }, 'ドラゴン', 'S');
    expect(removeMember(s, 1)).toMatchObject({ active: 0, members: [{ monster: 'スライム' }] });
    expect(removeMember(removeMember(s, 1), 0)).toMatchObject({ active: 0, members: [] });
  });
});

describe('保存した内容の読み込み', () => {
  it('壊れた JSON・知らない名前・枠あふれ・重なりを読み飛ばす', () => {
    expect(parseBuild('{こわれた', dict)).toEqual({ members: [], active: 0, find: EMPTY_FIND });
    const s = parseBuild(
      JSON.stringify({
        members: [
          { monster: 'スライム', size: 'S', skills: ['火の心', 'ないスキル'] },
          { monster: 'スライム', size: 'S' },
          { monster: 'いないモンスター', size: 'S' },
          { monster: 'ダークドレアム', size: 'L', raise: { main: 'attack', sub: 'attack', nature: 'ゆうかん' } },
          { monster: 'ギャオース', size: 'L' },
        ],
        active: 99,
        find: { traits: ['ねむりブレイク大', 'ない特性'], size: 'L', sort: 'speed', moves: ['メラゾーマ'], mode: 'or' },
      }),
      dict,
    );
    expect(s.members.map((m) => `${m.monster}:${m.size}`)).toEqual(['スライム:S', 'ダークドレアム:L']);
    expect(s.members[0].skills).toEqual(['火の心']);
    expect(s.members[1].raise).toEqual({ main: 'attack', sub: null, nature: 'ゆうかん' });
    expect(s.active).toBe(2);
    expect(s.find).toMatchObject({ traits: ['ねむりブレイク大'], size: 'L', sort: 'speed', basis: 'base', moves: ['メラゾーマ'], mode: 'or' });
  });

  it('前の形（途中の1体が別になっている）で残したものを、PT に入れて引き継ぐ', () => {
    const s = parseBuild(
      JSON.stringify({
        members: [{ monster: 'スライム', size: 'S', skills: [] }],
        draft: { traits: ['ねむりブレイク大'], size: 'L', monster: 'ダークドレアム', moves: ['メラゾーマ'], mode: 'and', skills: ['火の極意'] },
      }),
      dict,
    );
    expect(s.members.map((m) => m.monster)).toEqual(['スライム', 'ダークドレアム']);
    expect(s.members[1].skills).toEqual(['火の極意']);
    expect(s.active).toBe(1);
    expect(s.find.traits).toEqual(['ねむりブレイク大']);
  });
});
