'use client';
// 行動順を調べる: 毎ラウンドの乱数を入れても、サポート役が必ずアタッカーより先に動けるか。
// 比べる2体の素早さと、倍率の幅は URL に残す（?a=先に動きたい側&b=後に動いてほしい側&min=&max=）。
// 実戦で見た行動順の記録だけは、ブラウザに残す。
import { Suspense, useId, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { announce } from '@/lib/announce';
import { BUILD_KEY, parseBuild } from '@/lib/dqm4/build';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { plannedCaps } from '@/lib/dqm4/lineage';
import {
  PIORA_RATE,
  RANGE_PRESETS,
  alwaysFirst,
  firstChance,
  fitsObservations,
  observedRatio,
  slowestLimit,
  speedToAlways,
} from '@/lib/dqm4/turn-order';
import type { Observation, SpeedRange } from '@/lib/dqm4/turn-order';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { DictionaryLoading, WithDictionary } from '../with-dictionary';

const SEEN_KEY = 'dqm4-turn-order-v1';
const num = (v: string | null, fallback: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
};
const fmt = (n: number) => n.toLocaleString('ja-JP', { maximumFractionDigits: 1 });

export default function SpeedPage() {
  // useSearchParams を使う部分は Suspense で包む（静的に描くページで必要）
  return (
    <Suspense fallback={<DictionaryLoading />}>
      <WithDictionary>{(dict) => <Body dict={dict} />}</WithDictionary>
    </Suspense>
  );
}

function parseSeen(json: string | null): Observation[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.filter((o): o is Observation => Number(o?.first) > 0 && Number(o?.second) > 0) : [];
  } catch {
    return [];
  }
}

function Body({ dict }: { dict: Dq4Dictionary }) {
  const params = useSearchParams();
  const a = num(params.get('a'), 0);
  const b = num(params.get('b'), 0);
  const range: SpeedRange = {
    min: num(params.get('min'), RANGE_PRESETS[0].range.min),
    max: num(params.get('max'), RANGE_PRESETS[0].range.max),
  };
  const [aPiora, setAPiora] = useState(false);
  const [bPiora, setBPiora] = useState(false);
  const rawBuild = useSyncExternalStore(
    (cb) => subscribeKey(BUILD_KEY, cb),
    () => getKey(BUILD_KEY),
    () => null,
  );
  // PT の素早さ: 決めた育て方（系統ボーナス・性格）で、＋値を最大まで上げたときの値
  const party = useMemo(
    () =>
      parseBuild(rawBuild, dict).members.map((m) => ({
        name: m.monster,
        size: m.size,
        speed: plannedCaps(dict.monsters.get(m.monster)!, m.size, m.raise)[4],
      })),
    [rawBuild, dict],
  );
  const rawSeen = useSyncExternalStore(
    (cb) => subscribeKey(SEEN_KEY, cb),
    () => getKey(SEEN_KEY),
    () => null,
  );
  const seen = useMemo(() => parseSeen(rawSeen), [rawSeen]);

  const update = (patch: Record<string, number>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) p.set(k, String(v));
    window.history.replaceState(null, '', `/dqm4/speed?${p}`);
  };

  const valid = range.min > 0 && range.max >= range.min;
  const ea = a * (aPiora ? PIORA_RATE : 1);
  const eb = b * (bPiora ? PIORA_RATE : 1);
  const ready = valid && a > 0 && b > 0;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/dqm4" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--action)]">
          <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
          DQM4 じてん
        </Link>
        <h1 className="text-lg font-bold">行動順を調べる</h1>
        <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
          毎ラウンドの乱数を入れても、サポート役が必ずアタッカーより先に動けるかを見ます。
        </p>
      </div>

      <section className="card flex flex-col gap-4" aria-labelledby="speed-pair">
        <h2 id="speed-pair" className="text-base font-bold">
          素早さを比べる
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Side
            title="先に動きたい（サポート役）"
            value={a}
            onChange={(v) => update({ a: v })}
            piora={aPiora}
            onPiora={setAPiora}
            party={party}
          />
          <Side
            title="後に動いてほしい（アタッカー）"
            value={b}
            onChange={(v) => update({ b: v })}
            piora={bPiora}
            onPiora={setBPiora}
            party={party}
          />
        </div>
        {party.length === 0 && (
          <p className="text-xs text-[var(--muted)]">
            <Link href="/dqm4/build" className="locate-link">
              対戦PTを組む
            </Link>
            で決めたモンスターは、ここで選ぶだけで素早さが入ります。
          </p>
        )}
        <RangePicker range={range} seen={seen} onChange={(r) => update({ min: r.min, max: r.max })} />
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="speed-result" aria-live="polite">
        <h2 id="speed-result" className="text-base font-bold">
          結果
        </h2>
        {!valid ? (
          <p className="text-sm">倍率は、最小を0より大きく、最大を最小以上にしてください。</p>
        ) : !ready ? (
          <p className="text-sm text-[var(--muted)]">両方の素早さを入れると出ます。</p>
        ) : (
          <Result a={ea} b={eb} range={range} bPiora={bPiora} aPiora={aPiora} />
        )}
      </section>

      <Recorder seen={seen} a={Math.round(ea)} b={Math.round(eb)} />
    </div>
  );
}

