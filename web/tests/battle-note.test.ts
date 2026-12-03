// 対戦ノートの集計・保存・名前検索を確かめる。
// 期待値は下の小さな記録から手で数えたもの（集計関数の出力を写したものではない）。
import { describe, expect, it } from 'vitest';
import {
  canAddMember,
  filterBySeason,
  listSeasons,
  lossTagStats,
  opponentStats,
  pairStats,
  partyStats,
  recentOpponents,
  seasonOf,
  slotsUsed,
  summarize,
  weakAgainst,
} from '@/lib/battle/stats';
import { addMatch, mergeNotes, parseNote, removeParty } from '@/lib/battle/store';
import { lookupMonster, normalizeForSearch, searchMonsters } from '@/lib/battle/monsters';
import type { BattleNote, MatchRecord } from '@/lib/battle/types';
import { MATCH_RANKS, emptyNote } from '@/lib/battle/types';

// 端末の時刻帯に左右されないよう、月の境目から十分離れた日時を使う
function match(
  id: string,
  playedAt: string,
  opponents: string[],
  result: 'win' | 'lose',
  extra: Partial<MatchRecord> = {},
): MatchRecord {
  return { id, playedAt, partyId: null, opponents, result, tags: [], memo: '', rank: null, ...extra };
}

const matches: MatchRecord[] = [
  match('1', '2026-12-05T12:00:00Z', ['スライム', 'ドラキー', 'ゴースト'], 'win', { partyId: 'p1' }),
  match('2', '2026-12-06T12:00:00Z', ['スライム', 'ドラキー'], 'lose', { partyId: 'p1', tags: ['先手を取られた'] }),
  match('3', '2026-12-07T12:00:00Z', ['スライム', 'キラーマシン'], 'lose', {
    partyId: 'p2',
    tags: ['先手を取られた', '判定負け'],
  }),
  match('4', '2026-12-08T12:00:00Z', ['スライム', 'ドラキー'], 'win'),
  match('5', '2027-01-10T12:00:00Z', ['キラーマシン'], 'lose', { tags: ['操作ミス'] }),
];

