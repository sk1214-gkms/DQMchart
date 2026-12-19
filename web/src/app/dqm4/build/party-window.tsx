'use client';
// PT の編成表: 4枠をいつも見せる。L サイズは2列ぶんの幅で出すので、残りの枠が見て分かる。
// 1体ごとに、系統の色の帯・名前・素早さ・スキル3枠を出す（PT の中身がここだけで分かる）。編集中の枠にはマーカーを引く。
import { FamilyIcon } from '@/components/FamilyIcon';
import { bandStyle } from '@/components/MonsterBadges';
import { MAX_SKILLS, PARTY_SLOTS, slotsOf } from '@/lib/dqm4/build';
import type { BuildState } from '@/lib/dqm4/build';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { memberStats } from '@/lib/dqm4/member';

export function PartyWindow({
  dict,
  state,
  onSelect,
}: {
  dict: Dq4Dictionary;
  state: BuildState;
  /** 枠を押した（members.length なら空いている枠） */
  onSelect: (index: number) => void;
}) {
  const { members, active } = state;
  const empty = PARTY_SLOTS - slotsOf(members);
  return (
    <section aria-label="PT">
      <ol className="party-frame">
        {members.map((m, i) => {
          const monster = dict.monsters.get(m.monster)!;
          const caps = memberStats(dict, m);
          return (
            <li key={m.monster} className={m.size === 'L' ? 'col-span-2' : ''}>
              <button type="button" aria-pressed={i === active} onClick={() => onSelect(i)} className="party-slot">
                <span className="flex h-7 w-full items-center justify-between px-1.5 text-xs font-bold" style={bandStyle(monster.fam)}>
                  <FamilyIcon familyId={monster.fam} className="h-4.5 w-4.5" />
                  {m.size}
                </span>
                <span className="flex w-full flex-1 flex-col gap-1 px-1 py-1.5 sm:px-1.5">
                  <span className="line-clamp-2 text-balance text-xs font-bold leading-tight tracking-[-0.03em] sm:text-base sm:tracking-normal">{m.monster}</span>
                  <span className="text-xs">
                    早さ<b className="ml-0.5 text-sm tabular-nums">{caps[4].toLocaleString('ja-JP')}</b>
                  </span>
                  <span className="mt-auto flex w-full flex-col border-t border-[var(--border)] pt-1 text-xs leading-[1.35]">
                    <span className="sr-only">スキル</span>
                    {Array.from({ length: MAX_SKILLS }, (_, k) => (
                      <span key={k} className="truncate">
                        {m.skills[k] ?? <span className="text-[var(--muted)]">―</span>}
                      </span>
                    ))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {Array.from({ length: empty }, (_, i) => (
          // 空きの先頭だけが押せる（前から順に埋まる）
          <li key={`empty-${i}`} aria-hidden={i > 0 || undefined}>
            {i === 0 ? (
              <button type="button" aria-pressed={active === members.length} onClick={() => onSelect(members.length)} className="party-slot items-center justify-center">
                <span className="text-xs text-[var(--muted)]">空き</span>
                <span className="text-sm font-bold underline underline-offset-3">入れる</span>
              </button>
            ) : (
              <span className="flex h-full items-center justify-center bg-[var(--surface-sunken)] text-xs text-[var(--muted)]">空き</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
