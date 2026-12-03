'use client';
// モンスター名の入力。候補から選ぶか、新しい名前なら系統とサイズを1回だけ選んで登録する。
//
// 対戦の合間にスマホで素早く入れたいので、候補はキーボードを閉じなくても押せるボタンで出す。
// 完了キー（Enter）は「同じ名前があればそれ、無ければ先頭の候補」を選ぶ。
// 新しい名前の登録は「「◯◯」を新しく登録」を押したときだけにする（打ちかけで登録画面に飛ばないように）。
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { FamilyIcon } from '@/components/FamilyIcon';
import { familyColor, familyOnColor } from '@/components/MonsterBadges';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { announce } from '@/lib/announce';
import type { SeedMonster } from '@/lib/battle/monsters';
import { findExact, searchMonsters } from '@/lib/battle/monsters';
import type { MonsterEntry, MonsterSize } from '@/lib/battle/types';
import { FAMILY_IDS, FAMILY_NAMES } from '@/lib/battle/types';

export function MonsterInput({
  dict,
  seeds,
  onAdd,
  onSubmitEmpty,
  onTypingChange,
  exclude = [],
  disabled = false,
  placeholder = 'モンスター名（ひらがなでも可）',
  label,
  inputRef,
}: {
  dict: Record<string, MonsterEntry>;
  seeds: SeedMonster[];
  onAdd: (name: string, entry: MonsterEntry) => void;
  /** 何も打たずに完了キーを押したとき（次の操作へフォーカスを移すのに使う） */
  onSubmitEmpty?: () => void;
  /** 名前を打ち始めた・空に戻ったとき（打っている間は、ほかの選び方を隠すのに使う） */
  onTypingChange?: (typing: boolean) => void;
  /** すでに選んでいる名前（候補から除く） */
  exclude?: string[];
  disabled?: boolean;
  placeholder?: string;
  label: string;
  /** 親から入力欄へフォーカスを戻すとき用 */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const [query, setQuery] = useState('');
  // 系統が分からない新しい名前。系統を選ぶまで保留する
  const [pending, setPending] = useState<string | null>(null);
  const [size, setSize] = useState<MonsterSize>('S');
  const [hint, setHint] = useState('');
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  const pendingRef = useRef<HTMLParagraphElement>(null);
  // 系統を選んで登録したあと、作り直した入力欄へフォーカスを戻す
  const refocus = useRef(false);
  // 日本語入力の変換中か（変換中に候補を押したら、先に確定させてから入力欄を空にする）
  const composing = useRef(false);

  const trimmed = query.trim();
  const candidates = searchMonsters(trimmed, dict, seeds).filter((c) => !exclude.includes(c.name));
  const exact = trimmed ? findExact(trimmed, dict, seeds) : null;

  useEffect(() => {
    if (pending) pendingRef.current?.focus();
  }, [pending]);

  // 打ち終えて少ししたら、候補が何件あるかを読み上げる（打つたびには読まない。WCAG 4.1.3）
  const candidateCount = trimmed ? candidates.length : -1;
  useEffect(() => {
    if (candidateCount < 0 || pending) return;
    const t = window.setTimeout(() => {
      announce(candidateCount === 0 ? '候補はありません' : `候補は${candidateCount}件です`);
    }, 700);
    return () => window.clearTimeout(t);
  }, [trimmed, candidateCount, pending]);

  useEffect(() => {
    if (!refocus.current || pending) return;
    refocus.current = false;
    if (ref.current && !ref.current.disabled) ref.current.focus();
  });

  const changeQuery = (next: string) => {
    if (Boolean(next.trim()) !== Boolean(trimmed)) onTypingChange?.(Boolean(next.trim()));
    setQuery(next);
  };

  const reset = () => {
    changeQuery('');
    setPending(null);
    setSize('S');
    setHint('');
  };

  const pick = (name: string, entry: MonsterEntry) => {
    // 候補を押しても入力欄のフォーカスは外さない（MonsterChip の keepInputFocus）ので、
    // 変換中の文字が残らないよう、いったん外して確定させる
    if (composing.current && ref.current) {
      ref.current.blur();
      composing.current = false;
    }
    onAdd(name, entry);
    reset();
    // 押した操作の中でフォーカスを戻すと、スマホでもキーボードが開いたままになる
    refocus.current = true;
    ref.current?.focus();
  };

  const submitTyped = () => {
    if (!trimmed) {
      onSubmitEmpty?.();
      return;
    }
    if (exact && exclude.includes(exact.name)) {
      const msg = `「${exact.name}」はもう入っています。`;
      setHint(msg);
      announce(msg);
      return;
    }
    const target = exact ?? candidates[0];
    if (target) {
      pick(target.name, { familyId: target.familyId, size: target.size });
      return;
    }
    const msg = `「${trimmed}」は一覧にありません。新しく登録するときは「「${trimmed}」を新しく登録」を押してください。`;
    setHint(msg);
    announce(msg);
  };

  const cancelPending = () => {
    reset();
    refocus.current = true;
  };

  if (pending) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3" style={{ borderColor: 'var(--border)' }}>
        <p ref={pendingRef} tabIndex={-1} className="text-sm">
          <span className="font-bold">{pending}</span> は一覧に無い名前です。系統を選んでください（次からは候補に出ます）。
        </p>
        <div className="flex items-center gap-2 text-sm" role="group" aria-label="サイズ">
          <span className="text-[var(--muted)]">サイズ</span>
          {(['S', 'L'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSize(s)}
              aria-pressed={size === s}
              className="chip-toggle min-h-11 px-3"
            >
              {s}
              <span className="text-xs text-[var(--muted)]">{s === 'L' ? '（2枠）' : '（1枠）'}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FAMILY_IDS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => pick(pending, { familyId: f, size })}
              className="btn btn-outline justify-start px-2 text-sm"
            >
              <span
                className="family-chip h-6 w-6"
                style={{ background: familyColor(f), color: familyOnColor(f) }}
              >
                <FamilyIcon familyId={f} className="h-3.5 w-3.5" />
              </span>
              {FAMILY_NAMES[f]}
            </button>
          ))}
        </div>
        <button type="button" onClick={cancelPending} className="btn btn-outline self-start text-sm">
          やめる
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submitTyped();
        }}
      >
        <input
          ref={ref}
          className="field"
          value={query}
          onChange={(e) => {
            changeQuery(e.target.value);
            setHint('');
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={(e) => {
            // 空のときは「追加」が押せない（フォームが送られない）ので、ここで次の操作へ移す
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && !trimmed) {
              e.preventDefault();
              onSubmitEmpty?.();
            }
          }}
          placeholder={disabled ? '4枠埋まっています' : placeholder}
          aria-label={label}
          disabled={disabled}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-outline shrink-0" disabled={disabled || !trimmed}>
          追加
        </button>
      </form>
      {hint && (
        <p className="text-sm" style={{ color: 'var(--status-ng)' }}>
          {hint}
        </p>
      )}
      {trimmed && !disabled && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="候補">
          {candidates.map((c) => (
            <MonsterChip
              key={c.name}
              info={c}
              name={c.name}
              showRank
              keepInputFocus
              onClick={() => pick(c.name, { familyId: c.familyId, size: c.size })}
            />
          ))}
          {!exact && (
            <button
              type="button"
              onClick={() => setPending(trimmed)}
              className="btn btn-outline min-h-11 rounded-full border-dashed px-3 text-sm"
            >
              「{trimmed}」を新しく登録
            </button>
          )}
        </div>
      )}
    </div>
  );
}