describe('対戦ノートの集計', () => {
  it('勝ち負けと勝率', () => {
    expect(summarize(matches)).toEqual({ total: 5, wins: 2, losses: 3, winRate: 0.4 });
    expect(summarize([]).winRate).toBeNull();
  });

  it('シーズンは遊んだ年月で区切り、新しい順に並ぶ', () => {
    expect(seasonOf('2026-12-15T12:00:00Z')).toBe('2026-12');
    expect(listSeasons(matches)).toEqual(['2027-01', '2026-12']);
    expect(filterBySeason(matches, '2026-12').map((m) => m.id)).toEqual(['1', '2', '3', '4']);
    expect(filterBySeason(matches, 'all')).toHaveLength(5);
  });

  it('相手ごとの戦績は当たった回数の多い順', () => {
    const stats = opponentStats(matches);
    // スライム: 試合1〜4に出ている（1勝・2敗・3敗・4勝）→ 4戦2勝
    expect(stats[0]).toEqual({ name: 'スライム', total: 4, wins: 2, losses: 2, winRate: 0.5 });
    // ドラキー: 試合1,2,4 → 3戦2勝
    expect(stats.find((s) => s.name === 'ドラキー')).toMatchObject({ total: 3, wins: 2 });
    // キラーマシン: 試合3,5 → 2戦0勝
    expect(stats.find((s) => s.name === 'キラーマシン')).toMatchObject({ total: 2, wins: 0 });
  });

  it('苦手な相手は既定の試合数に届いた相手だけ、勝率の低い順', () => {
    // 3戦以上: スライム(50%)・ドラキー(67%)。キラーマシンは2戦なので入らない
    expect(weakAgainst(matches).map((o) => o.name)).toEqual(['スライム', 'ドラキー']);
    expect(weakAgainst(matches, 2)[0].name).toBe('キラーマシン');
  });

  it('同じ試合に同じ名前が2回あっても1回と数える', () => {
    const dup = [match('x', '2026-12-05T12:00:00Z', ['スライム', 'スライム'], 'win')];
    expect(opponentStats(dup)).toEqual([{ name: 'スライム', total: 1, wins: 1, losses: 0, winRate: 1 }]);
    expect(pairStats(dup, 1)).toEqual([]);
  });

  it('構築ごとの戦績。消した構築や未選択は「構築未選択」にまとまる', () => {
    const parties = [{ id: 'p1', name: '眠りパ', members: [], createdAt: '2026-12-01T00:00:00Z' }];
    const stats = partyStats(matches, parties);
    // p2 は登録されていない（消した扱い）ので未選択に入る: 試合3,4,5 → 3戦1勝
    expect(stats).toEqual([
      { partyId: null, name: '構築未選択', total: 3, wins: 1, losses: 2, winRate: 1 / 3 },
      { partyId: 'p1', name: '眠りパ', total: 2, wins: 1, losses: 1, winRate: 0.5 },
    ]);
  });

  it('一緒に使われやすい組み合わせ', () => {
    // スライム＋ドラキー: 試合1,2,4 の3回。スライム＋キラーマシン: 1回なので既定では出ない
    const pairs = pairStats(matches);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].count).toBe(3);
    expect(new Set([pairs[0].a, pairs[0].b])).toEqual(new Set(['スライム', 'ドラキー']));
  });

  it('負けた理由は負けた試合だけ数える', () => {
    const withWinTag = [...matches, match('6', '2026-12-09T12:00:00Z', ['ゴースト'], 'win', { tags: ['操作ミス'] })];
    expect(lossTagStats(withWinTag)).toEqual([
      { tag: '先手を取られた', count: 2 },
      { tag: '判定負け', count: 1 },
      { tag: '操作ミス', count: 1 },
    ]);
  });

  it('最近当たった相手は新しい試合から重複なしで並ぶ', () => {
    expect(recentOpponents(matches)).toEqual(['キラーマシン', 'スライム', 'ドラキー', 'ゴースト']);
    expect(recentOpponents(matches, 2)).toEqual(['キラーマシン', 'スライム']);
  });

  it('L サイズは2枠として数え、4枠を超える追加はできない', () => {
    const dict = {
      ギガ: { familyId: 'dragon', size: 'L' as const },
      スライム: { familyId: 'slime', size: 'S' as const },
    };
    expect(slotsUsed(['ギガ', 'スライム'], dict)).toBe(3);
    expect(slotsUsed(['だれか'], dict)).toBe(1); // 未登録は S 扱い
    expect(canAddMember(['ギガ', 'スライム'], 'ドラキー', dict)).toBe(true);
    expect(canAddMember(['ギガ', 'スライム', 'ドラキー'], 'ゴースト', dict)).toBe(false);
    expect(canAddMember(['ギガ', 'スライム'], 'ギガ2', { ...dict, ギガ2: { familyId: 'dragon', size: 'L' } })).toBe(
      false,
    );
  });

  it('ランクは G-IV から A-I までの28段階', () => {
    expect(MATCH_RANKS).toHaveLength(28);
    expect(MATCH_RANKS[0]).toBe('G-IV');
    expect(MATCH_RANKS[27]).toBe('A-I');
  });
});