function Side({
  title,
  value,
  onChange,
  piora,
  onPiora,
  party,
}: {
  title: string;
  value: number;
  onChange: (v: number) => void;
  piora: boolean;
  onPiora: (v: boolean) => void;
  party: { name: string; size: string; speed: number }[];
}) {
  const id = useId();
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {title}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        className="field w-36 text-base"
        placeholder="素早さ"
        value={value || ''}
        onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
      />
      {party.length > 0 && (
        <div className="flex flex-wrap gap-x-1.5 gap-y-2">
          {party.map((m) => (
            <button
              key={m.name}
              type="button"
              className="chip-toggle"
              aria-pressed={value === m.speed}
              onClick={() => onChange(m.speed)}
            >
              {m.name}（{m.size}）<span className="ml-1 tabular-nums">{m.speed}</span>
            </button>
          ))}
        </div>
      )}
      <label className="inline-flex min-h-11 items-center gap-2 self-start text-sm">
        <input type="checkbox" className="h-5 w-5" checked={piora} onChange={(e) => onPiora(e.target.checked)} />
        ピオラがかかっている（{PIORA_RATE}倍）
      </label>
    </div>
  );
}

function RangePicker({
  range,
  seen,
  onChange,
}: {
  range: SpeedRange;
  seen: Observation[];
  onChange: (r: SpeedRange) => void;
}) {
  const id = useId();
  const [minText, setMinText] = useState(String(range.min));
  const [maxText, setMaxText] = useState(String(range.max));
  const apply = (min: string, max: string) => {
    setMinText(min);
    setMaxText(max);
    onChange({ min: Number(min) || 0, max: Number(max) || 0 });
  };
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2 border-t border-[var(--border)] pt-3">
      <p id={id} className="text-sm font-semibold">
        毎ラウンドの倍率
      </p>
      <div className="flex flex-wrap gap-x-1.5 gap-y-2">
        {RANGE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="chip-toggle"
            aria-pressed={range.min === p.range.min && range.max === p.range.max}
            onClick={() => apply(String(p.range.min), String(p.range.max))}
          >
            {p.label}
            <span className="ml-1 text-xs">{p.note}</span>
            {!fitsObservations(p.range, seen) && <span className="ml-1 text-xs font-bold">記録と合わない</span>}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <input
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          aria-label="最小の倍率"
          className="field w-24 text-base"
          value={minText}
          onChange={(e) => apply(e.target.value, maxText)}
        />
        〜
        <input
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          aria-label="最大の倍率"
          className="field w-24 text-base"
          value={maxText}
          onChange={(e) => apply(minText, e.target.value)}
        />
        倍
      </div>
      <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
        DQM4 の倍率は、どの説もまだ確かめられていません。下の「実戦で確かめる」で絞り込めます。
      </p>
    </div>
  );
}

