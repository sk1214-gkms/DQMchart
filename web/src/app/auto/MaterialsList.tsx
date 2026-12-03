'use client';
// 「まず集める素材」。1行に1体（名前×数・入手方法）。
// 地は白、系統は丸いアイコン＋左端の帯で示す（系統色で塗りつぶさない）。
// 集めたものに印を付けられる。配合でも作れる素材は、図と同じく「配合で作る手順を開く」ができる。
import { FamilyMark, acquisitionLabel, familyColor, familyName } from '@/components/MonsterBadges';
import type { Monster, TitleData } from '@/lib/engine/types';

export type MaterialRow = { monster: Monster; count: number };

export function MaterialsList({
  data,
  materials,
  expandableIds,
  expandedHere,
  got,
  onCheck,
  onToggleExpand,
}: {
  data: TitleData;
  materials: MaterialRow[];
  /** 配合でも作れる（手順を開ける）素材 */
  expandableIds: Set<string>;
  /** 配合で作ることにした（開いた）素材 */
  expandedHere: Monster[];
  got: Set<string>;
  onCheck: (monsterId: string, on: boolean) => void;
  onToggleExpand: (monsterId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-1.5 lg:grid-cols-2">
        {materials.map(({ monster, count }) => {
          const done = got.has(monster.id);
          const inputId = `got-${monster.id}`;
          return (
            <li
              key={monster.id}
              className="flex items-start gap-2 rounded-lg border border-l-4 bg-white py-1.5 pl-2 pr-1.5 shadow-[var(--shadow-card)]"
              style={{ borderColor: 'var(--border)', borderLeftColor: familyColor(monster.familyId) }}
            >
              <label
                htmlFor={inputId}
                className="relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
              >
                <input
                  id={inputId}
                  type="checkbox"
                  className="h-5 w-5 cursor-pointer accent-[var(--action)]"
                  checked={done}
                  onChange={(e) => onCheck(monster.id, e.target.checked)}
                  aria-label={`${monster.name}を${count > 1 ? `${count}体` : ''}集めた`}
                />
              </label>
              <span className="mt-0.5">
                <FamilyMark familyId={monster.familyId} size="sm" />
              </span>
              <div className={`min-w-0 flex-1 py-0.5 ${done ? 'text-[var(--muted)]' : ''}`}>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-semibold">{monster.name}</span>
                  {/* 1体で足りるものには数を付けない（2体以上要るものだけが目に留まるように） */}
                  {count > 1 && <span className="badge font-bold tabular-nums">×{count}体</span>}
                  <span className="whitespace-nowrap text-xs text-[var(--muted)]">
                    {monster.rank}ランク・{familyName(data, monster.familyId)}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                  {monster.discontinued ? (
                    <span className="badge-ng">配信終了</span>
                  ) : (
                    <span className="badge">{acquisitionLabel(monster.acquisition)}</span>
                  )}
                  {monster.acquisitionDetail && (
                    <span className="text-[var(--muted)]">{monster.acquisitionDetail}</span>
                  )}
                </div>
                {expandableIds.has(monster.id) && (
                  <button
                    type="button"
                    data-focus-key={`expand-${monster.id}`}
                    onClick={() => onToggleExpand(monster.id)}
                    className="btn btn-ghost -ml-2 mt-0.5 px-2 text-sm"
                    aria-label={`${monster.name}：配合で作る手順を開く`}
                  >
                    配合で作る手順を開く
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {expandedHere.length > 0 && (
        <div className="rounded-lg border bg-white px-3 py-2" style={{ borderColor: 'var(--border)' }}>
          <h3 className="text-sm font-bold">配合で作ることにした素材</h3>
          <p className="text-xs text-[var(--muted)]">
            これらは集めずに配合で作ります。その材料が上の一覧に入っています。
          </p>
          <ul className="mt-1 flex flex-col">
            {expandedHere.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-2">
                <span className="font-semibold">{m.name}</span>
                <button
                  type="button"
                  data-focus-key={`collapse-${m.id}`}
                  onClick={() => onToggleExpand(m.id)}
                  className="btn btn-ghost px-2 text-sm"
                  aria-label={`${m.name}：配合をやめて直接入手に戻す`}
                >
                  直接入手に戻す
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
