'use client';
// 戦績の集計。シーズン（毎月1日始まり）か全期間で絞って見る。
//
// 棒は2種類だけ。勝率の棒（50% の位置に濃い縦線）と、回数の棒（いちばん多いものを満杯とする長さ）。
// 色は1色（--chart-bar）で、数値は必ず文字でも出す。
// 試合数が少ない相手の勝率はぶれるので、苦手な相手は3戦以上に限る。
// 相手の行を押すと、その相手との試合（負けた理由・メモ）を開いて見られる。
// 相手のサイズは、一覧の初期サイズではなく記録したサイズで出す（タネで L にした個体があるため）。
import Link from 'next/link';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { ResultBadge, formatPlayedAt } from '@/components/battle/MatchParts';
import { MonsterChip } from '@/components/battle/MonsterChip';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster } from '@/lib/battle/monsters';
import {
  filterBySeason,
  formatRate,
  latestPastSeason,
  listSeasons,
  lossTagStats,
  matchesWith,
  opponentStats,
  pairStats,
  partyStats,
  recordedSizes,
  seasonLabel,
  seasonOf,
  seasonStats,
  summarize,
  weakAgainst,
} from '@/lib/battle/stats';
import type { BattleNote, MatchRecord } from '@/lib/battle/types';

const WEAK_MIN_MATCHES = 3;
/** 相手の行を開いたときに出す試合の数（新しい順） */
const OPPONENT_MATCHES = 10;

/**
 * 0〜1 の長さの横棒。mark50 を付けると 50% の位置に濃い縦線を引く（勝率の棒だけ）。
 * 押して開く行の中では、数値は文字で読み上げるので、棒は読み上げない（decorative）
 */
function Bar({
  value,
  label,
  mark50 = false,
  decorative = false,
}: {
  value: number | null;
  label: string;
  mark50?: boolean;
  decorative?: boolean;
}) {
  const pct = value === null ? 0 : Math.round(Math.min(1, Math.max(0, value)) * 100);
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label };
  return (
    <span className="relative block py-1" {...a11y} title={label}>
      <span className="block h-2.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--chart-track)' }}>
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--chart-bar)' }} />
      </span>
      {mark50 && (
        <span aria-hidden className="absolute inset-y-0 left-1/2 w-px" style={{ background: 'var(--foreground)' }} />
      )}
    </span>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-3">
      <div>
        <h2 className="text-base font-bold">{title}</h2>
        {note && <p className="text-sm text-[var(--muted)]">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}

/** 押して開く行（相手の行）。開いたら行の下に content を出す */
interface RowDetail {
  open: boolean;
  onToggle: () => void;
  /** 開く中身の id（aria-controls） */
  id: string;
  /** 読み上げで行の後ろに添える、押すと何が起きるかの説明 */
  srAction: string;
  content: ReactNode;
}

/**
 * 1行: 名前・横棒・数値。
 * 棒どうしを比べられるよう、どの行でも棒の長さ（100%の幅）を揃える（名前と数値の列は固定の幅）。
 * スマホは「名前と数値」の下に全幅の棒。広い画面は3列にし、棒は残りの幅いっぱいに伸ばす
 * （PC はカードを2列に並べるので、名前と数値が離れすぎない）。
 */
