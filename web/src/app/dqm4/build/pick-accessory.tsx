'use client';
// アクセサリーを決める: 種類・上がる能力・強化の回数・付ける特性（かんむりだけ、強化の回数まで）。
import { useState } from 'react';
import { STAT_KEYS, STAT_LABEL } from '@/lib/dqm4/build';
import type { BuildAccessory } from '@/lib/dqm4/build';
import { search } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { ACCESSORY_KINDS, accessoryBonus, accessoryLevel, accessoryName, accessoryTakesTraits } from '@/lib/dqm4/member';
import type { AccessoryKind } from '@/lib/dqm4/member';

const KINDS = Object.keys(ACCESSORY_KINDS) as AccessoryKind[];

export function PickAccessory({
  dict,
  value,
  onChange,
}: {
  dict: Dq4Dictionary;
  value: BuildAccessory | undefined;
  onChange: (next: BuildAccessory | undefined) => void;
}) {
  const [input, setInput] = useState('');
  const acc: BuildAccessory = value ?? { kind: 'crown', stats: ['hp'], traits: [] };
  const all = acc.stats.length === 6;
  const q = input.trim();
  const attachable = dict.data.traits.filter((t) => t.acc && !acc.traits.includes(t.name));
  const hits = q ? search(dict, q, 'trait', 60).hits.flatMap((h) => attachable.find((t) => t.name === h.name) ?? []) : attachable;
  const level = accessoryLevel(acc);
  const takesTraits = accessoryTakesTraits(acc.kind);
  const full = acc.traits.length >= level;
  const amount = Math.max(...accessoryBonus(acc));
  // 特性はかんむりだけ・強化の回数まで。種類や回数を変えて付けられなくなった特性は外す
  const withKind = (kind: AccessoryKind): BuildAccessory => ({ ...acc, kind, traits: accessoryTakesTraits(kind) ? acc.traits : [], level });
  const withLevel = (n: number): BuildAccessory => ({ ...acc, level: n, traits: acc.traits.slice(0, n) });

  const pickStat = (k: (typeof STAT_KEYS)[number]) => {
    const on = acc.stats.includes(k);
    // 上がる能力は1つか2つ。3つ目を押したら、最初に選んだほうと入れ替える
    const next = all ? [k] : on ? acc.stats.filter((x) => x !== k) : [...acc.stats.slice(-1), k];
    if (next.length > 0) onChange({ ...acc, stats: next });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="種類" className="seg">
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={Boolean(value) && acc.kind === k} onClick={() => onChange(withKind(k))}>
              {ACCESSORY_KINDS[k]}
            </button>
          ))}
        </div>
        {value && (
          <button type="button" className="min-h-11 text-sm underline underline-offset-3" onClick={() => onChange(undefined)}>
            着けない
          </button>
        )}
      </div>

      <div role="group" aria-label="上がる能力（2つまで、または全部）" className="flex flex-col gap-1.5">
        <span aria-hidden className="text-sm font-bold">
          上がる能力（2つまで）
        </span>
        <div className="seg grid! grid-cols-7 *:px-0!">
          {STAT_KEYS.map((k) => (
            <button key={k} type="button" aria-pressed={Boolean(value) && !all && acc.stats.includes(k)} onClick={() => pickStat(k)}>
              {STAT_LABEL[k]}
            </button>
          ))}
          <button type="button" aria-pressed={Boolean(value) && all} onClick={() => onChange({ ...acc, stats: [...STAT_KEYS] })}>
            全部
          </button>
        </div>
      </div>

      {value && (
        <div role="group" aria-label="強化" className="seg self-start">
          {[0, 1, 2].map((n) => (
            <button key={n} type="button" aria-pressed={level === n} onClick={() => onChange(withLevel(n))}>
              {n === 0 ? '強化なし' : `${n}段階`}
            </button>
          ))}
        </div>
      )}

      {value && (
        <p className="panel text-sm">
          <b>{accessoryName(acc)}</b>
          <span className="ml-3">
            {all ? '全部' : STAT_KEYS.filter((k) => acc.stats.includes(k)).map((k) => STAT_LABEL[k]).join('・')} ＋<b className="tabular-nums">{amount}</b>
            {!all && acc.stats.length > 1 && 'ずつ'}
          </span>
        </p>
      )}

      {value && !takesTraits && <p className="text-sm">特性を付けられるのは、かんむりだけです。</p>}

      {value && takesTraits && level === 0 && <p className="text-sm">特性は、強化した回数だけ付けられます。</p>}

      {value && takesTraits && level > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="rule-head">
            付ける特性（{acc.traits.length}/{level}）
          </h3>
          {acc.traits.length > 0 && (
            <ul aria-label="付けた特性" className="flex flex-wrap gap-2">
              {acc.traits.map((t) => (
                <li key={t}>
                  <button type="button" className="picked" onClick={() => onChange({ ...acc, traits: acc.traits.filter((x) => x !== t) })}>
                    {t}
                    <span aria-hidden>×</span>
                    <span className="sr-only">を外す</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!full && (
            <>
              <input
                type="search"
                autoComplete="off"
                spellCheck={false}
                aria-label="付ける特性を探す"
                placeholder="特性の名前"
                className="field w-full text-base lg:max-w-md"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <ul className="border-t-2 border-[var(--foreground)]">
                {hits.map((t) => (
                  <li key={t.name} className="border-b border-[var(--border)] [contain-intrinsic-size:auto_56px] [content-visibility:auto]">
                    <button
                      type="button"
                      className="grid min-h-11 w-full gap-x-4 py-2 text-left hover:bg-[var(--surface-hover)] lg:grid-cols-[12rem_minmax(0,1fr)_5rem]"
                      onClick={() => {
                        onChange({ ...acc, level, traits: [...acc.traits, t.name] });
                        setInput('');
                      }}
                    >
                      <b className="text-sm">{t.name}</b>
                      <span className="text-xs leading-relaxed">{t.sum}</span>
                      <span className="hidden text-right text-xs tabular-nums lg:block">{t.acc!.gold.toLocaleString('ja-JP')}G</span>
                    </button>
                  </li>
                ))}
              </ul>
              {hits.length === 0 && <p className="text-sm">「{q}」は付けられません。</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
