// 対戦記録の集計。画面に依存しない純粋な関数だけを置く。
import type { MatchRecord, MonsterEntry, Party } from './types';
import { PARTY_SLOTS } from './types';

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
    for (const name of new Set(m.opponents)) {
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
    const names = Array.from(new Set(m.opponents)).sort((x, y) => x.localeCompare(y, 'ja'));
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

/** 最近当たった相手（新しい順・重複なし）。記録のときワンタップで選べるようにする */
export function recentOpponents(matches: MatchRecord[], limit = 12): string[] {
  const seen: string[] = [];
  const sorted = [...matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  for (const m of sorted) {
    for (const name of m.opponents) {
      if (!seen.includes(name)) seen.push(name);
      if (seen.length >= limit) return seen;
    }
  }
  return seen;
}

/** パーティが使う枠数（L サイズは2枠） */
export function slotsUsed(members: string[], dict: Record<string, MonsterEntry>): number {
  return members.reduce((sum, name) => sum + (dict[name]?.size === 'L' ? 2 : 1), 0);
}

/** あと1体足せるか（足すモンスターのサイズ込みで4枠に収まるか） */
export function canAddMember(
  members: string[],
  name: string,
  dict: Record<string, MonsterEntry>,
): boolean {
  return slotsUsed([...members, name], dict) <= PARTY_SLOTS;
}

export function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`;
}
