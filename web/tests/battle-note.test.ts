// 対戦ノートの集計・保存・名前検索を確かめる。
// 期待値は下の小さな記録から手で数えたもの（集計関数の出力を写したものではない）。
import { describe, expect, it } from 'vitest';
import {
  canAddMember,
  countSince,
  daysAgo,
  filterBySeason,
  frequentGroups,
  headToHead,
  latestPastSeason,
  listSeasons,
  lossTagStats,
  matchesWith,
  opponentStats,
  pairStats,
  partyStats,
  recentOpponents,
  recordedSizes,
  resolveSeason,
  seasonOf,
  slotsUsed,
  summarize,
  toggleSlotSize,
  weakAgainst,
} from '@/lib/battle/stats';
import {
  addMatch,
  draftFromMatch,
  isDraftEmpty,
  mergeNotes,
  parseDraft,
  parseNote,
  parsePartyDraft,
  removeParty,
  unregisterMonster,
  updateMatch,
} from '@/lib/battle/store';
import {
  findExact,
  lookupMonster,
  needsRegistration,
  normalizeForSearch,
  searchMonsters,
} from '@/lib/battle/monsters';
import type { BattleNote, MatchRecord, Slot } from '@/lib/battle/types';
import { FAMILY_IDS, MATCH_RANKS, emptyNote } from '@/lib/battle/types';
import dqm4 from '@/data/dqm4-monsters.json';

/** 名前だけ書いたものは S サイズの枠にする */
function slots(...names: (string | Slot)[]): Slot[] {
  return names.map((n) => (typeof n === 'string' ? { name: n, size: 'S' } : n));
}

