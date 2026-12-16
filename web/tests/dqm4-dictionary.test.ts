// DQM4 じてんの検索と逆引き（src/lib/dqm4/dictionary.ts）を、小さな作りもののデータで確かめる。
// 実データの中身（件数・名前のつながり）は dqm4-data.test.ts で確かめる。
import { describe, expect, it } from 'vitest';
import { buildDictionary, search, skillsByMoves, traitHoldersBySize, traitWhen } from '@/lib/dqm4/dictionary';
import type { Dq4Data, Dq4Monster } from '@/lib/dqm4/types';

const cap = { hp: 1, mp: 1, attack: 1, defense: 1, speed: 1, wisdom: 1 };
const mon = (no: number, name: string, kana: string, rank: string, extra: Partial<Dq4Monster> = {}): Dq4Monster => ({
  no,
  slug: `m${no}`,
  name,
  kana,
  rank,
  fam: 'slime',
  size: 'S',
  cap,
  ...extra,
});

const data: Dq4Data = {
  source: 'https://example.com/',
  fetched: '2026-12-10',
  moves: [
    { slug: 'mera', name: 'メラ', cat: '呪文', mp: '2', target: '敵1体', el: '火', power: '小' },
    { slug: 'merazooma', name: 'メラゾーマ', cat: '呪文', mp: '12', target: '敵1体', el: '火', power: '大' },
    { slug: 'shakunetsuzan', name: '灼熱斬', cat: '斬撃', mp: '6', kana: 'しゃくねつざん' },
  ],
  traits: [
    { slug: 'max-mp-plus16', name: '最大MP+16', cat: '能力アップ' },
    { slug: 'nemuribureikudai', name: 'ねむりブレイク大', cat: 'ブレイク' },
  ],
  skills: [
    {
      slug: 'hinogokui',
      name: '火の極意',
      kana: 'ひのごくい',
      cat: 'その他',
      max: 150,
      shou: false,
      stages: [
        { pt: 3, kind: '攻撃', type: 'move', name: 'メラ' },
        { pt: 20, kind: '効果', type: 'trait', name: '最大MP+16' },
        { pt: 40, kind: '攻撃', type: 'move', name: 'メラゾーマ' },
        { pt: 60, kind: '攻撃', type: 'move', name: '灼熱斬', power: '通常攻撃の1.2倍' },
      ],
      from: [{ from: ['火の心'], need: 1 }],
    },
    {
      slug: 'hinokokoro',
      name: '火の心',
      kana: 'ひのこころ',
      cat: '属性の心',
      max: 85,
      shou: false,
      stages: [{ pt: 10, kind: '攻撃', type: 'move', name: 'メラゾーマ' }],
    },
    {
      slug: 'yaminobakuensp',
      name: '闇の爆炎SP',
      kana: 'やみのばくえんsp',
      cat: 'その他',
      max: 200,
      shou: true,
      stages: [{ pt: 10, kind: '攻撃', type: 'move', name: 'メラゾーマ' }],
      from: [{ from: ['地の極意', '火の極意', '闇の極意'], need: 2 }],
    },
  ],
  monsters: [
    mon(1, 'スライム', 'すらいむ', 'G', { skill: '火の心', traits: [{ name: 'ねむりブレイク大', lv: 20 }] }),
    mon(2, 'メラゴースト', 'めらごーすと', 'F', {
      skill: '火の極意',
      scout2: ['火の心'],
      traits: [
        { name: 'ねむりブレイク大', lv: 0 },
        { name: 'ねむりブレイク大', lv: 60, l: true },
      ],
      get: [{ how: 'breed', recipes: [{ kind: '図鑑の組み合わせ', parents: [{ m: 'スライム' }, { fam: 'material' }] }] }],
    }),
    mon(3, '竜王', 'りゅうおう', 'S', {
      get: [
        {
          how: 'breed',
          recipes: [
            {
              kind: '4体配合',
              grand: [
                ['スライム', 'メラゴースト'],
                ['スライム', 'メラゴースト'],
              ],
            },
          ],
        },
      ],
    }),
  ],
};

const dict = buildDictionary(data);

describe('検索', () => {
  it('ひらがなでカタカナの名前が見つかる（打っている途中の変換前の文字でも）', () => {
    const r = search(dict, 'めらぞ');
    expect(r.hits.map((h) => h.name)).toEqual(['メラゾーマ']);
  });

  it('漢字の名前は読みで見つかる', () => {
    expect(search(dict, 'しゃくねつ').hits.map((h) => h.name)).toEqual(['灼熱斬']);
    expect(search(dict, 'ごくい').hits.map((h) => h.name)).toEqual(['火の極意']);
    expect(search(dict, 'ばくえんsp').hits.map((h) => h.name)).toEqual(['闇の爆炎SP']);
  });

  it('一致 → 先頭が一致 → 途中に含む の順。同じなら モンスター・スキル・特技・特性 の順', () => {
    const r = search(dict, 'メラ');
    expect(r.hits.map((h) => `${h.kind}:${h.name}`)).toEqual([
      'move:メラ', // 一致
      'monster:メラゴースト', // 先頭が一致（モンスターが先）
      'move:メラゾーマ',
    ]);
    expect(r.counts).toEqual({ monster: 1, skill: 0, move: 2, trait: 0 });
  });

  it('種類で絞り込んでも、件数は種類ごとに数える', () => {
    const r = search(dict, 'メラ', 'monster');
    expect(r.hits.map((h) => h.name)).toEqual(['メラゴースト']);
    expect(r.counts.move).toBe(2);
  });

  it('名前に無くても、効果の説明に含めば名前で見つかったものの後ろに出す（2文字から）', () => {
    const d = buildDictionary({
      ...data,
      traits: [...data.traits, { slug: 'biribiri', name: 'ビリビリボディ', cat: 'ボディ', sum: '直接攻撃を受けると、たまに相手をマヒさせる' }],
    });
    expect(search(d, 'まひ').hits.map((h) => `${h.name}:${h.score}`)).toEqual(['ビリビリボディ:3']);
    expect(search(d, 'ま').hits.every((h) => h.score < 3)).toBe(true);
  });

  it('全角半角・空白の違いは同じとみなし、空の検索は何も返さない', () => {
    expect(search(dict, ' ﾒﾗｿﾞｰﾏ ').hits.map((h) => h.name)).toEqual(['メラゾーマ']);
    expect(search(dict, '   ').hits).toEqual([]);
  });
});

