'use client';
// スキルを選ぶ: 特技の名前でもスキルの名前でも探せる。行を押すと空いている枠に入る。
// 特技を選ぶと、それを覚えるスキルに絞る。2つ以上選んだときだけ「全部／どれか」を出す。
import { useMemo, useRef, useState } from 'react';
import { announce } from '@/lib/announce';
import { sourceSummary } from '@/lib/dqm4/build';
import type { BuildFind } from '@/lib/dqm4/build';
import { search, skillsByMoves } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';

const PAGE = 40;

export function PickSkill({
  dict,
  find,
  onFind,
  picked,
  own,
  full,
  onPick,
}: {
  dict: Dq4Dictionary;
  find: Pick<BuildFind, 'moves' | 'mode'>;
  onFind: (patch: Partial<BuildFind>) => void;
  /** もう決めたスキル */
  picked: string[];
  /** このモンスターがはじめから持つスキル */
  own?: string;
  /** 3つ決まっていて、これ以上入らない */
  full: boolean;
  onPick: (skill: string) => void;
}) {
  const { moves, mode } = find;
  const [input, setInput] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const inputRef = useRef<HTMLInputElement>(null);
  const q = input.trim();
  const moveHits = q ? search(dict, q, 'move', 8).hits.filter((h) => h.score < 3 && !moves.includes(h.name)) : [];
  const rows = useMemo(() => {
    if (q) {
      return search(dict, q, 'skill', 60).hits.map((h) => ({ skill: dict.skills.get(h.name)!, hits: [] as { name: string; pt: number }[] }));
    }
    if (moves.length > 0) return skillsByMoves(dict, moves, mode);
    // 何も選んでいないときは、はじめから持つスキルを先頭に、全部を並べる
    return [...dict.data.skills]
      .sort((a, b) => Number(b.name === own) - Number(a.name === own))
      .map((skill) => ({ skill, hits: [] as { name: string; pt: number }[] }));
  }, [dict, q, moves, mode, own]);
  const counts = moves.length > 1 ? { and: skillsByMoves(dict, moves, 'and').length, or: skillsByMoves(dict, moves, 'or').length } : null;

  const setMoves = (next: string[]) => {
    // 全部覚えるものが無ければ、どれか覚えるものへ切り替えて、行き止まりにしない
    const and = skillsByMoves(dict, next, 'and').length;
    onFind({ moves: next, mode: next.length > 1 && and === 0 ? 'or' : next.length < 2 ? 'and' : mode });
    setInput('');
    setLimit(PAGE);
    announce(`スキルは${next.length > 0 ? and || skillsByMoves(dict, next, 'or').length : dict.data.skills.length}件`);
  };

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="特技かスキルの名前で探す"
        placeholder="特技かスキルの名前"
        className="field w-full text-base"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          // 日本語入力の変換を決める Enter では選ばない
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && moveHits[0]) {
            e.preventDefault();
            setMoves([...moves, moveHits[0].name]);
          }
        }}
      />
      {moveHits.length > 0 && (
        <ul aria-label="特技の候補" className="flex flex-wrap gap-x-1.5 gap-y-2">
          {moveHits.map((h) => (
            <li key={h.name}>
              <button
                type="button"
                className="chip-toggle"
                onClick={() => {
                  setMoves([...moves, h.name]);
                  inputRef.current?.focus();
                }}
              >
                {h.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {moves.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
          <ul aria-label="選んだ特技" className="contents">
            {moves.map((m) => (
              <li key={m}>
                <button
                  type="button"
                  className="picked"
                  onClick={() => setMoves(moves.filter((x) => x !== m))}
                >
                  {m}
                  <span aria-hidden>×</span>
                  <span className="sr-only">を外す</span>
                </button>
              </li>
            ))}
          </ul>
          {counts && (
            <div role="group" aria-label="探し方" className="seg">
              {(['and', 'or'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => onFind({ mode: m })}>
                  {m === 'and' ? '全部覚える' : 'どれか覚える'} <span className="tabular-nums">{counts[m]}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {full && <p className="panel text-sm">3枠とも埋まっています。</p>}

      <ul className="flex flex-col divide-y divide-[var(--border)] border-b border-t-2 border-b-[var(--border)] border-t-[var(--foreground)]">
        {rows.slice(0, limit).map(({ skill, hits }) => {
          const on = picked.includes(skill.name);
          const teaches = (skill.stages ?? []).filter((s) => s.type === 'move');
          return (
            <li key={skill.name} className="[contain-intrinsic-size:auto_72px] [content-visibility:auto]">
              <button
                type="button"
                aria-pressed={on}
                disabled={full && !on}
                className={`flex w-full flex-col gap-0.5 px-2 py-2.5 text-left transition-colors disabled:opacity-50 ${on ? 'bg-[var(--surface-selected)]' : 'hover:bg-[var(--surface-hover)]'}`}
                onClick={() => onPick(skill.name)}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="inline-flex items-baseline gap-2">
                    <span className="font-bold">{skill.name}</span>
                    {skill.name === own && <span className="badge">所持</span>}
                  </span>
                  {on ? (
                    <b className="text-xs">選択中</b>
                  ) : (
                    <span className="text-xs text-[var(--muted)]">{sourceSummary(dict, skill.name)}</span>
                  )}
                </span>
                <span className="text-xs leading-relaxed">
                  {hits.length > 0 ? (
                    <span className="text-sm">
                      {hits.map((h, i) => (
                        <span key={h.name}>
                          {i > 0 && '、'}
                          {h.name} <b className="tabular-nums">{h.pt}pt</b>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="line-clamp-1 text-[var(--muted)]">{teaches.map((t) => t.name).join('、') || '確認中'}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length === 0 && moveHits.length === 0 && <p className="text-sm">「{q}」は見つかりませんでした。</p>}
      {rows.length > limit && (
        <button type="button" className="btn btn-outline" onClick={() => setLimit(limit + PAGE)}>
          残り{rows.length - limit}件
        </button>
      )}
    </div>
  );
}
