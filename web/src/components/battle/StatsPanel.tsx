'use client';
// 戦績の集計。シーズン（毎月1日始まり）か全期間で絞って見る。
//
// グラフは割合を示す横棒だけにしている（量は1色、数値は必ず文字でも出す）。
// 試合数が少ない相手の勝率はぶれるので、苦手な相手は3戦以上に限る。
import type { ReactNode } from 'react';
import { MonsterChip } from '@/components/battle/MonsterChip';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster } from '@/lib/battle/monsters';
import {
  filterBySeason,
  formatRate,
  listSeasons,
  lossTagStats,
  opponentStats,
  pairStats,
  partyStats,
  seasonLabel,
  seasonOf,
  seasonStats,
  summarize,
  weakAgainst,
} from '@/lib/battle/stats';
import type { BattleNote } from '@/lib/battle/types';
import { useStoredValue } from '@/lib/useStoredValue';

const WEAK_MIN_MATCHES = 3;

/** 0〜1 の割合を横棒で示す。50% の位置に目安の線を引く */
function RateBar({ value, label, mark50 = false }: { value: number | null; label: string; mark50?: boolean }) {
  const pct = value === null ? 0 : Math.round(value * 100);
  return (
    <div
      className="relative h-2.5 w-full overflow-hidden rounded-full"
      style={{ background: '#e9edf5' }}
      role="img"
      aria-label={label}
      title={label}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${pct}%`, background: 'var(--brand-500)' }}
      />
      {mark50 && (
        <div
          aria-hidden
          className="absolute inset-y-0 left-1/2 w-0.5"
          style={{ background: 'var(--surface)' }}
        />
      )}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-bold">{title}</h2>
        {note && <p className="text-xs text-[var(--muted)]">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}

/**
 * 1行: 名前・横棒・数値。
 * 棒どうしを比べられるよう、どの行でも棒の長さ（100%の幅）を揃える。
 * スマホは「名前と数値」の下に全幅の棒、広い画面は列幅を固定した3列にする。
 */
function Row({ head, bar, value }: { head: ReactNode; bar: ReactNode; value: ReactNode }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[14rem_minmax(0,1fr)_9rem]">
      <div className="order-1 min-w-0">{head}</div>
      <div className="order-2 text-right text-xs tabular-nums text-[var(--foreground)] sm:order-3">{value}</div>
      <div className="order-3 col-span-2 sm:order-2 sm:col-span-1">{bar}</div>
    </li>
  );
}

export function StatsPanel({ note, seeds }: { note: BattleNote; seeds: SeedMonster[] }) {
  const current = seasonOf(new Date().toISOString());
  const seasons = Array.from(new Set([current, ...listSeasons(note.matches)]));
  const [stored, setSeason] = useStoredValue(
    'battle-season-v1',
    (v) => v === 'all' || seasons.includes(v),
  );
  const season = stored || current;

  const matches = filterBySeason(note.matches, season);
  const sum = summarize(matches);
  const info = (name: string) => lookupMonster(name, note.monsters, seeds);
  const chip = (name: string) => <MonsterChip info={info(name)} name={name} compact />;

  const frequent = opponentStats(matches).slice(0, 10);
  const weak = weakAgainst(matches, WEAK_MIN_MATCHES).slice(0, 5);
  const parties = partyStats(matches, note.parties);
  const tags = lossTagStats(matches);
  const pairs = pairStats(matches).slice(0, 8);
  const trend = season === 'all' ? seasonStats(note.matches) : [];

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center gap-2 text-sm">
        <span className="font-bold">期間</span>
        <select className="field w-auto" value={season} onChange={(e) => setSeason(e.target.value)}>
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
            <dt className="text-[11px] text-[var(--muted)]">{t.label}</dt>
            <dd className="text-xl font-bold tabular-nums">{t.value}</dd>
          </div>
        ))}
      </dl>

      {sum.total === 0 ? (
        <Section title="集計">
          <Empty>この期間の記録はまだありません。「記録する」から対戦結果を入れてください。</Empty>
        </Section>
      ) : (
        <>
          <Section
            title={`苦手な相手（${WEAK_MIN_MATCHES}戦以上）`}
            note="当たった試合での自分の勝率が低い順。棒の白い線が50%です。"
          >
            {weak.length === 0 ? (
              <Empty>{WEAK_MIN_MATCHES}戦以上当たった相手がまだいません。</Empty>
            ) : (
              <ul className="flex flex-col gap-2">
                {weak.map((o) => (
                  <Row
                    key={o.name}
                    head={chip(o.name)}
                    bar={<RateBar value={o.winRate} mark50 label={`${o.name}: 勝率${formatRate(o.winRate)}`} />}
                    value={`${o.wins}勝${o.losses}敗 ${formatRate(o.winRate)}`}
                  />
                ))}
              </ul>
            )}
          </Section>

          <Section title="よく当たる相手" note="棒はこの期間の全試合のうち、その相手がいた割合です。">
            <ul className="flex flex-col gap-2">
              {frequent.map((o) => (
                <Row
                  key={o.name}
                  head={chip(o.name)}
                  bar={
                    <RateBar
                      value={o.total / sum.total}
                      label={`${o.name}: ${o.total}戦（全体の${formatRate(o.total / sum.total)}）`}
                    />
                  }
                  value={
                    <>
                      {o.total}戦 <span className="text-[var(--muted)]">勝率</span> {formatRate(o.winRate)}
                    </>
                  }
                />
              ))}
            </ul>
          </Section>

          <Section title="構築ごとの勝率">
            <ul className="flex flex-col gap-2">
              {parties.map((p) => (
                <Row
                  key={p.partyId ?? 'none'}
                  head={<span className="block truncate text-sm font-semibold">{p.name}</span>}
                  bar={<RateBar value={p.winRate} mark50 label={`${p.name}: 勝率${formatRate(p.winRate)}`} />}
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
                    bar={<RateBar value={s.winRate} mark50 label={`${seasonLabel(s.season)}: 勝率${formatRate(s.winRate)}`} />}
                    value={`${s.wins}勝${s.losses}敗 ${formatRate(s.winRate)}`}
                  />
                ))}
              </ul>
            </Section>
          )}

          <Section title="負けた理由" note="負けた試合に付けた理由の数です（1試合に複数付けられます）。">
            {tags.length === 0 ? (
              <Empty>理由を付けた負けはまだありません。</Empty>
            ) : (
              <ul className="flex flex-col gap-2">
                {tags.map((t) => (
                  <Row
                    key={t.tag}
                    head={<span className="text-sm">{t.tag}</span>}
                    bar={
                      <RateBar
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
              <ul className="flex flex-col gap-1.5">
                {pairs.map((p) => (
                  <li key={`${p.a}|${p.b}`} className="flex flex-wrap items-center gap-1.5">
                    {chip(p.a)}
                    <span aria-hidden className="text-[var(--muted)]">＋</span>
                    {chip(p.b)}
                    <span className="ml-auto text-xs tabular-nums">{p.count}回</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