function Result({ a, b, range, aPiora, bPiora }: { a: number; b: number; range: SpeedRange; aPiora: boolean; bPiora: boolean }) {
  const sure = alwaysFirst(a, b, range);
  const never = alwaysFirst(b, a, range);
  const chance = firstChance(a, b, range);
  const full = Math.max(a, b) * range.max;
  // 必要な値は、ピオラをかける前の素早さ（画面で入れる数字）で出す
  const need = speedToAlways(b, range, aPiora ? PIORA_RATE : 1);
  const limit = slowestLimit(a, range, bPiora ? PIORA_RATE : 1);
  const percent = chance > 0.999 && !sure ? '99.9%以上' : `${(chance * 100).toFixed(1)}%`;
  const bars = [
    { label: 'サポート役', v: a },
    { label: 'アタッカー', v: b },
  ];
  return (
    <>
      <p className="text-lg font-bold">
        {sure ? 'サポート役が必ず先に動けます' : never ? 'サポート役は必ず後になります' : `サポート役が先に動けるのは ${percent}`}
      </p>
      <div className="flex flex-col gap-2">
        {bars.map(({ label, v }) => (
          <div key={label} className="flex flex-col gap-0.5">
            <p className="flex justify-between text-xs tabular-nums">
              <span className="font-semibold">{label}</span>
              <span>
                {fmt(v * range.min)} 〜 {fmt(v * range.max)}
              </span>
            </p>
            <div aria-hidden className="relative h-3 rounded-full bg-[var(--surface-selected)]">
              <div
                className="absolute inset-y-0 rounded-full bg-[var(--action)]"
                style={{ left: `${((v * range.min) / full) * 100}%`, right: `${100 - ((v * range.max) / full) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <ul className="flex flex-col gap-1 text-sm tabular-nums">
        {!sure && (
          <li>
            必ず先に動くには、サポート役の素早さが <b>{fmt(need)}</b> 以上必要です。
          </li>
        )}
        <li>
          {sure ? 'アタッカーの素早さは' : 'または、アタッカーの素早さを'} <b>{fmt(limit)}</b> {sure ? 'まで上げても大丈夫です。' : '以下に抑えます。'}
        </li>
      </ul>
      <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
        倍率が幅の中で均等に、1体ずつ別々に決まるとしたときの計算です。「ラウンドの最初に攻撃する」「行動が最後になる」特技（しっぷうづき・アンカーナックルなど）は、素早さに関係なく順番が変わります。
      </p>
    </>
  );
}

/** 実戦で見た行動順を記録して、ありえない倍率を絞り込む */
function Recorder({ seen, a, b }: { seen: Observation[]; a: number; b: number }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const firstId = useId();
  const secondId = useId();
  const ratio = observedRatio(seen);
  const reversals = seen.filter((o) => o.second > o.first).length;
  const save = (list: Observation[]) => setKey(SEEN_KEY, JSON.stringify(list));
  const add = (o: Observation) => {
    if (!(o.first > 0 && o.second > 0)) return;
    save([...seen, o]);
    setFirst('');
    setSecond('');
    announce(`記録しました。全部で${seen.length + 1}回`);
  };
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="speed-check">
      <h2 id="speed-check" className="text-base font-bold">
        実戦で確かめる
      </h2>
      <p className="text-sm [word-break:auto-phrase]">
        同じラウンドで動いた2体の素早さを、動いた順に入れてください。遅いほうが先に動いた回があると、倍率の幅の下限がわかります。
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add({ first: Number(first), second: Number(second) });
        }}
      >
        <label htmlFor={firstId} className="flex flex-col gap-1 text-xs text-[var(--muted)]">
          先に動いたほう
          <input id={firstId} type="number" inputMode="numeric" min={1} className="field w-28 text-base" value={first} onChange={(e) => setFirst(e.target.value)} />
        </label>
        <label htmlFor={secondId} className="flex flex-col gap-1 text-xs text-[var(--muted)]">
          後に動いたほう
          <input id={secondId} type="number" inputMode="numeric" min={1} className="field w-28 text-base" value={second} onChange={(e) => setSecond(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!(Number(first) > 0 && Number(second) > 0)}>
          記録する
        </button>
      </form>
      {a > 0 && b > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-[var(--muted)]">上の2体（{a}と{b}）なら</span>
          <button type="button" className="btn btn-outline text-sm" onClick={() => add({ first: a, second: b })}>
            サポート役が先
          </button>
          <button type="button" className="btn btn-outline text-sm" onClick={() => add({ first: b, second: a })}>
            アタッカーが先
          </button>
        </div>
      )}
      {seen.length > 0 && (
        <>
          <p className="text-sm">
            記録 <b className="tabular-nums">{seen.length}</b>回、遅いほうが先に動いたのは <b className="tabular-nums">{reversals}</b>回。
            {ratio > 1
              ? `最大の倍率は、最小の倍率の${ratio.toFixed(2)}倍より大きいはずです。`
              : 'まだ逆転を見ていないので、幅は絞れていません。'}
          </p>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm text-[var(--action)]">記録を見る・消す</summary>
            <ul className="flex flex-col divide-y divide-[var(--border)]">
              {seen.map((o, i) => (
                <li key={i} className="flex items-center gap-3 py-1 text-sm tabular-nums">
                  <span className="flex-1">
                    {o.first} → {o.second}
                    {o.second > o.first && <span className="ml-2 text-xs font-bold">逆転</span>}
                  </span>
                  <button type="button" className="btn btn-ghost text-sm" onClick={() => save(seen.filter((_, j) => j !== i))}>
                    消す<span className="sr-only">：{o.first} → {o.second}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
