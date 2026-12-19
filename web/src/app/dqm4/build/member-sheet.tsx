'use client';
// 編成中の1体のシート: 決めたことを1か所で見て、押したところだけ選び直す。
// 左が項目名・右が中身の表（.sheet）にそろえ、数字とスキルの枠はいつも同じ位置に出す。
import Link from 'next/link';
import { MAX_SKILLS, STAT_KEYS, STAT_LABEL, skillSource, sourceSummary, usableTraits } from '@/lib/dqm4/build';
import type { BuildMember, BuildSize } from '@/lib/dqm4/build';
import { FAMILY_LABEL } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { accessoryName, memberStats } from '@/lib/dqm4/member';
import { entryHref } from '../views';
import type { Go } from '../views';
import { SkillSourceView } from './skill-source';

export type Panel = 'monster' | 'skill' | 'raise' | 'acc';

export function MemberSheet({
  dict,
  member,
  panel,
  canResize,
  onPanel,
  onSize,
  onRemoveSkill,
  onRemove,
  go,
}: {
  dict: Dq4Dictionary;
  member: BuildMember;
  panel: Panel | null;
  canResize: (size: BuildSize) => boolean;
  onPanel: (p: Panel) => void;
  onSize: (size: BuildSize) => void;
  onRemoveSkill: (skill: string) => void;
  onRemove: () => void;
  go: Go;
}) {
  const monster = dict.monsters.get(member.monster)!;
  const caps = memberStats(dict, member);
  const { main, sub, nature } = member.raise;
  return (
    <section aria-label={`${member.monster}の編成`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[var(--muted)]">
              {FAMILY_LABEL[monster.fam]}　{monster.rank}ランク
            </p>
            <h2 className="text-xl font-bold leading-tight">{member.monster}</h2>
          </div>
          <div role="group" aria-label="サイズ" className="seg shrink-0">
            {(['S', 'L'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={member.size === s} disabled={member.size !== s && !canResize(s)} onClick={() => onSize(s)}>
                {s}
                <span className="sr-only">サイズ</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 text-sm">
          <button type="button" className="min-h-8 underline underline-offset-3" onClick={() => onPanel('monster')}>
            入れ替える
          </button>
          <Link href={entryHref('monster', member.monster)} className="inline-flex min-h-8 items-center underline underline-offset-3">
            耐性と配合
          </Link>
          <button type="button" className="min-h-8 underline underline-offset-3" onClick={onRemove}>
            外す
          </button>
          {member.size === 'S' && !canResize('L') && <span className="inline-flex min-h-8 items-center text-xs text-[var(--muted)]">L はあと1枠必要</span>}
        </div>
      </div>

      <table className="stat-table">
        <caption className="sr-only">育てきったときの能力（スキルとアクセサリーの分も入る）</caption>
        <thead>
          <tr>
            {STAT_KEYS.map((k) => (
              <th key={k} scope="col">
                <span className={k === main || k === sub ? 'marked text-[var(--foreground)]' : ''}>{STAT_LABEL[k]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {caps.map((n, i) => (
              <td key={i} className="text-base font-bold">
                {n.toLocaleString('ja-JP')}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <div className="sheet">
        <div>
          <h3 className="sheet-label">育て方</h3>
          <button type="button" onClick={() => onPanel('raise')} aria-pressed={panel === 'raise'} className="sheet-value">
            {main ? (
              <span className="flex-1">
                <b>
                  {STAT_LABEL[main]}
                  {sub && `と${STAT_LABEL[sub]}`}
                </b>
                <span className="ml-3 text-sm">{nature}</span>
              </span>
            ) : (
              <span className="flex-1 text-[var(--muted)]">未定</span>
            )}
            <span className="text-sm underline underline-offset-3">{main ? '変える' : '決める'}</span>
          </button>
        </div>
        {/* ゲームと同じく3枠をいつも見せる */}
        {Array.from({ length: MAX_SKILLS }, (_, i) => {
          const s = member.skills[i];
          return (
            <div key={i}>
              <h3 className="sheet-label">スキル{i + 1}</h3>
              {s ? (
                <details className="group min-w-0">
                  <summary className="sheet-value before:hidden!">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <b>{s}</b>
                      <span className="text-xs text-[var(--muted)]">{monster.skill === s ? 'はじめから持っている' : sourceSummary(dict, s)}</span>
                    </span>
                    <span className="shrink-0 text-sm underline underline-offset-3 group-open:hidden">入手法</span>
                    <span className="hidden shrink-0 text-sm underline underline-offset-3 group-open:inline">閉じる</span>
                  </summary>
                  <div className="flex flex-col gap-3 px-2.5 pb-3">
                    <SkillSourceView source={skillSource(dict, s)} go={go} />
                    <button type="button" className="btn btn-outline self-start text-sm" onClick={() => onRemoveSkill(s)}>
                      {s}を外す
                    </button>
                  </div>
                </details>
              ) : (
                <button type="button" onClick={() => onPanel('skill')} aria-pressed={i === member.skills.length && panel === 'skill'} className="sheet-value">
                  <span className="flex-1 text-[var(--muted)]">空き</span>
                  <span className="text-sm underline underline-offset-3">
                    選ぶ<span className="sr-only">（スキル{i + 1}）</span>
                  </span>
                </button>
              )}
            </div>
          );
        })}
        <div>
          <h3 className="sheet-label">アクセ</h3>
          <button type="button" onClick={() => onPanel('acc')} aria-pressed={panel === 'acc'} className="sheet-value">
            {member.acc ? (
              <span className="flex min-w-0 flex-1 flex-col">
                <b>{accessoryName(member.acc)}</b>
                {member.acc.traits.length > 0 && <span className="text-xs text-[var(--muted)]">{member.acc.traits.join('、')}</span>}
              </span>
            ) : (
              <span className="flex-1 text-[var(--muted)]">なし</span>
            )}
            <span className="text-sm underline underline-offset-3">{member.acc ? '変える' : '選ぶ'}</span>
          </button>
        </div>
      </div>

      <div>
        <h3 className="rule-head">特性（{member.size}）</h3>
        <ul>
          {usableTraits(monster, member.size).map((t) => (
            <li key={`${t.name}-${t.lv}`} className="border-b border-[var(--border)] py-1.5 text-sm leading-snug">
              <Link href={entryHref('trait', t.name)} className="font-bold hover:underline">
                {t.name}
              </Link>
              {t.lv > 0 && <span className="ml-2 text-xs text-[var(--muted)]">Lv.{t.lv}</span>}
              <span className="block text-xs">{dict.traits.get(t.name)?.sum}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
