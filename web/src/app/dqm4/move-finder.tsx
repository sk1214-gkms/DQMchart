'use client';
// DQM4 じてん: 特技を複数選んで、それを覚えるスキルを出す部品。
// 「特技からスキルを探す」（/dqm4/by-moves）と「対戦PTを組む」（/dqm4/build）で使う。
// - すべて（AND）: 選んだ特技を1つのスキルで全部覚えるもの
// - どれか（OR）: 1つでも覚えるもの（多く覚える順）
import { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import Link from 'next/link';
import { announce } from '@/lib/announce';
import { search, skillsByMoves } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { entryHref } from './views';

export type MoveMode = 'and' | 'or';

export function MoveFinder({
  dict,
  selected,
  mode,
  onChange,
  picked,
  onPick,
  pickFull = false,
}: {
  dict: Dq4Dictionary;
  selected: string[];
  mode: MoveMode;
  onChange: (moves: string[], mode: MoveMode) => void;
  /** 組み立ての画面で、使うと決めたスキル */
  picked?: string[];
  /** 渡すと、結果の行に「このスキルにする」を出す */
  onPick?: (skill: string) => void;
  /** これ以上スキルを選べない（3つ決まっている） */
  pickFull?: boolean;
}) {

  const [input, setInput] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  // スマホで特技を選んだあとは、一覧を畳んで結果をすぐ下に見せる（PC は横に並ぶので畳まない）
  const [listOpen, setListOpen] = useState(false);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const modeId = useId();
  const catId = useId();

  const all = useMemo(() => skillsByMoves(dict, selected, 'and'), [dict, selected]);
  const any = useMemo(() => skillsByMoves(dict, selected, 'or'), [dict, selected]);
  const results = mode === 'and' ? all : any;

  const update = (moves: string[], nextMode: MoveMode = mode) => onChange(moves, nextMode);
  const toggle = (name: string) => {
    const on = selected.includes(name);
    const next = on ? selected.filter((m) => m !== name) : [...selected, name];
    update(next);
    const n = skillsByMoves(dict, next, mode).length;
    announce(`${name}を${on ? '外しました' : '選びました'}。${next.length > 0 ? `スキルは${n}件です` : ''}`);
  };

  const query = input.trim();
  const collapsible = selected.length > 0 && !query;
  const listClass = collapsible && !listOpen ? 'hidden lg:flex' : 'flex';
  const choices = query
    ? search(dict, query, 'move', 40).hits.map((h) => h.name)
    : dict.data.moves.filter((m) => !cat || m.cat === cat).map((m) => m.name);
  const cats = [...new Set(dict.data.moves.map((m) => m.cat))];

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // 日本語入力の変換を決める Enter では選ばない
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const first = choices.find((c) => !selected.includes(c));
    if (e.key === 'Enter' && query && first) {
      e.preventDefault();
      toggle(first);
      setInput('');
    }
  };

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="flex flex-col gap-3">
        {selected.length > 0 && (
          <section aria-label="選んだ特技" className="flex flex-col gap-2">
            <ul className="flex flex-wrap gap-x-1.5 gap-y-2">
              {selected.map((m) => (
                <li key={m}>
                  <button type="button" className="btn btn-outline min-h-11 gap-1.5 px-3 text-sm" onClick={() => toggle(m)}>
                    {m}
                    <span aria-hidden>×</span>
                    <span className="sr-only">を外す</span>
                  </button>
                </li>
              ))}
              {selected.length > 1 && (
                <li>
                  <button type="button" className="btn btn-ghost text-sm" onClick={() => update([])}>
                    全部外す
                  </button>
                </li>
              )}
            </ul>
          </section>
        )}
        <div role="group" aria-labelledby={modeId} className="flex flex-wrap items-center gap-1.5">
          <span id={modeId} className="sr-only">
            探し方
          </span>
          {(
            [
              ['and', 'すべて（AND）', all.length],
              ['or', 'どれか（OR）', any.length],
            ] as const
          ).map(([m, label, n]) => (
            <button key={m} type="button" className="chip-toggle" aria-pressed={mode === m} onClick={() => update(selected, m)}>
              {label}
              {selected.length > 0 && <span className="ml-1 tabular-nums">{n}</span>}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            aria-label="特技を探して選ぶ"
            placeholder="特技を追加（例：べほま）"
            className="field w-full text-base"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
          />
          {collapsible && (
            <button
              type="button"
              className="btn btn-outline self-start text-sm lg:hidden"
              aria-expanded={listOpen}
              aria-controls={listId}
              onClick={() => setListOpen(!listOpen)}
            >
              {listOpen ? '一覧を閉じる' : '一覧から選ぶ'}
            </button>
          )}
          <div id={listId} className={`${listClass} flex-col gap-2`}>
            {!query && (
              <div role="group" aria-labelledby={catId} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                <span id={catId} className="mr-1 text-xs font-semibold text-[var(--muted)]">
                  分類
                </span>
                {[null, ...cats].map((c) => (
                  <button key={c ?? 'all'} type="button" className="chip-toggle" aria-pressed={cat === c} onClick={() => setCat(c)}>
                    {c ?? 'すべて'}
                  </button>
                ))}
              </div>
            )}
            {choices.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">「{query}」の特技は見つかりませんでした。</p>
            ) : (
              <ul
                aria-label="特技の候補"
                tabIndex={0}
                className="flex max-h-64 flex-wrap content-start gap-x-1.5 gap-y-2 overflow-y-auto overscroll-contain rounded-lg border border-[var(--border)] bg-white p-2 lg:max-h-96"
              >
                {choices.map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      className="chip-toggle"
                      aria-pressed={selected.includes(name)}
                      onClick={() => {
                        toggle(name);
                        if (query) {
                          setInput('');
                          inputRef.current?.focus();
                        }
                      }}
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <section aria-labelledby="move-finder-result" className="card flex flex-col gap-2">
        <h3 id="move-finder-result" className="text-base font-bold">
          {selected.length === 0 ? '覚えるスキル' : mode === 'and' ? 'すべて覚えるスキル' : 'どれか覚えるスキル'}
          {selected.length > 0 && <span className="ml-1 font-normal tabular-nums text-[var(--muted)]">{results.length}件</span>}
        </h3>
        {selected.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">特技を選ぶと、ここに出ます。2つ以上選ぶと「すべて」「どれか」で結果が変わります。</p>
        ) : results.length === 0 ? (
          <div className="flex flex-col items-start gap-2 text-sm">
            <p>選んだ{selected.length}つを、1つのスキルで全部覚えるものはありません。</p>
            {any.length > 0 && (
              <button type="button" className="btn btn-outline text-sm" onClick={() => update(selected, 'or')}>
                どれか覚えるスキルを見る（{any.length}件・多く覚える順）
              </button>
            )}
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {results.map(({ skill, hits }) => {
              const holders = dict.skillMonsters.get(skill.name) ?? [];
              return (
                <li key={skill.name} className="flex flex-col gap-1 py-2.5">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <Link href={entryHref('skill', skill.name)} className="locate-link font-semibold">
                      {skill.name}
                    </Link>
                    {selected.length > 1 && mode === 'or' && (
                      <span className="badge tabular-nums">
                        {hits.length}/{selected.length}
                      </span>
                    )}
                    {skill.max && <span className="text-xs tabular-nums text-[var(--muted)]">最大{skill.max}pt</span>}
                  </span>
                  <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
                    {hits.map((h) => (
                      <span key={h.name} className="whitespace-nowrap">
                        {h.name} <span className="font-bold tabular-nums">{h.pt}pt</span>
                      </span>
                    ))}
                  </span>
                  <span className="text-xs text-[var(--muted)]">
                    {holders.length > 0
                      ? `はじめから持つ：${holders.slice(0, 4).map((m) => m.name).join('・')}${holders.length > 4 ? ` ほか${holders.length - 4}体` : ''}`
                      : skill.shou
                        ? 'はじめから持つモンスターなし（証で覚える）'
                        : 'はじめから持つモンスターなし（配合・進化で作る）'}
                  </span>
                  {onPick && (
                    <button
                      type="button"
                      className="chip-toggle mt-1 self-start"
                      aria-pressed={picked?.includes(skill.name) ?? false}
                      disabled={pickFull && !picked?.includes(skill.name)}
                      onClick={() => onPick(skill.name)}
                    >
                      {picked?.includes(skill.name) ? '決めたスキル' : 'このスキルにする'}
                      <span className="sr-only">：{skill.name}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
