'use client';
// モンスター探検隊でもらえる素材。アクセサリー強化の素材を「素材から」「探検先から」の両方で引く。
import { useId, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { normalizeForSearch } from '@/lib/battle/monsters';
import { materialPlaces } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { entryHref } from '../views';
import { WithDictionary } from '../with-dictionary';

export default function MaterialsPage() {
  return <WithDictionary>{(dict) => <Materials dict={dict} />}</WithDictionary>;
}

function Materials({ dict }: { dict: Dq4Dictionary }) {
  const [by, setBy] = useState<'material' | 'place'>('material');
  const [input, setInput] = useState('');
  const groupId = useId();
  const expeditions = dict.data.expeditions ?? [];
  const q = normalizeForSearch(input);
  const hit = (s: string) => !q || normalizeForSearch(s).includes(q);
  const materials = [...new Set(expeditions.flatMap((e) => e.mats))].filter(hit);
  const places = expeditions.filter((e) => hit(e.place) || e.mats.some(hit));
  // その素材を使う特性（多い順に見たいのではなく、何に使うかが分かればよいので一覧の順のまま）
  const usedBy = (m: string) => dict.data.traits.filter((t) => t.acc?.mats.some(([name]) => name === m));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/dqm4" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--action)]">
          <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
          DQM4 じてん
        </Link>
        <h1 className="text-lg font-bold">探検隊でもらえる素材</h1>
        <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
          アクセサリー強化に使う素材です。モンスター探検隊は追加DLC（マスターズ版・超マスターズ版には入っています）。
        </p>
      </div>
      <div role="group" aria-labelledby={groupId} className="flex gap-1.5">
        <span id={groupId} className="sr-only">
          並べ方
        </span>
        <button type="button" className="chip-toggle" aria-pressed={by === 'material'} onClick={() => setBy('material')}>
          素材から
        </button>
        <button type="button" className="chip-toggle" aria-pressed={by === 'place'} onClick={() => setBy('place')}>
          探検先から
        </button>
      </div>
      <input
        type="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="素材・探検先を絞り込む"
        placeholder="素材・探検先の名前（例：おりはるこん）"
        className="field w-full text-base lg:max-w-md"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {by === 'material' ? (
        <section className="card" aria-label="素材の一覧">
          <p className="text-xs tabular-nums text-[var(--muted)]">{materials.length}種</p>
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {materials.map((m) => (
              <li key={m} className="flex flex-col gap-1 py-2.5">
                <h2 className="text-sm font-bold">{m}</h2>
                <p className="text-sm">{materialPlaces(dict, m).map((e) => e.place).join('、')}</p>
                <p className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                  <span className="text-[var(--muted)]">付けられる特性</span>
                  {usedBy(m).map((t) => (
                    <Link key={t.name} href={entryHref('trait', t.name)} className="locate-link">
                      {t.name}
                    </Link>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {places.map((e) => (
            <li key={e.place} className="card flex flex-col gap-1.5">
              <h2 className="text-sm font-bold">
                {e.place}
                <span className="ml-2 text-xs font-normal text-[var(--muted)]">{e.region}</span>
              </h2>
              <ul className="flex flex-wrap gap-1.5">
                {e.mats.map((m) => (
                  <li key={m} className={`badge ${q && hit(m) ? 'badge-info' : ''}`}>
                    {m}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {(by === 'material' ? materials : places).length === 0 && (
        <p className="text-sm text-[var(--muted)]">「{input.trim()}」は見つかりませんでした。</p>
      )}
    </div>
  );
}
