'use client';
// モンスターを選ぶ: 特性で絞り、ほかの特性とステータスを表で見比べて、行を押すと決まる。
// PC は並べ替えできる表。スマホも能力の列をそろえた表にし、見出しを画面の上に固定する。
import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { FamilyMark } from '@/components/MonsterBadges';
import { announce } from '@/lib/announce';
import { normalizeForSearch } from '@/lib/battle/monsters';
import { STAT_KEYS, STAT_LABEL, candidates, statValue, statsOf, usableTraits } from '@/lib/dqm4/build';
import type { BuildFind } from '@/lib/dqm4/build';
import { FAMILY_LABEL, search } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import type { Dq4Monster } from '@/lib/dqm4/types';
import { entryHref } from '../views';

const PAGE = 40;
const COLUMNS = [...STAT_KEYS, 'total'] as const;

export function PickMonster({
  dict,
  find,
  onFind,
  taken,
  canPick,
  onPick,
}: {
  dict: Dq4Dictionary;
  find: BuildFind;
  onFind: (patch: Partial<BuildFind>) => void;
  /** もう PT にいるモンスター（選べない） */
  taken: string[];
  /** そのサイズを入れる枠が空いているか */
  canPick: boolean;
  onPick: (name: string) => void;
}) {
  const { traits, size, sort, basis } = find;
  const [input, setInput] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const inputRef = useRef<HTMLInputElement>(null);
  const q = input.trim();
  const traitHits = q ? search(dict, q, 'trait', 8).hits.filter((h) => !traits.includes(h.name)) : [];
  const all = useMemo(() => candidates(dict, traits, size, sort, basis), [dict, traits, size, sort, basis]);
  // 打っている文字は、特性の候補を出すのと同時に、名前の絞り込みにも使う
  const key = normalizeForSearch(q);
  const named = key
    ? all.filter((m) => normalizeForSearch(m.name).includes(key) || normalizeForSearch(m.kana).includes(key))
    : all;
  const list = key && named.length === 0 ? all : named;

  const setTraits = (next: string[]) => {
    onFind({ traits: next });
    setInput('');
    setLimit(PAGE);
    announce(`${candidates(dict, next, size, sort, basis).length}体`);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            aria-label="特性かモンスターの名前で探す"
            placeholder="特性か名前で探す"
            className="field min-w-0 flex-1 text-base"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              // 日本語入力の変換を決める Enter では選ばない
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter' && traitHits[0]) {
                e.preventDefault();
                setTraits([...traits, traitHits[0].name]);
              }
            }}
          />
          <div role="group" aria-label="使うサイズ" className="seg shrink-0">
            {(['S', 'L'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={size === s}
                onClick={() => onFind({ size: s })}
              >
                {s}
                <span className="sr-only">サイズ</span>
              </button>
            ))}
          </div>
        </div>
        {traitHits.length > 0 && (
          <ul aria-label="特性の候補" className="flex flex-wrap gap-x-1.5 gap-y-2">
            {traitHits.map((h) => (
              <li key={h.name}>
                <button
                  type="button"
                  className="chip-toggle"
                  onClick={() => {
                    setTraits([...traits, h.name]);
                    inputRef.current?.focus();
                  }}
                >
                  {h.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {traits.length > 0 && (
          <ul aria-label="選んだ特性" className="flex flex-wrap gap-x-1.5 gap-y-2">
            {traits.map((t) => (
              <li key={t}>
                <button
                  type="button"
                  className="picked"
                  onClick={() => setTraits(traits.filter((x) => x !== t))}
                >
                  {t}
                  <span aria-hidden>×</span>
                  <span className="sr-only">を外す</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-sm">
        <p className="shrink-0">
          <b className="text-base tabular-nums">{list.length}</b>体
        </p>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="見る数字" className="seg shrink-0">
            {(['base', 'cap'] as const).map((b) => (
              <button key={b} type="button" aria-pressed={basis === b} onClick={() => onFind({ basis: b })}>
                {b === 'base' ? '基礎値' : '上限'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!canPick && (
        <p role="note" className="panel text-sm font-bold">
          {size}サイズの枠が足りません。
        </p>
      )}
      {list.length === 0 && (
        <p className="py-4 text-sm">
          該当なし{size === 'S' && '（L なら使えるモンスターがいるかもしれません）'}
        </p>
      )}

      {list.length > 0 && (
        <>
          {/* PC: 並べ替えできる表 */}
          <table className="hidden w-full text-sm lg:table">
            <thead className="sticky top-[var(--header-h)] z-10 bg-white shadow-[inset_0_-2px_0_var(--foreground)]">
              <tr className="text-xs">
                <th scope="col" className="py-2 text-left font-semibold">
                  モンスター
                </th>
                <th scope="col" className="py-2 text-left font-semibold">
                  特性（{size}）
                </th>
                {COLUMNS.map((k) => (
                  <th key={k} scope="col" aria-sort={sort === k ? 'descending' : undefined} className="p-0">
                    <button
                      type="button"
                      className={`min-h-11 w-full whitespace-nowrap px-1.5 text-right ${sort === k ? 'font-bold' : 'font-normal underline underline-offset-3'}`}
                      onClick={() => onFind({ sort: k })}
                    >
                      {STAT_LABEL[k]}
                      <span aria-hidden>{sort === k ? ' ▼' : ''}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {list.slice(0, limit).map((m) => {
                const v = statsOf(m, size, basis);
                const off = taken.includes(m.name) || !canPick;
                return (
                  <tr key={m.name} className={off ? 'opacity-50' : 'hover:bg-[var(--surface-selected)]'}>
                    <th scope="row" className="p-0 text-left font-normal">
                      <button
                        type="button"
                        disabled={off}
                        className="flex min-h-10 w-full items-center gap-2 whitespace-nowrap pr-3 text-left"
                        onClick={() => onPick(m.name)}
                      >
                        <FamilyMark familyId={m.fam} size="sm" label={FAMILY_LABEL[m.fam]} />
                        <span className="font-bold">{m.name}</span>
                        <span className="text-xs text-[var(--muted)]">{taken.includes(m.name) ? 'PTにいる' : m.rank}</span>
                      </button>
                    </th>
                    <td className="cursor-pointer py-1.5 pr-2 text-xs leading-relaxed" onClick={() => !off && onPick(m.name)}>
                      <TraitText monster={m} size={size} picked={traits} />
                    </td>
                    {COLUMNS.map((k) => (
                      <td
                        key={k}
                        className={`cursor-pointer px-1.5 text-right tabular-nums ${sort === k ? 'bg-[var(--surface-sunken)] font-bold' : ''}`}
                        onClick={() => !off && onPick(m.name)}
                      >
                        {statValue(v, k).toLocaleString('ja-JP')}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* スマホ: 見出しの能力を押すと並べ替え、行を押すと決まる。数字は見出しの列にそろえる */}
          <div className="lg:hidden">
            <div role="group" aria-label="並べ替え" className="sticky top-[var(--header-h)] z-10 grid grid-cols-[1.1fr_repeat(5,1fr)_1.2fr] border-b-2 border-[var(--foreground)] bg-white">
              {COLUMNS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={sort === k}
                  className={`min-h-11 whitespace-nowrap text-right text-xs ${sort === k ? 'font-bold' : 'underline underline-offset-3'}`}
                  onClick={() => onFind({ sort: k })}
                >
                  {STAT_LABEL[k]}
                  {sort === k && <span aria-hidden>▼</span>}
                </button>
              ))}
            </div>
            <ul className="lg:hidden">
              {list.slice(0, limit).map((m) => {
                const v = statsOf(m, size, basis);
                const off = taken.includes(m.name) || !canPick;
                return (
                  <li key={m.name} className={`relative border-b border-[var(--border)] [contain-intrinsic-size:auto_84px] [content-visibility:auto] ${off ? 'opacity-50' : ''}`}>
                    <button type="button" disabled={off} className="flex w-full flex-col gap-1 py-2 text-left active:bg-[var(--surface-selected)]" onClick={() => onPick(m.name)}>
                      <span className="flex w-full items-center gap-2 pr-12">
                        <FamilyMark familyId={m.fam} size="sm" label={FAMILY_LABEL[m.fam]} />
                        <span className="min-w-0 truncate font-bold">{m.name}</span>
                        <span className="shrink-0 text-xs">{taken.includes(m.name) ? 'PTにいる' : m.rank}</span>
                      </span>
                      <span className="text-xs leading-snug">
                        <TraitText monster={m} size={size} picked={traits} />
                      </span>
                      <span className="grid w-full grid-cols-[1.1fr_repeat(5,1fr)_1.2fr] text-right text-xs tabular-nums min-[370px]:text-sm">
                        {COLUMNS.map((k) => (
                          <span key={k} className={sort === k ? 'font-bold' : 'text-[var(--muted)]'}>
                            <span className="sr-only">{STAT_LABEL[k]}</span>
                            {statValue(v, k).toLocaleString('ja-JP')}
                          </span>
                        ))}
                      </span>
                    </button>
                    <Link
                      href={entryHref('monster', m.name)}
                      aria-label={`${m.name}をじてんで見る`}
                      className="absolute right-0 top-0 flex h-10 w-11 items-center justify-end text-xs underline underline-offset-3"
                    >
                      詳細
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
          {list.length > limit && (
            <button type="button" className="btn btn-outline" onClick={() => setLimit(limit + PAGE)}>
              残り{list.length - limit}体
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** 使える特性を1行の文字で（探している特性は太字） */
function TraitText({ monster, size, picked }: { monster: Dq4Monster; size: 'S' | 'L'; picked: string[] }) {
  return (
    <>
      {usableTraits(monster, size).map((t, i) => (
        <span key={`${t.name}-${t.lv}`}>
          {i > 0 && '、'}
          <span className={picked.includes(t.name) ? 'marked' : ''}>{t.name}</span>
        </span>
      ))}
    </>
  );
}