// 端末の時刻帯に左右されないよう、月の境目から十分離れた日時を使う
function match(
  id: string,
  playedAt: string,
  opponents: (string | Slot)[],
  result: 'win' | 'lose',
  extra: Partial<MatchRecord> = {},
): MatchRecord {
  return {
    id,
    playedAt,
    partyId: null,
    opponents: slots(...opponents),
    result,
    tags: [],
    memo: '',
    rank: null,
    ...extra,
  };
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
    expect(recentOpponents(matches).map((s) => s.name)).toEqual(['キラーマシン', 'スライム', 'ドラキー', 'ゴースト']);
    expect(recentOpponents(matches, 2).map((s) => s.name)).toEqual(['キラーマシン', 'スライム']);
  });

  it('最近当たった相手は、最後に当たったときのサイズを覚えている', () => {
    const ms = [
      match('a', '2026-12-05T12:00:00Z', ['ドラキー'], 'win'),
      match('b', '2026-12-06T12:00:00Z', [{ name: 'ドラキー', size: 'L' }, 'ゴースト'], 'lose'),
      match('c', '2026-12-07T12:00:00Z', [{ name: 'ゴースト', size: 'L' }], 'win'),
    ];
    // 新しい順に c（ゴースト L）→ b（ドラキー L・ゴーストは c で見たので飛ばす）→ a（ドラキーは b で見た）
    expect(recentOpponents(ms)).toEqual([
      { name: 'ゴースト', size: 'L' },
      { name: 'ドラキー', size: 'L' },
    ]);
  });

  it('相手ごとの対戦成績と、前回その相手に負けた理由', () => {
    // キラーマシン: 試合3（負け・12/7）と試合5（負け・1/10）。前回の負けは試合5 → 操作ミス
    expect(headToHead(matches, 'キラーマシン')).toEqual({
      total: 2,
      wins: 0,
      losses: 2,
      winRate: 0,
      lastLossReason: '操作ミス',
    });
    // スライム: 試合1勝・2負・3負・4勝。前回の負けは試合3 → 理由2つ
    expect(headToHead(matches, 'スライム')).toMatchObject({
      wins: 2,
      losses: 2,
      lastLossReason: '先手を取られた・判定負け',
    });
    // ゴースト: 試合1（勝ち）だけ。負けていないので理由は無い
    expect(headToHead(matches, 'ゴースト')).toMatchObject({ wins: 1, losses: 0, lastLossReason: null });
    expect(headToHead(matches, 'はじめて')).toMatchObject({ total: 0, winRate: null, lastLossReason: null });
  });

  it('相手と当たった試合は新しい順（戦績の相手の行から理由・メモを見返す）', () => {
    // キラーマシン: 試合3（12/7）と試合5（1/10）
    expect(matchesWith(matches, 'キラーマシン').map((m) => m.id)).toEqual(['5', '3']);
    // スライム: 試合1〜4
    expect(matchesWith(matches, 'スライム').map((m) => m.id)).toEqual(['4', '3', '2', '1']);
    expect(matchesWith(matches, 'はじめて')).toEqual([]);
  });

  it('記録したサイズは試合ごとに違えば多いほう、同じ回数なら最後に当たったときのサイズ', () => {
    const ms = [
      // キラーマシン: L・L・S → L（一覧の初期サイズに関係なく、記録した値）
      match('a', '2026-12-05T12:00:00Z', [{ name: 'キラーマシン', size: 'L' }, 'ゴースト'], 'lose'),
      match('b', '2026-12-06T12:00:00Z', [{ name: 'キラーマシン', size: 'L' }], 'win'),
      match('c', '2026-12-07T12:00:00Z', ['キラーマシン', { name: 'ドラキー', size: 'L' }], 'lose'),
      // ドラキー: L（12/7）・S（12/8）の1回ずつ → 最後の S
      match('d', '2026-12-08T12:00:00Z', ['ドラキー'], 'lose'),
      // ゴースト: S（12/5）・L（12/4。記録の並びは後でも、遊んだのは前）の1回ずつ → 最後に当たった 12/5 の S
      match('e', '2026-12-04T12:00:00Z', [{ name: 'ゴースト', size: 'L' }], 'win'),
    ];
    const sizes = recordedSizes(ms);
    expect(sizes.get('キラーマシン')).toBe('L');
    expect(sizes.get('ドラキー')).toBe('S');
    expect(sizes.get('ゴースト')).toBe('S');
    expect(sizes.has('スライム')).toBe(false);
  });

  it('前回の負けに理由タグが無ければメモを出し、どちらも無ければ出さない（それより前の負けは見ない）', () => {
    const memoOnly = [match('m', '2026-12-05T12:00:00Z', ['ゴースト'], 'lose', { memo: '  眠らされた ' })];
    expect(headToHead(memoOnly, 'ゴースト').lastLossReason).toBe('眠らされた');
    const latestBare = [
      match('old', '2026-12-05T12:00:00Z', ['ゴースト'], 'lose', { tags: ['判定負け'] }),
      match('new', '2026-12-06T12:00:00Z', ['ゴースト'], 'lose'),
    ];
    expect(headToHead(latestBare, 'ゴースト').lastLossReason).toBeNull();
  });

  it('何度も見た組み合わせ（2体と相手全体）。大きい組み合わせに含まれる同じ回数の2体は出さない', () => {
    const ms = [
      match('g1', '2026-12-05T12:00:00Z', ['スライム', 'ゴースト', 'キラーマシン'], 'win'),
      match('g2', '2026-12-06T12:00:00Z', ['キラーマシン', 'ゴースト', 'スライム'], 'lose'),
      match('g3', '2026-12-07T12:00:00Z', [{ name: 'キラーマシン', size: 'L' }, 'ゴースト'], 'lose'),
      match('g4', '2026-12-08T12:00:00Z', ['キラーマシン', 'ドラキー'], 'win'),
      match('g5', '2026-12-09T12:00:00Z', ['スライム', 'ドラキー'], 'win'),
      match('g6', '2026-12-10T12:00:00Z', ['ドラキー'], 'win'),
    ];
    // キラーマシン＋ゴースト: g1,g2,g3 の3回（サイズは最後の g3 → キラーマシンは L）
    // キラーマシン＋ゴースト＋スライム: g1,g2 の2回
    // ゴースト＋スライム・キラーマシン＋スライム: g1,g2 の2回 → 3体の組み合わせと同じ回数なので出さない
    // キラーマシン＋ドラキー・スライム＋ドラキー: 1回ずつ。g6 は1体だけなので組み合わせにならない
    expect(frequentGroups(ms)).toEqual([
      {
        members: [
          { name: 'キラーマシン', size: 'L' },
          { name: 'ゴースト', size: 'S' },
        ],
        count: 3,
      },
      {
        members: [
          { name: 'キラーマシン', size: 'S' },
          { name: 'ゴースト', size: 'S' },
          { name: 'スライム', size: 'S' },
        ],
        count: 2,
      },
    ]);
    // 2体の組み合わせの回数は pairStats と同じ数え方
    expect(frequentGroups(matches)).toEqual([
      { members: slots('スライム', 'ドラキー'), count: 3 },
    ]);
  });

  it('戦績で見る期間は、保存した期間が今は無ければ今のシーズンにする', () => {
    const now = '2027-01-15T12:00:00Z';
    expect(resolveSeason('', matches, now)).toBe('2027-01');
    expect(resolveSeason('all', matches, now)).toBe('all');
    expect(resolveSeason('2026-12', matches, now)).toBe('2026-12');
    expect(resolveSeason('2025-05', matches, now)).toBe('2027-01');
    // 記録が無くても今のシーズンは選べる
    expect(resolveSeason('2027-03', [], '2027-03-15T12:00:00Z')).toBe('2027-03');
  });

  it('月初に見る「先月」は、今より前で記録のあるいちばん新しいシーズン', () => {
    expect(latestPastSeason(matches, '2027-01-15T12:00:00Z')).toBe('2026-12');
    expect(latestPastSeason(matches, '2027-03-15T12:00:00Z')).toBe('2027-01');
    expect(latestPastSeason(matches, '2026-12-15T12:00:00Z')).toBeNull();
  });

  it('書き出してから増えた試合の数と、何日前か', () => {
    // 12/6 12:00 より後: 試合3,4,5（ちょうど同じ時刻の試合2は数えない）
    expect(countSince(matches, '2026-12-06T12:00:00Z')).toBe(3);
    expect(countSince(matches, '2027-02-01T00:00:00Z')).toBe(0);
    // 日付は端末の暦で数える（23:30 と翌日 0:30 は1日前）
    const at = (d: number, h: number, mi = 0) => new Date(2026, 11, d, h, mi).toISOString();
    expect(daysAgo(at(3, 23, 30), at(4, 0, 30))).toBe(1);
    expect(daysAgo(at(3, 8), at(3, 22))).toBe(0);
    expect(daysAgo(at(3, 8), at(13, 7))).toBe(10);
  });

  it('L サイズは2枠として数え、4枠を超える追加はできない', () => {
    const party = slots({ name: 'ギガ', size: 'L' }, 'スライム');
    expect(slotsUsed(party)).toBe(3);
    expect(slotsUsed([])).toBe(0);
    expect(canAddMember(party, 'S')).toBe(true);
    expect(canAddMember(party, 'L')).toBe(false);
    expect(canAddMember([...party, { name: 'ドラキー', size: 'S' }], 'S')).toBe(false);
  });

  it('サイズは枠ごとに切り替えられ、4枠を超える切り替えはできない', () => {
    const three = slots('a', 'b', 'c');
    const aL = toggleSlotSize(three, 0);
    expect(aL).toEqual(slots({ name: 'a', size: 'L' }, 'b', 'c'));
    expect(three[0].size).toBe('S'); // 元の並びは書き換えない
    // a が L で4枠埋まっているので、b を L にすると5枠になる
    expect(toggleSlotSize(aL!, 1)).toBeNull();
    // L から S へはいつでも戻せる
    expect(toggleSlotSize(aL!, 0)).toEqual(three);
  });

  it('同じ名前でも試合ごとに別のサイズを持てる（タネで L にした個体）', () => {
    const ms = [
      match('s', '2026-12-05T12:00:00Z', ['ドラキー'], 'win'),
      match('l', '2026-12-06T12:00:00Z', [{ name: 'ドラキー', size: 'L' }], 'lose'),
    ];
    expect(ms.map((m) => slotsUsed(m.opponents))).toEqual([1, 2]);
    // 集計は名前でまとめる（サイズ違いでも同じ相手）
    expect(opponentStats(ms)).toEqual([{ name: 'ドラキー', total: 2, wins: 1, losses: 1, winRate: 0.5 }]);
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
    parties: [
      {
        id: 'p1',
        name: '眠りパ',
        members: slots('スライム', { name: 'ギガ', size: 'L' }),
        createdAt: '2026-12-01T00:00:00Z',
      },
    ],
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
        {
          ...matches[4],
          opponents: [{ name: 'a', size: 'L' }, { name: 'b', size: 'XL' }, { size: 'S' }, 'c', 'd'],
        },
      ],
    };
    const parsed = parseNote(JSON.stringify(raw));
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.monsters).sort()).toEqual(['おおきい', 'スライム'].sort());
    expect(parsed!.monsters['おおきい'].size).toBe('S');
    expect(parsed!.parties).toEqual([
      { id: 'p1', name: 'A', members: slots('a', 'b'), createdAt: '2026-12-01T00:00:00Z' },
    ]);
    expect(parsed!.matches.map((m) => m.id)).toEqual(['1', '4', '5']);
    // 4枠を超えた分は捨てる
    expect(parsed!.matches[1].opponents).toEqual(slots('a', 'b', 'c', 'd'));
    // 知らないサイズは S、名前の無い枠は捨てる。L は2枠なので d は入らない
    expect(parsed!.matches[2].opponents).toEqual(slots({ name: 'a', size: 'L' }, 'b', 'c'));
  });

  it('名前だけで保存していた前の形（相手が文字列の並び）も読める', () => {
    const old = {
      version: 1,
      monsters: {},
      parties: [{ id: 'p1', name: 'A', members: ['スライム', 'ドラキー'], createdAt: '2026-12-01T00:00:00Z' }],
      matches: [{ id: '1', playedAt: '2026-12-05T12:00:00Z', partyId: 'p1', opponents: ['ゴースト'], result: 'win' }],
    };
    const parsed = parseNote(JSON.stringify(old));
    expect(parsed!.parties[0].members).toEqual(slots('スライム', 'ドラキー'));
    expect(parsed!.matches[0]).toMatchObject({ opponents: slots('ゴースト'), tags: [], memo: '', rank: null });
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
      opponents: slots('ゴースト'),
      result: 'win',
      tags: [],
      memo: '',
      rank: null,
    });
    expect(next.matches).toHaveLength(3);
    expect(next.matches[2].id).not.toBe('');
    expect(JSON.stringify(note)).toBe(before);
  });

  it('保存した試合の勝ち負け・理由を後から直せる（元のノートは書き換えない）', () => {
    const before = JSON.stringify(note);
    const next = updateMatch(note, '1', { result: 'lose', tags: ['判定負け'] });
    expect(next.matches.find((m) => m.id === '1')).toMatchObject({ result: 'lose', tags: ['判定負け'] });
    // ほかの試合と項目はそのまま
    expect(next.matches.find((m) => m.id === '2')).toEqual(note.matches[1]);
    expect(next.matches.find((m) => m.id === '1')!.opponents).toEqual(note.matches[0].opponents);
    expect(updateMatch(note, 'no-such-id', { result: 'lose' }).matches).toEqual(note.matches);
    expect(JSON.stringify(note)).toBe(before);
  });
});

