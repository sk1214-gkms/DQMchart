'use client';
// モンスター名の入力。候補から選ぶか、新しい名前なら系統とサイズを1回だけ選んで登録する。
//
// 対戦の合間にスマホで素早く入れたいので、候補はキーボードを閉じなくても押せるボタンで出す。
import { useState } from 'react';
import { FamilyIcon } from '@/components/FamilyIcon';
import { familyColor } from '@/components/MonsterBadges';
import { MonsterChip } from '@/components/battle/MonsterChip';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster, searchMonsters } from '@/lib/battle/monsters';
import type { MonsterEntry, MonsterSize } from '@/lib/battle/types';
import { FAMILY_IDS, FAMILY_NAMES } from '@/lib/battle/types';

export function MonsterInput({
  dict,
  seeds,
  onAdd,
  exclude = [],
  disabled = false,
  placeholder = 'モンスター名（ひらがなでも可）',
  label,
}: {
  dict: Record<string, MonsterEntry>;
  seeds: SeedMonster[];
  onAdd: (name: string, entry: MonsterEntry) => void;
  /** すでに選んでいる名前（候補から除く） */
  exclude?: string[];
  disabled?: boolean;
  placeholder?: string;
  label: string;
}) {
  const [query, setQuery] = useState('');
  // 系統が分からない新しい名前。系統を選ぶまで保留する
  const [pending, setPending] = useState<string | null>(null);
  const [size, setSize] = useState<MonsterSize>('S');

  const trimmed = query.trim();
  const candidates = searchMonsters(trimmed, dict, seeds).filter((c) => !exclude.includes(c.name));
  const exact = trimmed ? lookupMonster(trimmed, dict, seeds) : null;

  const reset = () => {
    setQuery('');
    setPending(null);
    setSize('S');
  };

  const pick = (name: string, entry: MonsterEntry) => {
    onAdd(name, entry);
    reset();
  };

  const submitTyped = () => {
    if (!trimmed || exclude.includes(trimmed)) return;
    if (exact) pick(exact.name, { familyId: exact.familyId, size: exact.size });
    else if (candidates.length === 1) {
      const c = candidates[0];
      pick(c.name, { familyId: c.familyId, size: c.size });
    } else setPending(trimmed);
  };

  if (pending) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3" style={{ borderColor: 'var(--border)' }}>
        <p className="text-sm">
          <span className="font-bold">{pending}</span> は初めての名前です。系統を選んでください（次からは自動で出ます）。
        </p>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[var(--muted)]">サイズ</span>
          {(['S', 'L'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSize(s)}
              aria-pressed={size === s}
              className={`btn min-w-14 px-3 ${size === s ? 'btn-primary' : 'btn-outline'}`}
            >
              {s}
              <span className="text-xs opacity-80">{s === 'L' ? '（2枠）' : '（1枠）'}</span>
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
                style={{ background: familyColor(f), color: '#ffffff' }}
              >
                <FamilyIcon familyId={f} className="h-3.5 w-3.5" />
              </span>
              {FAMILY_NAMES[f]}
            </button>
          ))}
        </div>
        <button type="button" onClick={reset} className="btn btn-outline self-start text-sm">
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
          className="field"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          disabled={disabled}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-outline shrink-0" disabled={disabled || !trimmed}>
          追加
        </button>
      </form>
      {trimmed && !disabled && (
        <div className="flex flex-wrap gap-1.5" aria-label="候補">
          {candidates.map((c) => (
            <MonsterChip
              key={c.name}
              info={c}
              name={c.name}
              onClick={() => pick(c.name, { familyId: c.familyId, size: c.size })}
            />
          ))}
          {!exact && !exclude.includes(trimmed) && (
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