describe('対戦ノートの保存と読み込み', () => {
  const note: BattleNote = {
    version: 1,
    monsters: { スライム: { familyId: 'slime', size: 'S' } },
    parties: [{ id: 'p1', name: '眠りパ', members: ['スライム'], createdAt: '2026-12-01T00:00:00Z' }],
    matches: matches.slice(0, 2),
  };

  it('書き出したものを読み戻すと同じになる', () => {
    expect(parseNote(JSON.stringify(note))).toEqual(note);
  });

  it('JSON でないもの・別のファイルは読めない', () => {
    expect(parseNote('not json')).toBeNull();
    expect(parseNote('[]')).toBeNull();
    expect(parseNote(JSON.stringify({ version: 2 }))).toBeNull();
  });

  it('形の合わない項目は捨て、残りは読む', () => {
    const raw = {
      version: 1,
      monsters: {
        スライム: { familyId: 'slime', size: 'S' },
        へんなの: { familyId: 'no-such-family', size: 'S' },
        おおきい: { familyId: 'dragon', size: 'XL' }, // 知らないサイズは S にする
      },
      parties: [{ id: 'p1', name: 'A', members: ['a', 1, 'b'], createdAt: '2026-12-01T00:00:00Z' }, { id: 'p2' }],
      matches: [
        { ...matches[0] },
        { ...matches[1], result: 'draw' },
        { ...matches[2], playedAt: 'いつか' },
        { ...matches[3], opponents: ['a', 'b', 'c', 'd', 'e'] },
      ],
    };
    const parsed = parseNote(JSON.stringify(raw));
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.monsters).sort()).toEqual(['おおきい', 'スライム'].sort());
    expect(parsed!.monsters['おおきい'].size).toBe('S');
    expect(parsed!.parties).toEqual([{ id: 'p1', name: 'A', members: ['a', 'b'], createdAt: '2026-12-01T00:00:00Z' }]);
    expect(parsed!.matches.map((m) => m.id)).toEqual(['1', '4']);
    expect(parsed!.matches[1].opponents).toHaveLength(4);
  });

  it('読み込みは合流で、同じ id は読み込んだ側が勝つ', () => {
    const incoming: BattleNote = {
      ...emptyNote(),
      monsters: { ドラキー: { familyId: 'beast', size: 'S' } },
      matches: [{ ...matches[0], memo: '直した' }, matches[4]],
    };
    const merged = mergeNotes(note, incoming);
    expect(merged.matches.map((m) => m.id).sort()).toEqual(['1', '2', '5']);
    expect(merged.matches.find((m) => m.id === '1')!.memo).toBe('直した');
    expect(Object.keys(merged.monsters).sort()).toEqual(['スライム', 'ドラキー'].sort());
    expect(merged.parties).toHaveLength(1);
  });

  it('構築を消しても試合の記録は残る', () => {
    const after = removeParty(note, 'p1');
    expect(after.parties).toEqual([]);
    expect(after.matches).toHaveLength(2);
  });

  it('記録の追加で元のノートは書き換わらない', () => {
    const before = JSON.stringify(note);
    const next = addMatch(note, {
      playedAt: '2026-12-10T12:00:00Z',
      partyId: null,
      opponents: ['ゴースト'],
      result: 'win',
      tags: [],
      memo: '',
      rank: null,
    });
    expect(next.matches).toHaveLength(3);
    expect(next.matches[2].id).not.toBe('');
    expect(JSON.stringify(note)).toBe(before);
  });
});

describe('モンスター名の候補', () => {
  const seeds = [
    { name: 'スライム', familyId: 'slime' },
    { name: 'スライムナイト', familyId: 'slime' },
    { name: 'メタルスライム', familyId: 'slime' },
    { name: 'ドラキー', familyId: 'beast' },
  ];

  it('ひらがな・半角カナ・空白の違いをならす', () => {
    expect(normalizeForSearch('すらいむ')).toBe(normalizeForSearch('スライム'));
    expect(normalizeForSearch('ｽﾗｲﾑ')).toBe(normalizeForSearch('スライム'));
    expect(normalizeForSearch(' スライム ナイト ')).toBe(normalizeForSearch('スライムナイト'));
  });

  it('前方一致を部分一致より先に、短い名前を先に出す', () => {
    expect(searchMonsters('すらいむ', {}, seeds).map((m) => m.name)).toEqual([
      'スライム',
      'スライムナイト',
      'メタルスライム',
    ]);
    expect(searchMonsters('', {}, seeds)).toEqual([]);
  });

  it('自分の登録は仮の候補（DQM3）より優先する', () => {
    const dict = { ドラキー: { familyId: 'dragon', size: 'L' as const } };
    expect(lookupMonster('ドラキー', dict, seeds)).toEqual({
      name: 'ドラキー',
      familyId: 'dragon',
      size: 'L',
      registered: true,
    });
    expect(lookupMonster('スライム', dict, seeds)).toMatchObject({ familyId: 'slime', registered: false });
    expect(lookupMonster('おにぎりスライム', dict, seeds)).toBeNull();
    // 前方一致は仮の候補でも部分一致の登録より前。同じ一致の仕方なら登録済みが前
    const withNew = { おにぎりスライム: { familyId: 'slime', size: 'S' as const } };
    expect(searchMonsters('スライム', withNew, seeds).map((m) => m.name)).toEqual([
      'スライム',
      'スライムナイト',
      'おにぎりスライム',
      'メタルスライム',
    ]);
    expect(searchMonsters('おにぎり', withNew, seeds)[0]).toMatchObject({ registered: true });
  });
});