describe('特技からスキルを探す', () => {
  const names = (moves: string[], mode: 'and' | 'or') => skillsByMoves(dict, moves, mode).map((m) => m.skill.name);

  it('すべて覚える（AND）は、選んだ特技を1つのスキルで全部覚えるものだけ', () => {
    expect(names(['メラゾーマ', '灼熱斬'], 'and')).toEqual(['火の極意']);
    expect(names(['メラゾーマ'], 'and')).toEqual(['火の心', '闇の爆炎SP', '火の極意']);
  });

  it('どれか覚える（OR）は1つでも覚えるもの。多く覚える順 → 少ない pt で覚える順', () => {
    const r = skillsByMoves(dict, ['灼熱斬', 'メラゾーマ', 'メラ'], 'or');
    expect(r.map((m) => `${m.skill.name}:${m.hits.length}`)).toEqual(['火の極意:3', '火の心:1', '闇の爆炎SP:1']);
    expect(r[0].hits.map((h) => `${h.name}${h.pt}`)).toEqual(['メラ3', 'メラゾーマ40', '灼熱斬60']);
  });

  it('同じ特技を2回渡しても1つと数え、知らない特技・空の選択は無視する', () => {
    expect(names(['灼熱斬', '灼熱斬', 'ない特技'], 'and')).toEqual(['火の極意']);
    expect(names([], 'and')).toEqual([]);
    expect(names(['ない特技'], 'or')).toEqual([]);
  });
});

describe('逆引き', () => {
  it('特性を持つモンスターを、S でも L でも使えるものと L だけのものに分ける', () => {
    const { both, largeOnly } = traitHoldersBySize(dict, 'ねむりブレイク大');
    expect(both.map((h) => h.monster.name)).toEqual(['メラゴースト', 'スライム']);
    expect(largeOnly.map((h) => h.monster.name)).toEqual(['メラゴースト']);
  });

  it('特技 → 覚えるスキル（早く覚える順）', () => {
    expect(dict.moveSkills.get('メラゾーマ')?.map((u) => `${u.skill.name}:${u.pt}`)).toEqual([
      '火の心:10',
      '闇の爆炎SP:10',
      '火の極意:40',
    ]);
    expect(dict.moveSkills.get('灼熱斬')?.[0].power).toBe('通常攻撃の1.2倍');
  });

  it('効果（最大MP+16 など）は特性としてスキルから引ける', () => {
    expect(dict.traitSkills.get('最大MP+16')?.map((u) => u.skill.name)).toEqual(['火の極意']);
  });

  it('特性 → 持っているモンスター（はじめから → レベル順 → L サイズ）', () => {
    expect(dict.traitMonsters.get('ねむりブレイク大')?.map((h) => `${h.monster.name}:${traitWhen(h.lv, h.l)}`)).toEqual([
      'メラゴースト:はじめから',
      'スライム:Lv.20',
      'メラゴースト:Lv.60（L）',
    ]);
  });

  it('スキル → はじめから持つモンスター・スカウトで2つ目に持つモンスター', () => {
    expect(dict.skillMonsters.get('火の心')?.map((m) => m.name)).toEqual(['スライム']);
    expect(dict.skillScouts.get('火の心')?.map((m) => m.name)).toEqual(['メラゴースト']);
  });

  it('スキル → 進化先と、いっしょに振る相手', () => {
    expect(dict.skillNext.get('火の心')).toEqual([{ to: '火の極意', partners: [], need: 1 }]);
    expect(dict.skillNext.get('火の極意')).toEqual([{ to: '闇の爆炎SP', partners: ['地の極意', '闇の極意'], need: 2 }]);
  });

  it('モンスター → 親にして作れるもの（系統の親は相手として残る）', () => {
    const makes = dict.monsterMakes.get('スライム') ?? [];
    expect(makes.map((u) => `${u.child.name}:${u.kind}`)).toEqual(['メラゴースト:図鑑の組み合わせ', '竜王:4体配合']);
    expect(makes[0].others).toEqual([{ fam: 'material' }]);
  });

  it('4体配合で同じ祖父母が2回出ても、1回だけ数える', () => {
    const makes = (dict.monsterMakes.get('メラゴースト') ?? []).filter((u) => u.child.name === '竜王');
    expect(makes).toHaveLength(1);
    expect(makes[0].others).toHaveLength(3);
  });
});