describe('記録フォームの書きかけ', () => {
  it('保存したものを読み戻すと同じになる', () => {
    const draft = {
      opponents: slots({ name: 'キラーマシン', size: 'L' }, 'ゴースト'),
      tags: ['判定負け'],
      memo: '眠り',
    };
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
  });

  it('無い・壊れているときは空。同じ名前の相手と同じ理由は1つにまとめ、4枠を超える分は捨てる', () => {
    const empty = { opponents: [], tags: [], memo: '' };
    expect(parseDraft(null)).toEqual(empty);
    expect(parseDraft('{')).toEqual(empty);
    expect(parseDraft('[]')).toEqual(empty);
    expect(
      parseDraft(
        JSON.stringify({
          opponents: ['スライム', { name: 'スライム', size: 'L' }, { name: 'ギガ', size: 'L' }, 'ドラキー', 'ゴースト'],
          tags: ['判定負け', '判定負け', 3],
          memo: 5,
        }),
      ),
    ).toEqual({
      // 並び順に枠を詰める: スライム S（1枠）・スライム L（計3枠）・ギガ L で5枠になるのでそこで打ち切り。
      // 残った2つのうち、同じ名前の2つ目（スライム L）は捨てる
      opponents: slots('スライム'),
      tags: ['判定負け'],
      memo: '',
    });
  });

  it('取り消したときに戻す書きかけは、保存したあとトーストで付け外しした理由も含む', () => {
    const saved = match('x', '2026-12-05T12:00:00Z', [{ name: 'キラーマシン', size: 'L' }, 'ゴースト'], 'lose', {
      tags: ['判定負け', '操作ミス'],
      memo: '眠り',
    });
    // 保存したときは「判定負け」だけ。トーストで「操作ミス」を足した → 足したあとの理由で戻る
    expect(draftFromMatch(saved, ['判定負け', '操作ミス'])).toEqual({
      opponents: slots({ name: 'キラーマシン', size: 'L' }, 'ゴースト'),
      tags: ['判定負け', '操作ミス'],
      memo: '眠り',
    });
    // 勝ちに直した記録（理由は外れている）でも、覚えていた理由を戻す。同じ理由は1つにまとめる
    const flipped = { ...saved, result: 'win' as const, tags: [] };
    expect(draftFromMatch(flipped, ['判定負け', '判定負け']).tags).toEqual(['判定負け']);
    // 戻した書きかけを書き換えても、記録の側は変わらない
    const d = draftFromMatch(saved, []);
    d.opponents[0].size = 'S';
    expect(saved.opponents[0].size).toBe('L');
  });

  it('空かどうか：相手・理由・メモのどれかが入っていれば空ではない（空白だけのメモは空）', () => {
    expect(isDraftEmpty({ opponents: [], tags: [], memo: '' })).toBe(true);
    expect(isDraftEmpty({ opponents: [], tags: [], memo: '  ' })).toBe(true);
    expect(isDraftEmpty({ opponents: slots('ゴースト'), tags: [], memo: '' })).toBe(false);
    expect(isDraftEmpty({ opponents: [], tags: ['判定負け'], memo: '' })).toBe(false);
    expect(isDraftEmpty({ opponents: [], tags: [], memo: '眠り' })).toBe(false);
  });
});