function Row({ head, bar, value, detail }: { head: ReactNode; bar: ReactNode; value: ReactNode; detail?: RowDetail }) {
  const grid =
    'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)_minmax(7rem,auto)]';
  const cells = (
    <>
      <span className="order-1 flex min-w-0 items-center gap-1">
        {detail && (
          <Icon
            name="chevron-right"
            className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${detail.open ? 'rotate-90' : ''}`}
          />
        )}
        {head}
      </span>
      <span className="order-2 whitespace-nowrap text-right text-xs tabular-nums text-[var(--foreground)] sm:order-3 sm:text-left">
        {value}
      </span>
      <span className="order-3 col-span-2 sm:order-2 sm:col-span-1">{bar}</span>
    </>
  );
  if (!detail) return <li className={grid}>{cells}</li>;
  return (
    <li className="flex flex-col">
      <button
        type="button"
        aria-expanded={detail.open}
        aria-controls={detail.open ? detail.id : undefined}
        onClick={detail.onToggle}
        className={`${grid} -mx-2 min-h-11 rounded-lg px-2 py-1 text-left transition-colors hover:bg-[var(--surface-hover)]`}
      >
        {cells}
        <span className="sr-only">{detail.srAction}</span>
      </button>
      {detail.open && <div id={detail.id}>{detail.content}</div>}
    </li>
  );
}

/** 相手の行を開いたときの中身: その相手と当たった試合と、そのときの理由・メモ */
function OpponentMatches({ name, list }: { name: string; list: MatchRecord[] }) {
  const shown = list.slice(0, OPPONENT_MATCHES);
  return (
    <div className="mb-2 ml-3 mt-1 flex flex-col gap-1 border-l-2 pl-3" style={{ borderColor: 'var(--border)' }}>
      <ul className="flex flex-col divide-y divide-[var(--border)]" aria-label={`${name}と当たった試合`}>
        {shown.map((m) => {
          const others = m.opponents.filter((o) => o.name !== name).map((o) => o.name);
          const reason = [m.tags.join('・'), m.memo.trim()].filter(Boolean).join(' ／ ');
          return (
            <li key={m.id} className="flex flex-col gap-1 py-1.5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                <ResultBadge result={m.result} />
                <span className="whitespace-nowrap tabular-nums">{formatPlayedAt(m.playedAt)}</span>
                {others.length > 0 && <span>一緒に：{others.join('・')}</span>}
              </span>
              {reason ? (
                <span className="text-sm">{reason}</span>
              ) : (
                m.result === 'lose' && <span className="text-xs text-[var(--muted)]">理由・メモはありません</span>
              )}
            </li>
          );
        })}
      </ul>
      {list.length > shown.length && (
        <p className="text-xs text-[var(--muted)]">
          新しい{shown.length}試合を出しています（全{list.length}試合）。
        </p>
      )}
      {/* 対策を考えるときに、相手の特性・耐性・スキルをすぐ見られるように（じてんに無い名前なら検索結果が出る） */}
      <Link
        href={`/dqm4?q=${encodeURIComponent(name)}&v=${encodeURIComponent(`monster:${name}`)}`}
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-[var(--action)]"
      >
        {name}の特性・耐性をじてんで見る
        <Icon name="chevron-right" className="h-4 w-4" />
      </Link>
    </div>
  );
}

export function StatsPanel({
  note,
  seeds,
  season,
  onSeasonChange,
  onGoToRecord,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  /** 表示する期間（"YYYY-MM" か "all"）。タブの件数と合わせるため、ページ側で持つ */
  season: string;
  onSeasonChange: (season: string) => void;
  onGoToRecord: () => void;
}) {
  const now = new Date().toISOString();
  const current = seasonOf(now);
  const seasons = Array.from(new Set([current, ...listSeasons(note.matches)]));
  const past = latestPastSeason(note.matches, now);

  // 開いている相手の行（"weak:名前" のように、表ごとに分ける）
  const [openRow, setOpenRow] = useState<string | null>(null);
  const baseId = useId();

  const matches = filterBySeason(note.matches, season);
  const sum = summarize(matches);
  const info = (name: string) => lookupMonster(name, note.monsters, seeds);
  // 記録したサイズ（試合ごとに違えば多いほう）。一覧の初期サイズではなく、実際に当たったサイズを出す
  const sizes = recordedSizes(matches);
  const chip = (name: string) => <MonsterChip info={info(name)} name={name} size={sizes.get(name)} compact />;
  /** 相手の行を押して、その相手との試合を開く */
  const opponentDetail = (table: string, name: string): RowDetail => {
    const key = `${table}:${name}`;
    const open = openRow === key;
    return {
      open,
      onToggle: () => setOpenRow(open ? null : key),
      id: `${baseId}-${table}-${encodeURIComponent(name)}`,
      srAction: '（この相手との試合を見る）',
      content: <OpponentMatches name={name} list={matchesWith(matches, name)} />,
    };
  };

  const frequent = opponentStats(matches).slice(0, 10);
  const maxFrequent = frequent[0]?.total ?? 0;
  const weak = weakAgainst(matches, WEAK_MIN_MATCHES).slice(0, 5);
  const parties = partyStats(matches, note.parties);
  const tags = lossTagStats(matches);
  const pairs = pairStats(matches).slice(0, 8);
  const trend = season === 'all' ? seasonStats(note.matches) : [];

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center gap-2 text-sm">
        <span className="font-bold">期間</span>
        <select className="field w-auto" value={season} onChange={(e) => onSeasonChange(e.target.value)}>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {seasonLabel(s)}シーズン{s === current ? '（今）' : ''}
            </option>
          ))}
          <option value="all">全期間</option>
        </select>
      </label>

      <dl className="grid grid-cols-3 gap-2 sm:max-w-lg">
        {[
          { label: '試合数', value: `${sum.total}` },
          { label: '勝ち／負け', value: `${sum.wins}／${sum.losses}` },
          { label: '勝率', value: formatRate(sum.winRate) },
        ].map((t) => (
          <div key={t.label} className="card px-3 py-2">
            <dt className="text-xs text-[var(--muted)]">{t.label}</dt>
            <dd className="text-xl font-bold tabular-nums">{t.value}</dd>
          </div>
        ))}
      </dl>

      {sum.total === 0 ? (
        <Section title="集計">
          {note.matches.length === 0 ? (
            <>
              <Empty>まだ記録がありません。「記録する」から対戦結果を入れてください。</Empty>
              <button type="button" className="btn btn-primary self-start" onClick={onGoToRecord}>
                記録する
              </button>
            </>
          ) : (
            <>
              <Empty>
                {season === current
                  ? `${seasonLabel(season)}シーズンの記録はまだありません（シーズンは毎月1日に切り替わります）。`
                  : 'この期間の記録はありません。'}
              </Empty>
              <div className="flex flex-wrap gap-2">
                {past && past !== season && (
                  <button type="button" className="btn btn-primary" onClick={() => onSeasonChange(past)}>
                    {past === previousMonth(current) ? '先月' : seasonLabel(past)}の戦績を見る
                  </button>
                )}
                <button type="button" className="btn btn-outline" onClick={() => onSeasonChange('all')}>
                  全期間を見る
                </button>
              </div>
            </>
          )}
        </Section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Section
            title={`苦手な相手（${WEAK_MIN_MATCHES}戦以上）`}
            note="当たった試合での自分の勝率が低い順。棒は勝率で、縦線が50%です。行を押すと、その相手との試合（理由・メモ）を見られます。"
          >
            {weak.length === 0 ? (
              <Empty>{WEAK_MIN_MATCHES}戦以上当たった相手がまだいません。</Empty>
            ) : (
              <ul className="flex flex-col gap-2">
                {weak.map((o) => {
                  const value = `${o.wins}勝${o.losses}敗 ${formatRate(o.winRate)}`;
                  return (
                    <Row
                      key={o.name}
                      head={chip(o.name)}
                      bar={<Bar value={o.winRate} mark50 decorative label={`${o.name}: 勝率${formatRate(o.winRate)}`} />}
                      value={value}
                      detail={opponentDetail('weak', o.name)}
                    />
                  );
                })}
              </ul>
            )}
          </Section>

          <Section
            title="よく当たる相手"
            note={`棒は当たった回数で、いちばん多い相手（${maxFrequent}戦）を満杯にした長さです。行を押すと、その相手との試合を見られます。`}
          >
            <ul className="flex flex-col gap-2">
              {frequent.map((o) => (
                <Row
                  key={o.name}
                  head={chip(o.name)}
                  bar={
                    <Bar
                      value={maxFrequent ? o.total / maxFrequent : 0}
                      decorative
                      label={`${o.name}: ${o.total}戦（勝率${formatRate(o.winRate)}）`}
                    />
                  }
                  value={
                    <>
                      {o.total}戦 <span className="text-[var(--muted)]">勝率</span> {formatRate(o.winRate)}
                    </>
                  }
                  detail={opponentDetail('frequent', o.name)}
                />
              ))}
            </ul>
          </Section>

          <Section title="構築ごとの勝率" note="棒は勝率で、縦線が50%です。">
            <ul className="flex flex-col gap-2">
              {parties.map((p) => (
                <Row
                  key={p.partyId ?? 'none'}
                  head={<span className="block truncate text-sm font-semibold">{p.name}</span>}
                  bar={<Bar value={p.winRate} mark50 label={`${p.name}: 勝率${formatRate(p.winRate)}`} />}
                  value={`${p.wins}勝${p.losses}敗 ${formatRate(p.winRate)}`}
                />
              ))}
            </ul>
          </Section>

          {trend.length > 1 && (
            <Section title="シーズンごとの勝率">
              <ul className="flex flex-col gap-2">
                {trend.map((s) => (
                  <Row
                    key={s.season}
                    head={<span className="text-sm">{seasonLabel(s.season)}</span>}
                    bar={<Bar value={s.winRate} mark50 label={`${seasonLabel(s.season)}: 勝率${formatRate(s.winRate)}`} />}
                    value={`${s.wins}勝${s.losses}敗 ${formatRate(s.winRate)}`}
                  />
                ))}
              </ul>
            </Section>
          )}

          <Section title="負けた理由" note="負けた試合に付けた理由の数です（1試合に複数付けられます）。棒は負けた試合のうちの割合です。">
            {tags.length === 0 ? (
              <Empty>理由を付けた負けはまだありません。</Empty>
            ) : (
              <ul className="flex flex-col gap-2">
                {tags.map((t) => (
                  <Row
                    key={t.tag}
                    head={<span className="text-sm">{t.tag}</span>}
                    bar={
                      <Bar
                        value={sum.losses ? t.count / sum.losses : 0}
                        label={`${t.tag}: 負け${sum.losses}試合のうち${t.count}試合`}
                      />
                    }
                    value={`${t.count}回`}
                  />
                ))}
              </ul>
            )}
          </Section>

          <Section title="一緒に使われやすい組み合わせ" note="相手のパーティに同時に入っていた回数（2回以上）。">
            {pairs.length === 0 ? (
              <Empty>2回以上同時に見た組み合わせはまだありません。</Empty>
            ) : (
              <ul className="flex flex-col gap-1.5 sm:max-w-xl">
                {pairs.map((p) => (
                  <li key={`${p.a}|${p.b}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {chip(p.a)}
                      <span aria-hidden className="text-[var(--muted)]">
                        ＋
                      </span>
                      {chip(p.b)}
                    </div>
                    <span className="whitespace-nowrap text-xs tabular-nums">{p.count}回</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}

/** "2027-01" → "2026-12" */
function previousMonth(season: string): string {
  const [y, m] = season.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
