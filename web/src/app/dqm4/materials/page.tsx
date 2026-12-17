'use client';
// モンスター探検隊でもらえる素材。アクセサリー強化の素材を「素材から」「探検先から」の両方で引く。
import { useState } from 'react';
import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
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
  const expeditions = dict.data.expeditions ?? [];
  const q = normalizeForSearch(input);
  const hit = (s: string) => !q || normalizeForSearch(s).includes(q);
  const materials = [...new Set(expeditions.flatMap((e) => e.mats))].filter(hit);
  const places = expeditions.filter((e) => hit(e.place) || e.mats.some(hit));
  // その素材を使う特性（多い順に見たいのではなく、何に使うかが分かればよいので一覧の順のまま）
  const usedBy = (m: string) => dict.data.traits.filter((t) => t.acc?.mats.some(([name]) => name === m));
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="探検隊でもらえる素材" back={{ href: '/dqm4?k=trait', label: 'じてん' }}>
        <div role="group" aria-label="並べ方" className="seg">
          <button type="button" aria-pressed={by === 'material'} onClick={() => setBy('material')}>
            素材から
          </button>
          <button type="button" aria-pressed={by === 'place'} onClick={() => setBy('place')}>
            探検先から
          </button>
        </div>
      </PageHead>
      <input
        type="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="素材・探検先を絞り込む"
        placeholder="素材か探検先の名前"
        className="field w-full text-base lg:max-w-md"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {by === 'material' ? (
        <section aria-label="素材の一覧">
          <div aria-hidden className="hidden grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.3fr)] gap-x-6 border-b-2 border-[var(--foreground)] pb-1 text-xs text-[var(--muted)] lg:grid">
            <span>素材（{materials.length}）</span>
            <span>探検先</span>
            <span>付けられる特性</span>
          </div>
          <ul className="max-lg:border-t-2 max-lg:border-[var(--foreground)]">
            {materials.map((m) => (
              <li key={m} className="grid gap-x-6 gap-y-1 border-b border-[var(--border)] py-2 lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.3fr)]">
                <h2 className="font-bold">{m}</h2>
                <p className="text-sm">{materialPlaces(dict, m).map((e) => e.place).join('、')}</p>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                  <span className="sr-only">付けられる特性</span>
                  {usedBy(m).map((t) => (
                    <Link key={t.name} href={entryHref('trait', t.name)} className="locate-link inline-flex min-h-6 items-center">
                      {t.name}
                    </Link>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <ul className="grid lg:grid-cols-2 lg:gap-x-10">
          {places.map((e) => (
            <li key={e.place} className="flex flex-col gap-1.5 border-b border-[var(--border)] py-3">
              <h2 className="font-bold">
                {e.place}
                <span className="ml-2 text-xs font-normal text-[var(--muted)]">{e.region}</span>
              </h2>
              <p className="text-sm">
                {e.mats.map((m, i) => (
                  <span key={m}>
                    {i > 0 && '、'}
                    <span className={q && hit(m) ? 'marked' : ''}>{m}</span>
                  </span>
                ))}
              </p>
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