describe('構築の編集の書きかけ', () => {
  it('保存したものを読み戻すと同じになる。名前が空でも読む（入れている途中なので）', () => {
    const party = {
      id: 'p1',
      name: '',
      members: slots({ name: 'キラーマシン', size: 'L' }),
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    expect(parsePartyDraft(JSON.stringify(party))).toEqual(party);
  });

  it('無い・壊れている・形が違うときは null', () => {
    expect(parsePartyDraft(null)).toBeNull();
    expect(parsePartyDraft('{')).toBeNull();
    expect(parsePartyDraft('[]')).toBeNull();
    expect(parsePartyDraft(JSON.stringify({ id: 'p1', name: 'a', members: [] }))).toBeNull();
  });
});

describe('モンスター名の候補', () => {
  const seeds = [
    { name: 'スライム', familyId: 'slime', rank: 'G', initialSize: 'S' as const },
    { name: 'スライムナイト', familyId: 'slime', rank: 'F' },
    { name: 'メタルスライム', familyId: 'slime', rank: 'D' },
    { name: 'ドラキー', familyId: 'beast', rank: 'G' },
    { name: 'ジャンボドラキー', familyId: 'beast', rank: 'C', initialSize: 'L' as const },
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

  it('完了キーで選ぶ「同じ名前」は、ひらがな・半角カナの違いを無視して探す', () => {
    expect(findExact('すらいむ', {}, seeds)).toMatchObject({ name: 'スライム', registered: false });
    expect(findExact(' ｽﾗｲﾑ ', {}, seeds)?.name).toBe('スライム');
    // 途中までの入力は同じ名前ではない
    expect(findExact('すら', {}, seeds)).toBeNull();
    expect(findExact('', {}, seeds)).toBeNull();
    // 一覧に無い名前も、登録してあれば同じ名前として見つかる
    const dict = { おにぎりスライム: { familyId: 'slime', size: 'S' as const } };
    expect(findExact('おにぎりすらいむ', dict, seeds)).toMatchObject({ name: 'おにぎりスライム', registered: true });
  });

  it('一覧の初期サイズを引き、分からないものは S にする', () => {
    expect(lookupMonster('ジャンボドラキー', {}, seeds)).toEqual({
      name: 'ジャンボドラキー',
      familyId: 'beast',
      size: 'L',
      rank: 'C',
      registered: false,
    });
    expect(lookupMonster('スライムナイト', {}, seeds)).toMatchObject({ size: 'S', rank: 'F' });
  });

  it('自分の登録は一覧より優先する（ランクは一覧から引く）', () => {
    const dict = { ドラキー: { familyId: 'dragon', size: 'L' as const } };
    expect(lookupMonster('ドラキー', dict, seeds)).toEqual({
      name: 'ドラキー',
      familyId: 'dragon',
      size: 'L',
      rank: 'G',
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

  it('一覧と同じ内容は登録しない。一覧に無い名前と、一覧と違う内容だけ登録する', () => {
    expect(needsRegistration('スライム', { familyId: 'slime', size: 'S' }, {}, seeds)).toBe(false);
    expect(needsRegistration('スライム', { familyId: 'slime', size: 'L' }, {}, seeds)).toBe(true);
    expect(needsRegistration('スライム', { familyId: 'dragon', size: 'S' }, {}, seeds)).toBe(true);
    expect(needsRegistration('おにぎりスライム', { familyId: 'slime', size: 'S' }, {}, seeds)).toBe(true);
    // すでに同じ内容で登録してあれば登録し直さない
    const dict = { おにぎりスライム: { familyId: 'slime', size: 'S' as const } };
    expect(needsRegistration('おにぎりスライム', { familyId: 'slime', size: 'S' }, dict, seeds)).toBe(false);
  });

  it('登録を消すと一覧の内容に戻る', () => {
    const note: BattleNote = { ...emptyNote(), monsters: { スライム: { familyId: 'dragon', size: 'L' } } };
    const after = unregisterMonster(note, 'スライム');
    expect(after.monsters).toEqual({});
    expect(note.monsters).toHaveProperty('スライム'); // 元のノートは書き換えない
    expect(lookupMonster('スライム', after.monsters, seeds)).toMatchObject({ familyId: 'slime', size: 'S' });
  });
});

// 同梱の DQM4 一覧（tools/build-dqm4-monsters.mjs で作ったもの）が壊れていないか。
// 生成時にも検証しているが、JSON を手で直したときの事故を拾うためにここでも確かめる。
describe('同梱の DQM4 一覧', () => {
  const list: { no: number | null; name: string; familyId: string; rank: string; initialSize?: string }[] =
    dqm4.monsters;
  const RANKS = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X'];
  // 図鑑の系統の順
  const FAMILY_ORDER = ['slime', 'dragon', 'nature', 'beast', 'material', 'demon', 'zombie', 'unknown'];

  it('名前と図鑑番号に重複がない', () => {
    expect(new Set(list.map((m) => m.name)).size).toBe(list.length);
    const nos = list.map((m) => m.no).filter((n): n is number => n !== null);
    expect(new Set(nos).size).toBe(nos.length);
  });

  it('系統・ランク・サイズは決まった値だけ', () => {
    for (const m of list) {
      expect(FAMILY_IDS as readonly string[], m.name).toContain(m.familyId);
      expect(RANKS, m.name).toContain(m.rank);
      if (m.initialSize !== undefined) expect(['S', 'L'], m.name).toContain(m.initialSize);
    }
  });

  it('図鑑番号の順に、系統は図鑑の順・系統の中はランクの低い順に並ぶ', () => {
    const numbered = list.filter((m) => m.no !== null).sort((a, b) => a.no! - b.no!);
    for (let i = 1; i < numbered.length; i++) {
      const [a, b] = [numbered[i - 1], numbered[i]];
      const where = `${a.name}(${a.no}) → ${b.name}(${b.no})`;
      const fa = FAMILY_ORDER.indexOf(a.familyId);
      const fb = FAMILY_ORDER.indexOf(b.familyId);
      expect(fb, where).toBeGreaterThanOrEqual(fa);
      if (fa === fb) expect(RANKS.indexOf(b.rank), where).toBeGreaterThanOrEqual(RANKS.indexOf(a.rank));
    }
  });
});
