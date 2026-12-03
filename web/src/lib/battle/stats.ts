// 対戦記録の集計。画面に依存しない純粋な関数だけを置く。
import type { MatchRecord, MonsterSize, Party, Slot } from './types';
import { PARTY_SLOTS } from './types';

/** 1試合の相手の名前（重複なし）。集計はサイズを区別せず種族で数える */
function opponentNames(m: MatchRecord): string[] {
  return Array.from(new Set(m.opponents.map((o) => o.name)));
}

export interface WinLoss {
  total: number;
  wins: number;
  losses: number;
  /** 試合がなければ null（0% と区別する） */
  winRate: number | null;
}

function winLoss(matches: MatchRecord[]): WinLoss {
  const wins = matches.filter((m) => m.result === 'win').length;
  const total = matches.length;
  return { total, wins, losses: total - wins, winRate: total ? wins / total : null };
}

export function summarize(matches: MatchRecord[]): WinLoss {
  return winLoss(matches);
}

/**
 * 試合が属するシーズン（"YYYY-MM"）。
 * マスターランクマッチは毎月1日に新シーズンが始まるので、遊んだ日の年月で区切る。
 * 切り替わりの時刻は公表を確認できていないため、端末の現地時刻の0時で区切っている。
 */
export function seasonOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 記録があるシーズンを新しい順に */
export function listSeasons(matches: MatchRecord[]): string[] {
  return Array.from(new Set(matches.map((m) => seasonOf(m.playedAt)))).sort().reverse();
}

export function filterBySeason(matches: MatchRecord[], season: string | 'all'): MatchRecord[] {
  if (season === 'all') return matches;
  return matches.filter((m) => seasonOf(m.playedAt) === season);
}

export function seasonLabel(season: string): string {
  const [y, m] = season.split('-');
  return `${y}年${Number(m)}月`;
}

export interface SeasonStat extends WinLoss {
  season: string;
}

/** シーズンごとの戦績（古い順。推移を見るため） */
export function seasonStats(matches: MatchRecord[]): SeasonStat[] {
  return listSeasons(matches)
    .reverse()
    .map((season) => ({ season, ...winLoss(filterBySeason(matches, season)) }));
}

export interface OpponentStat extends WinLoss {
  name: string;
}

/** 相手のモンスターごとの戦績。1試合に同じ名前が2回出ても1回と数える */
export function opponentStats(matches: MatchRecord[]): OpponentStat[] {
  const byName = new Map<string, MatchRecord[]>();
  for (const m of matches) {
    for (const name of opponentNames(m)) {
      const list = byName.get(name) ?? [];
      list.push(m);
      byName.set(name, list);
    }
  }
  return Array.from(byName, ([name, list]) => ({ name, ...winLoss(list) })).sort(
    (a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ja'),
  );
}

/**
 * 苦手な相手。試合数が少ないと勝率がぶれる（1戦1敗で0%）ので、
 * minMatches 試合以上当たった相手だけを勝率の低い順に並べる。
 */
export function weakAgainst(matches: MatchRecord[], minMatches = 3): OpponentStat[] {
  return opponentStats(matches)
    .filter((o) => o.total >= minMatches)
    .sort((a, b) => (a.winRate ?? 0) - (b.winRate ?? 0) || b.total - a.total);
}

export interface PartyStat extends WinLoss {
  partyId: string | null;
  name: string;
}

/** 構築ごとの戦績。構築を選ばずに記録した試合は「構築未選択」にまとめる */
export function partyStats(matches: MatchRecord[], parties: Party[]): PartyStat[] {
  const names = new Map(parties.map((p) => [p.id, p.name]));
  const byParty = new Map<string | null, MatchRecord[]>();
  for (const m of matches) {
    // 削除済みの構築は未選択扱いにする
    const key = m.partyId && names.has(m.partyId) ? m.partyId : null;
    const list = byParty.get(key) ?? [];
    list.push(m);
    byParty.set(key, list);
  }
  return Array.from(byParty, ([partyId, list]) => ({
    partyId,
    name: partyId ? (names.get(partyId) ?? '') : '構築未選択',
    ...winLoss(list),
  })).sort((a, b) => b.total - a.total);
}

export interface PairStat {
  a: string;
  b: string;
  count: number;
}

/** 相手のパーティに一緒に入っていることが多い組み合わせ */
export function pairStats(matches: MatchRecord[], minCount = 2): PairStat[] {
  const counts = new Map<string, PairStat>();
  for (const m of matches) {
    const names = opponentNames(m).sort((x, y) => x.localeCompare(y, 'ja'));
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const key = `${names[i]}\u0000${names[j]}`;
        const cur = counts.get(key) ?? { a: names[i], b: names[j], count: 0 };
        cur.count += 1;
        counts.set(key, cur);
      }
    }
  }
  return Array.from(counts.values())
    .filter((p) => p.count >= minCount)
    .sort((x, y) => y.count - x.count || x.a.localeCompare(y.a, 'ja'));
}

