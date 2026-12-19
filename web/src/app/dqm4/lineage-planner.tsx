'use client';
// 育て方（系統ボーナス）: 上げたい能力を選ぶと、仕上がりの数字・親にする系統・使える種族が出る。
// 「本人 × もう1体」で本人を作る系図を前提にする（本人を親にすれば、相手が何でも子の候補に本人が入る）。
// 単独の画面（/dqm4/lineage）と「PTを組む」（/dqm4/build）の両方で使う。
import { useId, useState } from 'react';
import Link from 'next/link';
import { FamilyMark } from '@/components/MonsterBadges';
import { STAT_KEYS, STAT_LABEL } from '@/lib/dqm4/build';
import type { BuildRaise, BuildSize } from '@/lib/dqm4/build';
import { FAMILY_LABEL, RANK_ORDER } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { NATURES, PLUS_MAX, lineagePlans, statCaps } from '@/lib/dqm4/lineage';
import type { Dq4Monster } from '@/lib/dqm4/types';
import { entryHref } from './views';

function FamilyName({ fam }: { fam: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <FamilyMark familyId={fam} size="xs" />
      {FAMILY_LABEL[fam]}
    </span>
  );
}

export function LineagePlanner({
  dict,
  monster,
  size,
  value,
  onChange,
  wantedSkills = [],
}: {
  dict: Dq4Dictionary;
  monster: Dq4Monster;
  size: BuildSize;
  value: BuildRaise;
  onChange: (next: BuildRaise) => void;
  /** 欲しいスキル。これをはじめから持つ種族を先に出す（親のスキルは子に渡せるため） */
  wantedSkills?: string[];
}) {
  const { main, sub, nature } = value;
  const maxPlus = PLUS_MAX[monster.rank] ?? 0;
  const [plus, setPlus] = useState(maxPlus);
  const [picked, setPicked] = useState<string | null>(null);
  const mainId = useId();
  const subId = useId();
  const natureId = useId();
  const plusId = useId();

  const plans = main ? lineagePlans(monster.fam, main, sub) : [];
  const plan = plans.find((p) => p.partner === picked) ?? plans[0];
  const zero = statCaps(monster, { size, points: [0, 0, 0, 0, 0, 0], plus, nature: 'まじめ' });
  const caps = statCaps(monster, { size, points: plan?.points ?? [0, 0, 0, 0, 0, 0], plus, nature });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div role="group" aria-labelledby={mainId} className="flex flex-col gap-1.5">
          <span id={mainId} className="text-sm font-bold">
            上げたい能力
          </span>
          <div className="seg grid! grid-cols-6 *:px-0!">
            {STAT_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={main === k}
                
                onClick={() => {
                  setPicked(null);
                  onChange({ ...value, main: main === k ? null : k, sub: sub === k ? null : sub });
                }}
              >
                {STAT_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
        {main && (
          <div role="group" aria-labelledby={subId} className="flex flex-col gap-1.5">
            <span id={subId} className="text-sm font-bold">
              その次
            </span>
            <div className="seg grid! grid-cols-6 *:px-0!">
              {STAT_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={sub === k}
                  disabled={k === main}
                  
                  onClick={() => {
                    setPicked(null);
                    onChange({ ...value, sub: sub === k ? null : k });
                  }}
                >
                  {STAT_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex gap-2">
          <label htmlFor={natureId} className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-bold">
            性格
            <select
              id={natureId}
              className="field w-full text-base font-normal"
              value={nature}
              onChange={(e) => onChange({ ...value, nature: e.target.value })}
            >
              {NATURES.map((n) => (
                <option key={n.name} value={n.name}>
                  {n.name}
                  {n.mod.some(Boolean) &&
                    `（${n.mod
                      .map((v, i) => (v ? `${STAT_LABEL[STAT_KEYS[i]]}${v > 0 ? '＋' : '−'}${Math.abs(v)}` : ''))
                      .filter(Boolean)
                      .join(' ')}）`}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={plusId} className="flex w-24 shrink-0 flex-col gap-1 text-sm font-bold">
            ＋値
            <input
              id={plusId}
              type="number"
              inputMode="numeric"
              min={0}
              max={maxPlus}
              className="field w-full text-base font-normal"
              value={plus}
              onChange={(e) => setPlus(Math.min(maxPlus, Math.max(0, Math.floor(Number(e.target.value) || 0))))}
            />
          </label>
        </div>
      </div>

      <section aria-label="仕上がりの数字">
        <h3 className="rule-head mb-2">
          仕上がり（{size}・＋{plus}）
        </h3>
        <table className="stat-table">
          <thead>
            <tr>
              {STAT_KEYS.map((k) => (
                <th key={k} scope="col">
                  <span className={k === main || k === sub ? 'marked' : ''}>{STAT_LABEL[k]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {STAT_KEYS.map((k, i) => {
                const diff = caps[i] - zero[i];
                return (
                  <td key={k}>
                    <b className="text-base">{caps[i].toLocaleString('ja-JP')}</b>
                    <span className="block text-xs">{diff === 0 ? '±0' : `${diff > 0 ? '＋' : '−'}${Math.abs(diff)}`}</span>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </section>

      {plan && main && (
        <>
          <section className="flex flex-col gap-2" aria-label="親にする系統">
            <h3 className="rule-head">配合相手の系統とボーナス</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--foreground)] text-xs">
                  <th scope="col" className="py-1.5 text-left font-normal">
                    相手
                  </th>
                  {STAT_KEYS.map((k) => (
                    <th key={k} scope="col" className={`whitespace-nowrap px-0.5 py-1.5 text-right sm:px-1 ${k === main || k === sub ? 'font-bold' : 'font-normal text-[var(--muted)]'}`}>
                      {STAT_LABEL[k]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] tabular-nums">
                {plans.map((p) => (
                  <tr key={p.partner} className={p === plan ? 'bg-[var(--surface-selected)]' : ''}>
                    <th scope="row" className="p-0 text-left font-normal">
                      <button
                        type="button"
                        aria-pressed={p === plan}
                        className={`flex min-h-11 w-full items-center text-left ${p === plan ? 'font-bold' : ''}`}
                        onClick={() => setPicked(p.partner)}
                      >
                        <FamilyName fam={p.partner} />
                      </button>
                    </th>
                    {STAT_KEYS.map((k, i) => (
                      <td key={k} className={`px-0.5 text-right sm:px-1 ${k === main || k === sub ? 'font-bold' : 'text-[var(--muted)]'}`}>
                        {p.points[i]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="flex flex-col gap-2" aria-label="系図">
            <h3 className="rule-head">系図</h3>
            <div className="grid grid-cols-2 gap-2 text-center text-sm">
              {[
                { name: monster.name, fam: monster.fam, self: true, other: plan.free[0] },
                { name: FAMILY_LABEL[plan.partner], fam: plan.partner, self: false, other: plan.free[1] },
              ].map((side, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <span className="flex flex-col items-center gap-0.5 border border-[var(--foreground)] px-1 py-1.5">
                      <FamilyMark familyId={side.fam} size="xs" />
                      <span className="line-clamp-2 leading-tight">{side.self ? side.name : `同じ${side.name}`}</span>
                    </span>
                    <span className="flex flex-col items-center gap-0.5 border border-[var(--foreground)] px-1 py-1.5">
                      <FamilyMark familyId={side.other} size="xs" />
                      {FAMILY_LABEL[side.other]}
                    </span>
                  </div>
                  <span aria-hidden className="leading-none text-[var(--muted)]">
                    ▼
                  </span>
                  <span className="flex min-h-11 items-center justify-center gap-1 border-2 border-[var(--foreground)] px-1 py-1.5 font-bold">
                    <FamilyMark familyId={side.fam} size="xs" />
                    {side.name}
                  </span>
                </div>
              ))}
            </div>
            <p className="text-center text-xs text-[var(--muted)]">上が祖父母、下が親</p>
          </section>

          <Species dict={dict} wantedSkills={wantedSkills} fams={[...new Set([plan.partner, ...plan.free])]} partner={plan.partner} />
        </>
      )}
    </div>
  );
}

/** 使える種族を系統ごとに全部並べる（ランク順。同じ系統なので、アイコンは付けずに詰めて並べる） */
function Species({
  dict,
  fams,
  partner,
  wantedSkills,
}: {
  dict: Dq4Dictionary;
  fams: string[];
  partner: string;
  wantedSkills: string[];
}) {
  const [tab, setTab] = useState<string | null>(null);
  const [fieldOnly, setFieldOnly] = useState(false);
  const fam = tab && fams.includes(tab) ? tab : partner;
  const list = dict.data.monsters.filter((m) => m.fam === fam && (!fieldOnly || m.get?.some((g) => g.how === 'field')));
  const wanted = list.filter((m) => m.skill && wantedSkills.includes(m.skill));
  const names = (items: Dq4Monster[]) => (
    <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
      {items.map((m) => (
        <li key={m.name}>
          <Link href={entryHref('monster', m.name)} className="inline-flex min-h-8 items-center text-sm hover:underline">
            {m.name}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="flex flex-col gap-2" aria-label="使える種族">
      <h3 className="rule-head">使える種族</h3>
      <div className="flex flex-wrap gap-x-1.5 gap-y-2">
        {fams.map((f) => (
          <button key={f} type="button" className="chip-toggle min-h-11" aria-pressed={f === fam} onClick={() => setTab(f)}>
            {FAMILY_LABEL[f]}
            <span className="text-xs">{f === partner ? '親' : '祖父母'}</span>
          </button>
        ))}
        <button type="button" className="chip-toggle min-h-11" aria-pressed={fieldOnly} onClick={() => setFieldOnly(!fieldOnly)}>
          野生だけ
        </button>
      </div>
      {wanted.length > 0 && (
        <div className="panel">
          <p className="text-xs font-bold">決めたスキルを持っている</p>
          {names(wanted)}
        </div>
      )}
      <div className="flex flex-col divide-y divide-[var(--border)]">
        {RANK_ORDER.map((rank) => {
          const items = list.filter((m) => m.rank === rank);
          return items.length === 0 ? null : (
            <div key={rank} className="flex gap-3 py-1">
              <p className="w-4 shrink-0 pt-1.5 text-sm font-bold">
                {rank}
                <span className="sr-only">ランク</span>
              </p>
              {names(items)}
            </div>
          );
        })}
      </div>
    </section>
  );
}
