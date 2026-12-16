'use client';
// 系統ボーナスの相談: 上げたい能力から、親・祖父母の系統と、使える種族をまとめて見せる。
// 「本人 × もう1体」で本人を作る系図を前提にする（本人を親にすれば、相手が何でも子の候補に本人が入る）。
// 単独の画面（/dqm4/lineage）と「対戦PTを組む」（/dqm4/build）の両方で使う。
import { useId, useState } from 'react';
import { FamilyMark } from '@/components/MonsterBadges';
import { STAT_KEYS, STAT_LABEL } from '@/lib/dqm4/build';
import type { BuildRaise, BuildSize } from '@/lib/dqm4/build';
import { FAMILY_LABEL, RANK_ORDER } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { FAMILY_STATS, NATURES, PLUS_MAX, lineagePlans, statCaps } from '@/lib/dqm4/lineage';
import type { Dq4Monster } from '@/lib/dqm4/types';
import { MonsterChip } from './views';
import type { Go } from './views';

const raisesText = (fam: string) => FAMILY_STATS[fam].map((s) => STAT_LABEL[s]).join('・');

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
  go,
}: {
  dict: Dq4Dictionary;
  monster: Dq4Monster;
  size: BuildSize;
  value: BuildRaise;
  onChange: (next: BuildRaise) => void;
  /** 欲しいスキル。これをはじめから持つ種族に印を付ける（親のスキルは子に渡せるため） */
  wantedSkills?: string[];
  go: Go;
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
  const caps = plan ? statCaps(monster, { size, points: plan.points, plus, nature }) : zero;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div role="group" aria-labelledby={mainId} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
          <span id={mainId} className="mr-1 text-xs text-[var(--muted)]">
            いちばん上げたい
          </span>
          {STAT_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className="chip-toggle"
              aria-pressed={main === k}
              onClick={() => {
                setPicked(null);
                onChange({ ...value, main: k, sub: sub === k ? null : sub });
              }}
            >
              {STAT_LABEL[k]}
            </button>
          ))}
        </div>
        {main && (
          <div role="group" aria-labelledby={subId} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
            <span id={subId} className="mr-1 text-xs text-[var(--muted)]">
              次に上げたい
            </span>
            {STAT_KEYS.filter((k) => k !== main).map((k) => (
              <button
                key={k}
                type="button"
                className="chip-toggle"
                aria-pressed={sub === k}
                onClick={() => {
                  setPicked(null);
                  onChange({ ...value, sub: sub === k ? null : k });
                }}
              >
                {STAT_LABEL[k]}
              </button>
            ))}
          </div>
        )}
      </div>

      {!plan || !main ? (
        <p className="text-sm text-[var(--muted)]">
          {monster.name}は{FAMILY_LABEL[monster.fam]}（{raisesText(monster.fam)}が上がる系統）です。上げたい能力を選ぶと、親と祖父母の系統が出ます。
        </p>
      ) : (
        <>
          <section className="flex flex-col gap-2" aria-label="もう1体の親の系統ごとの点数">
            <h3 className="text-sm font-bold">もう1体の親を、どの系統にするか</h3>
            <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
              {monster.name}を片方の親にすれば、相手が何でも、生まれる子に{monster.name}を選べます。数字は能力ごとの点数（最大10点）。
            </p>
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="点数の表">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                    <th scope="col" className="py-1.5 text-left font-normal">
                      もう1体の親
                    </th>
                    {STAT_KEYS.map((k) => (
                      <th
                        key={k}
                        scope="col"
                        className={`whitespace-nowrap px-0.5 py-1.5 text-right sm:px-1 ${k === main || k === sub ? 'font-bold text-[var(--foreground)]' : 'font-normal'}`}
                      >
                        {STAT_LABEL[k]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] tabular-nums">
                  {plans.map((p) => (
                    <tr key={p.partner} className={p === plan ? 'bg-[var(--surface-selected)]' : ''}>
                      <th scope="row" className="py-1 text-left font-normal">
                        <button
                          type="button"
                          aria-pressed={p === plan}
                          className="flex min-h-11 w-full items-center text-left font-semibold"
                          onClick={() => setPicked(p.partner)}
                        >
                          <FamilyName fam={p.partner} />
                        </button>
                      </th>
                      {STAT_KEYS.map((k, i) => (
                        <td key={k} className={`px-0.5 text-right sm:px-1 ${k === main || k === sub ? 'font-bold' : ''}`}>
                          {p.points[i]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-bold">系図</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { parent: monster.fam, self: true, other: plan.free[0] },
                { parent: plan.partner, self: false, other: plan.free[1] },
              ].map((side, i) => (
                <div key={i} className="flex flex-col gap-1.5 rounded-lg border border-[var(--border)] p-3 text-sm">
                  <p className="font-bold">
                    <span className="mr-2 text-xs font-normal text-[var(--muted)]">親{i + 1}</span>
                    {side.self ? monster.name : <FamilyName fam={side.parent} />}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs text-[var(--muted)]">祖父母</span>
                    {side.self ? <span>{monster.name}</span> : <span>親2と同じモンスター</span>}
                    <span aria-hidden>×</span>
                    <span className="sr-only">と</span>
                    <FamilyName fam={side.other} />
                  </p>
                </div>
              ))}
            </div>
            <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
              祖父母の相手の2枠（{FAMILY_LABEL[plan.free[0]]}と{FAMILY_LABEL[plan.free[1]]}）は入れ替えてもかまいません。
              {new Set(plan.lineage.grands).size === 4
                ? '祖父母4体が全部違う系統なので、全能力に＋2点が入っています。'
                : '祖父母に同じ系統があるので、全部違う系統のときの＋2点は入りません。'}
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-bold">仕上がりの上限（{size}サイズ）</h3>
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2 text-sm">
              <label htmlFor={natureId} className="flex flex-col gap-1">
                <span className="text-xs text-[var(--muted)]">性格</span>
                <select
                  id={natureId}
                  className="field text-base"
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
              <label htmlFor={plusId} className="flex flex-col gap-1">
                <span className="text-xs text-[var(--muted)]">
                  ＋値（{monster.rank}ランクは{maxPlus}まで）
                </span>
                <input
                  id={plusId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={maxPlus}
                  className="field w-24 text-base"
                  value={plus}
                  onChange={(e) => setPlus(Math.min(maxPlus, Math.max(0, Math.floor(Number(e.target.value) || 0))))}
                />
              </label>
            </div>
            <dl className="grid grid-cols-3 gap-2 tabular-nums sm:grid-cols-6">
              {STAT_KEYS.map((k, i) => (
                <div
                  key={k}
                  className={`rounded-lg px-2 py-1.5 ${k === main || k === sub ? 'bg-[var(--surface-selected)]' : 'border border-[var(--border)]'}`}
                >
                  <dt className="text-xs text-[var(--muted)]">
                    {STAT_LABEL[k]} {plan.points[i]}点
                  </dt>
                  <dd className="font-bold">
                    {caps[i].toLocaleString('ja-JP')}
                    <span className="ml-1 text-xs font-normal">
                      {caps[i] === zero[i] ? '±0' : `${caps[i] > zero[i] ? '＋' : '−'}${Math.abs(caps[i] - zero[i])}`}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-[var(--muted)]">
              種で上限まで上げたときの値（アクセサリーは含まない）。右の数字は、系統ボーナスも性格の補正もないときとの差。
            </p>
          </section>

          <SpeciesBySlot
            dict={dict}
            wantedSkills={wantedSkills}
            go={go}
            slots={[
              { title: '親2にする', fam: plan.partner },
              { title: '祖父母の相手にする', fam: plan.free[0] },
              ...(plan.free[1] !== plan.free[0] ? [{ title: '祖父母の相手にする', fam: plan.free[1] }] : []),
            ]}
          />
        </>
      )}
    </div>
  );
}

/** 枠ごとに、使える種族を全部並べる（ランク順） */
function SpeciesBySlot({
  dict,
  slots,
  wantedSkills,
  go,
}: {
  dict: Dq4Dictionary;
  slots: { title: string; fam: string }[];
  wantedSkills: string[];
  go: Go;
}) {
  const [fieldOnly, setFieldOnly] = useState(false);
  const canScout = (m: Dq4Monster) => m.get?.some((g) => g.how === 'field') ?? false;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-bold">使える種族</h3>
      <button
        type="button"
        className="chip-toggle self-start"
        aria-pressed={fieldOnly}
        onClick={() => setFieldOnly(!fieldOnly)}
      >
        フィールドで出会えるものだけ
      </button>
      {slots.map(({ title, fam }) => {
        const all = dict.data.monsters.filter((m) => m.fam === fam && (!fieldOnly || canScout(m)));
        const withSkill = all.filter((m) => m.skill && wantedSkills.includes(m.skill));
        return (
          <details key={`${title}-${fam}`} open={title === '親2にする'} className="rounded-lg border border-[var(--border)] p-3">
            <summary className="min-h-11 cursor-pointer text-sm font-semibold">
              <span className="inline-flex flex-wrap items-center gap-x-2">
                <span className="text-[var(--muted)]">{title}</span>
                <FamilyName fam={fam} />
                <span className="font-normal tabular-nums text-[var(--muted)]">{all.length}体</span>
              </span>
            </summary>
            <div className="mt-2 flex flex-col gap-3">
              {withSkill.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-semibold">決めたスキルをはじめから持っている</p>
                  <ul className="flex flex-wrap gap-x-1.5 gap-y-2">
                    {withSkill.map((m) => (
                      <li key={m.name}>
                        <MonsterChip monster={m} go={go} note={m.skill} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {RANK_ORDER.map((rank) => {
                const list = all.filter((m) => m.rank === rank);
                if (list.length === 0) return null;
                return (
                  <div key={rank} className="flex gap-2">
                    <p className="w-5 shrink-0 pt-2 text-sm font-bold">
                      {rank}
                      <span className="sr-only">ランク</span>
                    </p>
                    <ul className="flex flex-wrap gap-x-1.5 gap-y-2">
                      {list.map((m) => (
                        <li key={m.name}>
                          <MonsterChip monster={m} go={go} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </section>
  );
}