export interface TagStat {
  tag: string;
  count: number;
}

/** 負けた試合に付いた理由タグの件数 */
export function lossTagStats(matches: MatchRecord[]): TagStat[] {
  const counts = new Map<string, number>();
  for (const m of matches) {
    if (m.result !== 'lose') continue;
    for (const tag of new Set(m.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return Array.from(counts, ([tag, count]) => ({ tag, count })).sort(
    (a, b) => b.count - a.count,
  );
}

const newestFirst = (matches: MatchRecord[]) =>
  [...matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt));

/**
 * 最近当たった相手（新しい順・重複なし）と、最後に当たったときのサイズ。
 * 記録のときワンタップで選べるようにする。タネで L にした個体はまた L で出てくることが多いので、
 * 一覧の初期サイズではなく前回のサイズで足す。
 */
export function recentOpponents(matches: MatchRecord[], limit = 12): Slot[] {
  const seen = new Map<string, Slot>();
  for (const m of newestFirst(matches)) {
    for (const { name, size } of m.opponents) {
      if (!seen.has(name)) seen.set(name, { name, size });
      if (seen.size >= limit) return Array.from(seen.values());
    }
  }
  return Array.from(seen.values());
}

export interface HeadToHead extends WinLoss {
  /** いちばん最近の負けに付けた理由（タグを「・」でつないだもの。無ければメモ）。無ければ null */
  lastLossReason: string | null;
}

/** その相手が出た試合での自分の戦績と、前回その相手に負けたときの理由 */
export function headToHead(matches: MatchRecord[], name: string): HeadToHead {
  const list = matches.filter((m) => m.opponents.some((o) => o.name === name));
  const lastLoss = newestFirst(list).find((m) => m.result === 'lose');
  const reason = lastLoss ? lastLoss.tags.join('・') || lastLoss.memo.trim() : '';
  return { ...winLoss(list), lastLossReason: reason || null };
}

/** その相手が出た試合（新しい順）。戦績の相手の行から、そのときの理由・メモを見返すため */
export function matchesWith(matches: MatchRecord[], name: string): MatchRecord[] {
  return newestFirst(matches.filter((m) => m.opponents.some((o) => o.name === name)));
}

/**
 * 記録した相手のサイズ（名前 → サイズ）。戦績では一覧の初期サイズではなく、実際に当たったときのサイズを出す。
 * 試合ごとに違うときは多いほう、同じ回数なら最後に当たったときのサイズ。
 */
export function recordedSizes(matches: MatchRecord[]): Map<string, MonsterSize> {
  const acc = new Map<string, { L: number; S: number; latest: string; last: MonsterSize }>();
  for (const m of matches) {
    for (const { name, size } of m.opponents) {
      const cur = acc.get(name) ?? { L: 0, S: 0, latest: '', last: size };
      cur[size] += 1;
      if (m.playedAt >= cur.latest) {
        cur.latest = m.playedAt;
        cur.last = size;
      }
      acc.set(name, cur);
    }
  }
  return new Map(
    Array.from(acc, ([name, c]) => [name, c.L > c.S ? 'L' : c.S > c.L ? 'S' : c.last] as const),
  );
}

export interface GroupStat {
  /** 名前の順に並べた相手（サイズはその組み合わせを最後に見た試合のもの） */
  members: Slot[];
  count: number;
}

/**
 * 何度も見た相手の組み合わせ（記録のときワンタップで丸ごと入れるため）。pairStats の延長で、
 * 2体の組み合わせに加えて、試合の相手全体（3体以上）の組み合わせも数える。
 * 大きい組み合わせと同じ回数しか出ていない小さな組み合わせは、大きい方に含まれるので出さない。
 * 回数の多い順、同じ回数なら体数の多い順。
 */
export function frequentGroups(matches: MatchRecord[], minCount = 2): GroupStat[] {
  type Acc = { names: string[]; count: number; latest: string; sizes: Map<string, MonsterSize> };
  const acc = new Map<string, Acc>();
  for (const m of matches) {
    const names = opponentNames(m).sort((x, y) => x.localeCompare(y, 'ja'));
    const groups: string[][] = names.length >= 2 ? [names] : [];
    if (names.length > 2) {
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) groups.push([names[i], names[j]]);
      }
    }
    for (const g of groups) {
      const key = g.join('\u0000');
      const cur = acc.get(key) ?? { names: g, count: 0, latest: '', sizes: new Map() };
      cur.count += 1;
      if (m.playedAt >= cur.latest) {
        cur.latest = m.playedAt;
        for (const n of g) cur.sizes.set(n, m.opponents.find((o) => o.name === n)?.size ?? 'S');
      }
      acc.set(key, cur);
    }
  }
  const kept = Array.from(acc.values()).filter((g) => g.count >= minCount);
  const covered = (small: Acc) =>
    kept.some(
      (big) =>
        big.names.length > small.names.length &&
        big.count === small.count &&
        small.names.every((n) => big.names.includes(n)),
    );
  return kept
    .filter((g) => !covered(g))
    .sort(
      (x, y) =>
        y.count - x.count ||
        y.names.length - x.names.length ||
        x.names.join('').localeCompare(y.names.join(''), 'ja'),
    )
    .map((g) => ({
      members: g.names.map((name) => ({ name, size: g.sizes.get(name) ?? 'S' })),
      count: g.count,
    }));
}

