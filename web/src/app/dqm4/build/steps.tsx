'use client';
// 「対戦PTを組む」の①（欲しい特性）と②（モンスターを比べる）。
import { useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { announce } from '@/lib/announce';
import { STAT_KEYS, STAT_LABEL, candidates, statValue, statsOf, usableTraits } from '@/lib/dqm4/build';
import type { BuildDraft, StatBasis, StatKey } from '@/lib/dqm4/build';
import { search, traitHoldersBySize } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import type { Dq4Monster } from '@/lib/dqm4/types';
import { MonsterChip, entryHref } from '../views';
import type { Go } from '../views';

const PAGE = 20;

/** ① 欲しい特性と、使うサイズ */
export function TraitStep({
  dict,
  draft,
  setDraft,
}: {
  dict: Dq4Dictionary;
  draft: BuildDraft;
  setDraft: (p: Partial<BuildDraft>) => void;
}) {
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const sizeId = useId();
  const query = input.trim();
  const hits = query ? search(dict, query, 'trait', 24).hits.map((h) => h.name) : [];
  const count = (traits: string[], size: 'S' | 'L') => candidates(dict, traits, size, 'total', 'base').length;
  const toggle = (name: string) => {
    const on = draft.traits.includes(name);
    const traits = on ? draft.traits.filter((t) => t !== name) : [...draft.traits, name];
    setDraft({ traits, monster: null });
    setInput('');
    inputRef.current?.focus();
    announce(
      `${name}を${on ? '外しました' : '選びました'}。${traits.length > 0 ? `${draft.size}サイズで${count(traits, draft.size)}体います` : ''}`,
    );
  };
  return (
    <>
      {draft.traits.length > 0 && (
        <ul className="flex flex-col gap-2">
          {draft.traits.map((name) => {
            const t = dict.traits.get(name);
            const bySkill = dict.traitSkills.get(name) ?? [];
            // モンスターで持たなくても付けられるなら知らせる（候補が広がるため）
            const others = [
              t?.acc && `アクセサリーにも付けられる（${t.acc.gold.toLocaleString('ja-JP')}G と素材）`,
              bySkill.length > 0 &&
                `スキルでも覚える（${bySkill
                  .slice(0, 3)
                  .map((u) => `${u.skill.name} ${u.pt}pt`)
                  .join('・')}${bySkill.length > 3 ? ' ほか' : ''}）`,
            ].filter(Boolean);
            return (
              <li key={name} className="flex flex-col items-start gap-1">
                <button type="button" className="btn btn-outline min-h-11 gap-1.5 px-3 text-sm" onClick={() => toggle(name)}>
                  {name}
                  <span aria-hidden>×</span>
                  <span className="sr-only">を外す</span>
                </button>
                {t?.sum && <span className="text-xs text-[var(--muted)]">{t.sum}</span>}
                {others.length > 0 && <span className="text-xs">{others.join('／')}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="特性を探して選ぶ"
        placeholder={draft.traits.length > 0 ? '特性を足して絞る' : '特性を探す（例：ねむりぶれいく）'}
        className="field w-full text-base lg:max-w-md"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          // 日本語入力の変換を決める Enter では選ばない
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          const first = hits.find((h) => !draft.traits.includes(h));
          if (e.key === 'Enter' && first) {
            e.preventDefault();
            toggle(first);
          }
        }}
      />
      {query && hits.length === 0 && (
        <p className="text-sm text-[var(--muted)]">「{query}」の特性は見つかりませんでした。</p>
      )}
      {hits.length > 0 && (
        <ul aria-label="特性の候補" className="flex flex-wrap gap-x-1.5 gap-y-2">
          {hits.map((name) => {
            const { both, largeOnly } = traitHoldersBySize(dict, name);
            return (
              <li key={name}>
                <button
                  type="button"
                  className="chip-toggle"
                  aria-pressed={draft.traits.includes(name)}
                  onClick={() => toggle(name)}
                >
                  {name}
                  <span className="ml-1 text-xs tabular-nums">{both.length + largeOnly.length}体</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div role="group" aria-labelledby={sizeId} className="flex flex-wrap items-center gap-1.5">
        <span id={sizeId} className="mr-1 text-xs text-[var(--muted)]">
          使うサイズ
        </span>
        {(['S', 'L'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className="chip-toggle"
            aria-pressed={draft.size === s}
            onClick={() => setDraft({ size: s })}
          >
            {s}（{s === 'S' ? '1枠' : '2枠'}）
            {draft.traits.length > 0 && <span className="ml-1 tabular-nums">{count(draft.traits, s)}体</span>}
          </button>
        ))}
      </div>
    </>
  );
}

/** ② 該当するモンスターを、ほかの特性とステータスごと並べて比べる */
export function CompareStep({
  dict,
  draft,
  go,
  onChoose,
}: {
  dict: Dq4Dictionary;
  draft: BuildDraft;
  go: Go;
  onChoose: (name: string) => void;
}) {
  const [sort, setSort] = useState<StatKey>('total');
  const [basis, setBasis] = useState<StatBasis>('base');
  const [limit, setLimit] = useState(PAGE);
  const sortId = useId();
  const basisId = useId();
  const { traits, size } = draft;
  const list = useMemo(() => candidates(dict, traits, size, sort, basis), [dict, traits, size, sort, basis]);
  if (traits.length === 0) {
    return <p className="text-sm text-[var(--muted)]">①で特性を選ぶと、持っているモンスターが並びます。</p>;
  }
  if (list.length === 0) {
    return (
      <p className="text-sm">
        {size}サイズで{traits.length > 1 ? '選んだ特性を全部使える' : 'この特性を使える'}モンスターはいません。
        {size === 'S' ? 'L サイズに切り替えるか、' : ''}特性を変えてみてください。
      </p>
    );
  }
  return (
    <>
      <div role="group" aria-labelledby={basisId} className="flex flex-wrap items-center gap-1.5">
        <span id={basisId} className="mr-1 text-xs text-[var(--muted)]">
          見る値
        </span>
        {(
          [
            ['base', '基礎値'],
            ['cap', `${size}サイズの上限`],
          ] as const
        ).map(([b, label]) => (
          <button key={b} type="button" className="chip-toggle" aria-pressed={basis === b} onClick={() => setBasis(b)}>
            {label}
          </button>
        ))}
      </div>
      <div role="group" aria-labelledby={sortId} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <span id={sortId} className="mr-1 text-xs text-[var(--muted)]">
          高い順
        </span>
        {(['total', ...STAT_KEYS] as const).map((k) => (
          <button key={k} type="button" className="chip-toggle" aria-pressed={sort === k} onClick={() => setSort(k)}>
            {STAT_LABEL[k]}
          </button>
        ))}
      </div>
      <p className="text-xs tabular-nums text-[var(--muted)]">{list.length}体</p>
      <ul className="grid gap-2 lg:grid-cols-2">
        {list.slice(0, limit).map((m) => (
          <li key={m.name} className="flex flex-col gap-2 rounded-lg border border-[var(--border)] p-3">
            <Candidate
              dict={dict}
              monster={m}
              draft={draft}
              basis={basis}
              sort={sort}
              go={go}
              action={
                <button type="button" className="btn btn-outline ml-auto shrink-0 px-3 text-sm" onClick={() => onChoose(m.name)}>
                  決める<span className="sr-only">：{m.name}</span>
                </button>
              }
            />
          </li>
        ))}
      </ul>
      {list.length > limit && (
        <button type="button" className="btn btn-ghost self-start text-sm" onClick={() => setLimit(limit + PAGE)}>
          もっと見る（あと{list.length - limit}体）
        </button>
      )}
    </>
  );
}

/** 候補の1体: 名前・そのサイズで使える特性（選んだものは太字）・ステータス */
export function Candidate({
  dict,
  monster,
  draft,
  basis,
  sort,
  go,
  action,
}: {
  dict: Dq4Dictionary;
  monster: Dq4Monster;
  draft: BuildDraft;
  basis: StatBasis;
  sort: StatKey | null;
  go: Go;
  /** 名前の行の右端に置くボタン */
  action?: ReactNode;
}) {
  const values = statsOf(monster, draft.size, basis);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <MonsterChip monster={monster} go={go} />
          {monster.skill && <span className="text-xs text-[var(--muted)]">スキル：{monster.skill}</span>}
        </span>
        {action}
      </div>
      <ul aria-label="使える特性" className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">
        {usableTraits(monster, draft.size).map((t) => (
          <li key={`${t.name}-${t.lv}`} className={draft.traits.includes(t.name) ? 'font-bold' : ''}>
            <Link href={entryHref('trait', t.name)} className="locate-link" title={dict.traits.get(t.name)?.sum}>
              {t.name}
            </Link>
            {t.lv > 0 && <span className="ml-0.5 text-xs font-normal text-[var(--muted)]">Lv.{t.lv}</span>}
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-4 gap-x-2 gap-y-1 tabular-nums sm:grid-cols-7">
        {([...STAT_KEYS, 'total'] as const).map((k) => (
          <div key={k} className={`rounded px-1.5 py-1 ${sort === k ? 'bg-[var(--surface-selected)]' : ''}`}>
            <dt className="text-xs text-[var(--muted)]">{STAT_LABEL[k]}</dt>
            <dd className={`text-sm ${sort === k ? 'font-bold' : ''}`}>{statValue(values, k).toLocaleString('ja-JP')}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
