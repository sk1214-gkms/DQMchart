// 試合の記録を表すときの小さな部品（記録の一覧・トースト・戦績で同じ見た目にする）。
import type { BattleResult } from '@/lib/battle/types';

export function formatPlayedAt(iso: string): string {
  return new Date(iso).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "C-II" → "Cランク II" */
export function rankLabel(rank: string): string {
  return rank.replace('-', 'ランク ');
}

/** 勝ち・負けのラベル。色だけで伝えないよう ○× と文字を添える（共通の .badge-ok / .badge-ng） */
export function ResultBadge({ result }: { result: BattleResult }) {
  const win = result === 'win';
  return (
    <span className={win ? 'badge-ok' : 'badge-ng'}>
      <span aria-hidden>{win ? '○' : '×'}</span>
      {win ? '勝ち' : '負け'}
    </span>
  );
}