/**
 * 戦績で見る期間。保存してある値が今は無い期間（記録を消した月など）なら今のシーズンにする。
 * now は ISO 文字列（テストで日時を固定できるように引数で受ける）。
 */
export function resolveSeason(stored: string, matches: MatchRecord[], now: string): string {
  const current = seasonOf(now);
  if (stored === 'all') return 'all';
  if (stored && (stored === current || listSeasons(matches).includes(stored))) return stored;
  return current;
}

/** 今より前で記録のあるいちばん新しいシーズン（月初に「先月を見る」ため）。無ければ null */
export function latestPastSeason(matches: MatchRecord[], now: string): string | null {
  const current = seasonOf(now);
  return listSeasons(matches).find((s) => s < current) ?? null;
}

/** since より後に遊んだ試合の数（書き出してから増えた記録の数） */
export function countSince(matches: MatchRecord[], since: string): number {
  const t = new Date(since).getTime();
  return matches.filter((m) => new Date(m.playedAt).getTime() > t).length;
}

/** 端末の暦で何日前か（同じ日なら 0） */
export function daysAgo(iso: string, now: string): number {
  const day = (s: string) => {
    const d = new Date(s);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  return Math.round((day(now) - day(iso)) / 86_400_000);
}

const slotCost = (size: MonsterSize) => (size === 'L' ? 2 : 1);

/** パーティが使う枠数（L サイズは2枠） */
export function slotsUsed(slots: Slot[]): number {
  return slots.reduce((sum, s) => sum + slotCost(s.size), 0);
}

/** このサイズのモンスターをあと1体足せるか（4枠に収まるか） */
export function canAddMember(slots: Slot[], size: MonsterSize): boolean {
  return slotsUsed(slots) + slotCost(size) <= PARTY_SLOTS;
}

/** index の枠のサイズを切り替えた結果。4枠を超えるなら null */
export function toggleSlotSize(slots: Slot[], index: number): Slot[] | null {
  const next = slots.map((s, i) =>
    i === index ? { ...s, size: (s.size === 'L' ? 'S' : 'L') as MonsterSize } : s,
  );
  return slotsUsed(next) <= PARTY_SLOTS ? next : null;
}

export function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`;
}
