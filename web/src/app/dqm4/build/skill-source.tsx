'use client';
// スキルの手に入れ方（持っているモンスター・スカウト・証・進化の作り方）。
// 進化で作るスキルは、材料のスキルの手に入れ方まで続けて見せる（1つずつ調べ直さなくて済むように）。
import Link from 'next/link';
import type { SkillSource } from '@/lib/dqm4/build';
import type { Dq4Monster } from '@/lib/dqm4/types';
import { MonsterChip, entryHref } from '../views';
import type { Go } from '../views';

function Monsters({ label, list, go }: { label: string; list: Dq4Monster[]; go: Go }) {
  if (list.length === 0) return null;
  const row = (items: Dq4Monster[]) => (
    <ul className="flex flex-wrap gap-x-1.5 gap-y-2">
      {items.map((m) => (
        <li key={m.name}>
          <MonsterChip monster={m} go={go} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold text-[var(--muted)]">
        {label} <span className="font-normal tabular-nums">{list.length}体</span>
      </p>
      {row(list.slice(0, 6))}
      {list.length > 6 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm text-[var(--action)]">あと{list.length - 6}体</summary>
          {row(list.slice(6))}
        </details>
      )}
    </div>
  );
}

export function SkillSourceView({ source, go, depth = 0 }: { source: SkillSource; go: Go; depth?: number }) {
  const { holders, scouts, ways, recipes, repeated } = source;
  const nothing = holders.length + scouts.length + ways.length + recipes.length === 0;
  return (
    <div className="flex flex-col gap-3">
      <Link
        href={entryHref('skill', source.skill)}
        className={`locate-link self-start font-semibold ${depth === 0 ? 'text-base' : 'text-sm'}`}
      >
        {source.skill}
      </Link>
      {repeated ? (
        <p className="text-xs text-[var(--muted)]">手に入れ方は上に出ています。</p>
      ) : nothing ? (
        <p className="text-sm text-[var(--muted)]">手に入れ方は、出典にまだ載っていません。</p>
      ) : (
        <>
          <Monsters label="はじめから持っている" list={holders} go={go} />
          <Monsters label="スカウトしたとき2つ目に持っていることがある" list={scouts} go={go} />
          {ways.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-sm">
              {ways.map((w, i) => (
                <li key={i}>
                  <span className="text-[var(--muted)]">{w.how}</span>
                  {w.at && <span className="ml-2 font-semibold">{w.at}</span>}
                  {w.note && <span className="ml-2 tabular-nums">{w.note}</span>}
                </li>
              ))}
            </ul>
          )}
          {recipes.map((r, i) => (
            <div key={i} className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[var(--muted)]">
                進化で作る：
                {r.from.length === 1
                  ? '次のスキルを最大まで振った親で配合する'
                  : r.need === r.from.length
                    ? `次の${r.from.length}つを、どちらも最大まで振った親で配合する`
                    : `次のうちどれか${r.need ?? '?'}つを、最大まで振った親で配合する`}
              </p>
              <ul className="flex flex-col gap-3 border-l-2 border-[var(--border)] pl-3">
                {r.from.map((f) => (
                  <li key={f.skill}>
                    <SkillSourceView source={f} go={go} depth={depth + 1} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
