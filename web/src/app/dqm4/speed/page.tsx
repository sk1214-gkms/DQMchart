'use client';
// 行動順: PT の全員を速い順に並べ、毎ラウンドの乱数を入れても順番が守られるかを、間に出す。
// 相手のモンスターなどは、行を足して比べられる。倍率の幅は未確認なので切り替えられ、実戦の記録で絞り込める。
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { FamilyMark, familyColor } from '@/components/MonsterBadges';
import { PageHead } from '@/components/PageHead';
import { announce } from '@/lib/announce';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { memberStats } from '@/lib/dqm4/member';
import {
  PIORA_RATE,
  RANGE_PRESETS,
  alwaysFirst,
  firstChance,
  fitsObservations,
  observedRatio,
  speedToAlways,
} from '@/lib/dqm4/turn-order';
import type { Observation, SpeedRange } from '@/lib/dqm4/turn-order';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { useBuild } from '../build/use-build';
import { WithDictionary } from '../with-dictionary';

const SEEN_KEY = 'dqm4-turn-order-v1';
const fmt = (n: number) => Math.round(n).toLocaleString('ja-JP');

interface Row {
  id: string;
  name: string;
  fam?: string;
  size?: string;
  speed: number;
  piora: boolean;
  /** 足した行（消せる） */
  extra?: boolean;
}

export default function SpeedPage() {
  return <WithDictionary>{(dict) => <Speed dict={dict} />}</WithDictionary>;
}

function parseSeen(json: string | null): Observation[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.filter((o): o is Observation => Number(o?.first) > 0 && Number(o?.second) > 0) : [];
  } catch {
    return [];
  }
}

