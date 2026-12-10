'use client';
// 直近の記録の一覧。行を押すと開いて、勝ち負け・負けた理由・メモを後から直せる（消すのもここ）。
// 保存の直後ならトーストでも直せるが、トーストが消えたあとや、あとで思い出したときのために置く。
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '@/components/Icon';
import { ResultBadge, formatPlayedAt, rankLabel } from '@/components/battle/MatchParts';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { announce } from '@/lib/announce';
import type { MonsterInfo } from '@/lib/battle/monsters';
import { removeMatch, updateMatch } from '@/lib/battle/store';
import type { BattleNote, BattleResult, MatchRecord } from '@/lib/battle/types';
import { LOSS_TAGS } from '@/lib/battle/types';

/** 一覧に出す試合の数（新しい順） */
const HISTORY_SIZE = 10;

/** 直した内容（勝ち負け・理由・メモ） */
export interface MatchEdit {
  result: BattleResult;
  tags: string[];
  memo: string;
}

function matchLabel(m: MatchRecord): string {
  return `${formatPlayedAt(m.playedAt)} の記録（${m.opponents.map((o) => o.name).join('・')}）`;
}

/** 並びは問わず、同じ理由がそろっているか */
function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((t) => b.includes(t));
}

function MatchEditor({
  match,
  id,
  onSave,
  onCancel,
  onDelete,
  onDirtyChange,
}: {
  match: MatchRecord;
  id: string;
  onSave: (edit: MatchEdit) => void;
  onCancel: () => void;
  onDelete: () => void;
  /** 保存前の直しかけがあるか（閉じるときに、捨ててよいか確かめるため） */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [result, setResult] = useState<BattleResult>(match.result);
  // 勝ちに切り替えても、負けに戻したときのために理由は覚えておく（保存するときに勝ちなら外す）
  const [tags, setTags] = useState<string[]>(match.tags);
  const [memo, setMemo] = useState(match.memo);
  const resultLabel = useId();
  const tagsLabel = useId();
  const memoId = useId();
  // 読み込んだ記録に、いまの候補に無い理由が付いていれば、それも外せるように並べる
  const tagChoices = [...LOSS_TAGS, ...match.tags.filter((t) => !(LOSS_TAGS as readonly string[]).includes(t))];

  const dirty =
    result !== match.result ||
    !sameTags(result === 'lose' ? tags : [], match.result === 'lose' ? match.tags : []) ||
    memo.trim() !== match.memo.trim();
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  // 閉じたら（保存・やめる・削除のどれでも）直しかけは無くなる
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    // 日本語入力の変換を Esc で取り消しただけのときは閉じない（メモを打っている途中で消えないように）
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    onCancel();
  };

  return (
    <div
      id={id}
      className="mb-2 flex flex-col gap-3 rounded-lg border p-3"
      style={{ borderColor: 'var(--border)' }}
      onKeyDown={onKeyDown}
    >
      <div className="flex flex-col gap-1">
        <span id={resultLabel} className="text-xs text-[var(--muted)]">
          勝ち負け
        </span>
        <div role="group" aria-labelledby={resultLabel} className="flex gap-2">
          {(['win', 'lose'] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={result === r}
              className="chip-toggle min-h-11 px-4"
              onClick={() => setResult(r)}
            >
              {r === 'win' ? '勝ち' : '負け'}
            </button>
          ))}
        </div>
      </div>
      {result === 'lose' && (
        <div className="flex flex-col gap-1">
          <span id={tagsLabel} className="text-xs text-[var(--muted)]">
            負けた理由
          </span>
          <div role="group" aria-labelledby={tagsLabel} className="flex flex-wrap gap-x-1.5 gap-y-2">
            {tagChoices.map((t) => {
              const on = tags.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  className="chip-toggle"
                  onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])}
                >
                  {t}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={memoId} className="text-xs text-[var(--muted)]">
          メモ
        </label>
        <textarea
          id={memoId}
          className="field min-h-20 py-2"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn-primary text-sm"
          onClick={() => onSave({ result, tags: result === 'lose' ? tags : [], memo: memo.trim() })}
        >
          保存する
        </button>
        <button type="button" className="btn btn-outline text-sm" onClick={onCancel}>
          やめる
        </button>
        <button
          type="button"
          className="btn btn-danger ml-auto px-3 text-sm"
          aria-label={`${matchLabel(match)}を削除`}
          onClick={onDelete}
        >
          削除
        </button>
      </div>
    </div>
  );
}

export function MatchHistory({
  note,
  info,
  commit,
  onEdited,
  onDeleted,
}: {
  note: BattleNote;
  info: (name: string) => MonsterInfo | null;
  commit: (next: BattleNote) => boolean;
  /** 直したあと（保存直後のトーストと同じ試合なら、トーストの側も合わせるため） */
  onEdited: (id: string, edit: MatchEdit) => void;
  onDeleted: (id: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const editorId = (id: string) => `${baseId}-edit-${id}`;
  // 開いている行に、保存前の直しかけがあるか。閉じる・別の行を開くときに、捨ててよいか確かめる
  const dirtyRef = useRef(false);
  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);
  const canDiscard = () => !dirtyRef.current || window.confirm('直しかけの内容があります。保存せずに閉じますか？');

  const history = [...note.matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, HISTORY_SIZE);
  const partyName = (id: string | null) => note.parties.find((p) => p.id === id)?.name;

  /** 描画が終わってから、行のボタン（消えて詰まったら、その位置に来た行・最後の行・見出し）へ */
  const focusRow = (target: string | number) => {
    requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-match-row]');
      const el =
        typeof target === 'string'
          ? listRef.current?.querySelector<HTMLElement>(`[data-match-row="${target}"]`)
          : rows && rows.length > 0
            ? rows[Math.min(target, rows.length - 1)]
            : null;
      (el ?? headingRef.current)?.focus();
    });
  };

  const close = (m: MatchRecord) => {
    setOpenId(null);
    focusRow(m.id);
  };

  /** やめる・Esc。直しかけがあれば、捨ててよいか確かめてから閉じる */
  const cancel = (m: MatchRecord) => {
    if (!canDiscard()) return;
    close(m);
  };

  const save = (m: MatchRecord, edit: MatchEdit) => {
    if (!commit(updateMatch(note, m.id, edit))) return;
    onEdited(m.id, edit);
    announce(
      `${matchLabel(m)}を直しました。${edit.result === 'win' ? '勝ち' : '負け'}${
        edit.tags.length > 0 ? `・理由：${edit.tags.join('・')}` : ''
      }`,
    );
    close(m);
  };

  const remove = (m: MatchRecord, index: number) => {
    if (!window.confirm(`${matchLabel(m)}を削除しますか？`)) return;
    if (!commit(removeMatch(note, m.id))) return;
    onDeleted(m.id);
    setOpenId(null);
    announce('記録を削除しました');
    focusRow(index);
  };

  return (
    <section className="card flex flex-col gap-2" aria-labelledby={`${baseId}-heading`}>
      <h2 id={`${baseId}-heading`} ref={headingRef} tabIndex={-1} className="text-base font-bold">
        直近の記録
      </h2>
      {history.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">まだ記録がありません。</p>
      ) : (
        <>
          <p className="text-xs text-[var(--muted)]">行を押すと、勝ち負け・理由・メモを直せます。</p>
          <ul ref={listRef} className="flex flex-col divide-y divide-[var(--border)]">
            {history.map((m, i) => {
              const open = openId === m.id;
              return (
                <li key={m.id} className="flex flex-col">
                  <button
                    type="button"
                    data-match-row={m.id}
                    aria-expanded={open}
                    aria-controls={open ? editorId(m.id) : undefined}
                    onClick={() => {
                      // 開いている行を閉じる・別の行を開くと、今の直しかけは消える
                      if (openId !== null && !canDiscard()) return;
                      setOpenId(open ? null : m.id);
                    }}
                    className="-mx-2 my-1 flex items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                        <ResultBadge result={m.result} />
                        <span className="tabular-nums">{formatPlayedAt(m.playedAt)}</span>
                        {m.rank && <span className="whitespace-nowrap">{rankLabel(m.rank)}</span>}
                        {partyName(m.partyId) && <span>構築: {partyName(m.partyId)}</span>}
                      </span>
                      <span className="flex flex-wrap gap-1">
                        {m.opponents.map((o) => (
                          <MonsterChip key={o.name} info={info(o.name)} name={o.name} size={o.size} compact />
                        ))}
                      </span>
                      {(m.tags.length > 0 || m.memo) && (
                        <span className="text-xs text-[var(--muted)]">
                          {m.tags.join('・')}
                          {m.tags.length > 0 && m.memo && ' ／ '}
                          {m.memo}
                        </span>
                      )}
                    </span>
                    <span className="flex min-h-6 shrink-0 items-center gap-0.5 text-sm font-medium text-[var(--action)]">
                      直す
                      <Icon
                        name="chevron-right"
                        className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`}
                      />
                    </span>
                  </button>
                  {open && (
                    <MatchEditor
                      match={m}
                      id={editorId(m.id)}
                      onSave={(edit) => save(m, edit)}
                      onCancel={() => cancel(m)}
                      onDelete={() => remove(m, i)}
                      onDirtyChange={setDirty}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