function Speed({ dict }: { dict: Dq4Dictionary }) {
  const [{ members }] = useBuild(dict);
  const [range, setRange] = useState<SpeedRange>(RANGE_PRESETS[0].range);
  // 画面で書き換えた素早さ・ピオラ（行の id ごと）と、足した行
  const [edits, setEdits] = useState<Record<string, { speed?: number; piora?: boolean }>>({});
  const [extras, setExtras] = useState<{ id: string; name: string }[]>([]);
  const rawSeen = useSyncExternalStore(
    (cb) => subscribeKey(SEEN_KEY, cb),
    () => getKey(SEEN_KEY),
    () => null,
  );
  const seen = useMemo(() => parseSeen(rawSeen), [rawSeen]);

  const rows: Row[] = [
    ...members.map((m) => {
      const monster = dict.monsters.get(m.monster)!;
      return {
        id: m.monster,
        name: m.monster,
        fam: monster.fam,
        size: m.size,
        // 決めた育て方で＋値を最大まで上げ、スキルとアクセサリーの分を足した値
        speed: edits[m.monster]?.speed ?? memberStats(dict, m)[4],
        piora: edits[m.monster]?.piora ?? false,
      };
    }),
    ...extras.map((x) => ({ ...x, speed: edits[x.id]?.speed ?? 0, piora: edits[x.id]?.piora ?? false, extra: true })),
  ];
  const effective = (r: Row) => r.speed * (r.piora ? PIORA_RATE : 1);
  const order = [...rows].sort((a, b) => effective(b) - effective(a));
  const top = Math.max(1, ...order.map((r) => effective(r) * range.max));
  const edit = (id: string, patch: { speed?: number; piora?: boolean }) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
  const add = () => setExtras((x) => [...x, { id: `x${Date.now()}`, name: `相手${x.length + 1}` }]);

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="行動順">
        <div role="group" aria-label="毎ラウンドの倍率" className="seg">
          {RANGE_PRESETS.map((p) => {
            const on = range.min === p.range.min && range.max === p.range.max;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => setRange(p.range)}
              >
                {p.label}
                {!fitsObservations(p.range, seen) && <span className="ml-1 text-xs">（記録と合わない）</span>}
              </button>
            );
          })}
        </div>
      </PageHead>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {order.length === 0 ? (
          <div className="panel flex flex-col items-start gap-3">
            <p>PT が空です。</p>
            <Link href="/dqm4/build" className="btn btn-primary">
              PTを組む
            </Link>
          </div>
        ) : (
          <ol className="flex flex-col border-t-2 border-[var(--foreground)]" aria-label="速い順">
            {order.map((r, i) => {
              const v = effective(r);
              const below = order[i + 1];
              return (
                <li key={r.id} className="flex flex-col">
                  <div className="flex flex-col gap-1.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <span aria-hidden className="w-5 shrink-0 text-center text-lg font-bold tabular-nums">{i + 1}</span>
                      {r.fam ? <FamilyMark familyId={r.fam} size="md" /> : <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center bg-[var(--foreground)] text-sm font-bold text-white">敵</span>}
                      <span className="min-w-0 flex-1 font-bold leading-snug">
                        {r.name}
                        {r.size && <span className="ml-1 text-xs font-normal text-[var(--muted)]">{r.size}</span>}
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={`${r.name}の素早さ`}
                        className="field w-20 shrink-0 text-right text-lg font-bold tabular-nums sm:w-24"
                        placeholder="素早さ"
                        value={r.speed || ''}
                        onChange={(e) => edit(r.id, { speed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                      />
                      {r.extra && (
                        <button type="button" aria-label={`${r.name}を消す`} className="grid h-11 w-9 shrink-0 place-items-center text-lg" onClick={() => setExtras((x) => x.filter((y) => y.id !== r.id))}>
                          ×
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pl-7 text-xs tabular-nums">
                      <span className="w-8 text-right">{fmt(v * range.min)}</span>
                      <span aria-hidden className="relative h-2.5 flex-1 bg-[var(--surface-sunken)]">
                        <span
                          className="absolute inset-y-0"
                          style={{ background: r.fam ? familyColor(r.fam) : 'var(--foreground)', left: `${((v * range.min) / top) * 100}%`, right: `${100 - ((v * range.max) / top) * 100}%` }}
                        />
                      </span>
                      <span className="sr-only">から</span>
                      <span className="w-8">{fmt(v * range.max)}</span>
                      <button type="button" className="chip-toggle ml-2 shrink-0" aria-pressed={r.piora} onClick={() => edit(r.id, { piora: !r.piora })}>
                        ピオラ
                        <span className="sr-only">：{r.name}</span>
                      </button>
                    </div>
                  </div>
                  {below && r.speed > 0 && below.speed > 0 && <Verdict upper={r} a={v} b={effective(below)} range={range} />}
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-outline" onClick={add}>
            相手を足す
          </button>
          <p className="text-xs text-[var(--muted)]">倍率は未確定</p>
        </div>

        <Recorder seen={seen} />
      </div>
    </div>
  );
}

/** 上の行が、下の行より先に動けるか */
function Verdict({ upper, a, b, range }: { upper: Row; a: number; b: number; range: SpeedRange }) {
  const sure = alwaysFirst(a, b, range);
  const p = firstChance(a, b, range) * 100;
  const need = speedToAlways(b, range, upper.piora ? PIORA_RATE : 1);
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 border-y border-[var(--border)] bg-[var(--surface-sunken)] px-2 py-1.5 pl-7 text-sm">
      {sure ? (
        <b>必ず上が先</b>
      ) : (
        <>
          <b className="tabular-nums">{p > 99.9 ? '99.9%以上' : `${p.toFixed(0)}%`}で上が先</b>
          <span className="text-xs tabular-nums">
            確実にするには素早さ{fmt(need)}（あと{fmt(need - upper.speed)}）
          </span>
        </>
      )}
    </p>
  );
}

/** 実戦で見た行動順を記録して、ありえない倍率を絞り込む */
function Recorder({ seen }: { seen: Observation[] }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const firstId = useId();
  const secondId = useId();
  const ratio = observedRatio(seen);
  const save = (list: Observation[]) => setKey(SEEN_KEY, JSON.stringify(list));
  return (
    <details className="panel py-1">
      <summary className="flex min-h-11 items-center font-bold">行動順の記録から倍率を絞る</summary>
      <div className="flex flex-col gap-3 pb-3 pt-1">
        <p className="text-sm">同じラウンドで動いた2体の素早さを、動いた順に入れる。</p>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save([...seen, { first: Number(first), second: Number(second) }]);
            setFirst('');
            setSecond('');
            announce(`記録しました。全部で${seen.length + 1}回`);
          }}
        >
          <label htmlFor={firstId} className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
            先に動いたほう
            <input id={firstId} type="number" inputMode="numeric" min={1} className="field w-full text-base" value={first} onChange={(e) => setFirst(e.target.value)} />
          </label>
          <label htmlFor={secondId} className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
            後に動いたほう
            <input id={secondId} type="number" inputMode="numeric" min={1} className="field w-full text-base" value={second} onChange={(e) => setSecond(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary shrink-0" disabled={!(Number(first) > 0 && Number(second) > 0)}>
            記録
          </button>
        </form>
        {seen.length > 0 && (
          <>
            <p className="text-sm">
              記録 <b className="tabular-nums">{seen.length}</b>回。
              {ratio > 1 ? `最大の倍率は、最小の倍率の${ratio.toFixed(2)}倍より大きいはずです。` : 'まだ逆転がないので、絞れていません。'}
            </p>
            <ul className="flex flex-col divide-y divide-[var(--border)]">
              {seen.map((o, i) => (
                <li key={i} className="flex items-center gap-3 text-sm tabular-nums">
                  <span className="flex-1">
                    {o.first} → {o.second}
                    {o.second > o.first && <b className="ml-2 text-xs">逆転</b>}
                  </span>
                  <button type="button" className="btn btn-ghost text-sm" onClick={() => save(seen.filter((_, j) => j !== i))}>
                    消す<span className="sr-only">：{o.first} → {o.second}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
