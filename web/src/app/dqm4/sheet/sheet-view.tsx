// 構築シートの紙面。画像にも、共有リンクを開いた人にも、同じものを見せる（押せるものは置かない）。
import { FamilyIcon } from '@/components/FamilyIcon';
import { bandStyle, familyColor } from '@/components/MonsterBadges';
import { STAT_KEYS, STAT_LABEL, usableTraits } from '@/lib/dqm4/build';
import type { BuildMember, BuildSheet } from '@/lib/dqm4/build';
import { FAMILY_LABEL } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { PLUS_MAX } from '@/lib/dqm4/lineage';
import { accessoryName, bestLineage, memberResist, memberStats, skillBonus, slotLabel } from '@/lib/dqm4/member';
import { RANGE_PRESETS, firstChance } from '@/lib/dqm4/turn-order';

const RANGE = RANGE_PRESETS[0].range;
const num = (n: number) => Math.round(n).toLocaleString('ja-JP');
/** 対戦で効く状態異常だけを表に出す（弱点は下に全部書く） */
const STATUS = ['混乱', '眠り', 'マヒ', '休み', '封じ', '即死'];

export function sheetTitle(sheet: BuildSheet, members: BuildMember[]): string {
  return sheet.title.trim() || members.map((m) => m.monster).join('・');
}

function Card({ dict, member }: { dict: Dq4Dictionary; member: BuildMember }) {
  const monster = dict.monsters.get(member.monster)!;
  const stats = memberStats(dict, member);
  const { main, sub, nature } = member.raise;
  const best = member.raise.lineage ? null : bestLineage(dict, member.monster, main, sub);
  // 両親と祖父母の4枠（親1の親2体・親2の親2体）
  const tree = member.raise.lineage
    ? { parents: member.raise.lineage.parents.map((x) => slotLabel(dict, x)), grands: member.raise.lineage.grands.map((x) => slotLabel(dict, x)) }
    : best?.kind === 'recipe'
      ? best.recipe.names
      : best
        ? {
            parents: [member.monster, FAMILY_LABEL[best.plan.partner]],
            grands: [member.monster, FAMILY_LABEL[best.plan.free[0]], FAMILY_LABEL[best.plan.partner], FAMILY_LABEL[best.plan.free[1]]],
          }
        : null;
  const resist = memberResist(dict, member);
  const weak = resist.filter((r) => r.value < 0).map((r) => r.key);
  const rows: [string, React.ReactNode][] = [
    ['性格', <b key="n">{nature}</b>],
    [
      '系統',
      tree ? (
        <span key="f">
          {tree.parents[0]} × <b>{tree.parents[1]}</b>
          <span className="block text-xs">
            {tree.parents[0]}の親: {tree.grands[0]}・{tree.grands[1]}
          </span>
          <span className="block text-xs">
            {tree.parents[1]}の親: {tree.grands[2]}・{tree.grands[3]}
          </span>
        </span>
      ) : (
        '未定'
      ),
    ],
    [
      'アクセ',
      member.acc ? (
        <span key="a">
          <b>{accessoryName(member.acc)}</b>
          {member.acc.traits.length > 0 && <span className="block text-xs">{member.acc.traits.join('、')}</span>}
        </span>
      ) : (
        'なし'
      ),
    ],
    [
      'スキル',
      member.skills.length > 0 ? (
        <span key="s" className="flex flex-col gap-1.5">
          {member.skills.map((s) => {
            // 能力アップは合計で出すので、それ以外（特技・大剣豪・自動HP回復など）を必要なポイントと並べる
            const gains = (dict.skills.get(s)?.stages ?? []).filter((x) => !/\+\d+$/.test(x.name)).map((x) => `${x.name}${x.pt}`);
            const up = skillBonus(dict, [s]).flatMap((v, i) => (v > 0 ? [`${STAT_LABEL[STAT_KEYS[i]]}＋${v}`] : []));
            return (
              <span key={s}>
                <b>{s}</b>
                <span className="block text-xs leading-relaxed">
                  {[...up, ...gains].map((x, i) => (
                    <span key={x}>
                      {i > 0 && '、'}
                      <span className="whitespace-nowrap">{x}</span>
                    </span>
                  ))}
                </span>
              </span>
            );
          })}
        </span>
      ) : (
        '未定'
      ),
    ],
    ['特性', usableTraits(monster, member.size).map((t) => (t.lv > 0 ? `${t.name}（Lv${t.lv}）` : t.name)).join('、')],
  ];
  return (
    <section className="flex flex-col border-[var(--foreground)] max-lg:not-first:border-t lg:not-first:border-l">
      <div className="flex items-center gap-2.5 px-3 py-2" style={bandStyle(monster.fam)}>
        <FamilyIcon familyId={monster.fam} className="h-8 w-8 shrink-0" />
        <div>
          <h3 className="text-xl font-bold leading-tight">
            {member.monster}
            <span className="ml-2 text-base">{member.size}</span>
          </h3>
          <p className="text-xs">
            {FAMILY_LABEL[monster.fam]}　{monster.rank}ランク　＋{PLUS_MAX[monster.rank] ?? 0}
          </p>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3">
        {member.role && <p className="font-bold leading-snug">{member.role}</p>}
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
              {stats.map((v, i) => (
                <td key={i} className="text-base font-bold">
                  {num(v)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <div className="sheet text-sm">
          {rows.map(([label, value]) => (
            <div key={label}>
              <span className="sheet-label">{label}</span>
              <span className="px-2.5 py-2.5">{value}</span>
            </div>
          ))}
        </div>
        {resist.length > 0 && (
          <div className="mt-auto">
            <table className="stat-table text-sm">
              <thead>
                <tr>
                  {STATUS.map((k) => (
                    <th key={k} scope="col">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {STATUS.map((k) => {
                    const v = resist.find((r) => r.key === k)?.value ?? 0;
                    return (
                      <td key={k} className={v >= 100 ? 'bg-[var(--foreground)] font-bold text-white' : v >= 50 ? 'bg-[#d2d2cd]' : v < 0 ? 'bg-[#f6c9c6]' : ''}>
                        {v}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
            <p className="pt-1.5 text-xs">弱点　{weak.join('・') || 'なし'}</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** 行動順: 毎ラウンドの乱数で動く範囲を、相手と並べて見せる */
function TurnOrder({ rows, rivals }: { rows: { name: string; speed: number; fam: string }[]; rivals: { name: string; speed: number }[] }) {
  const all = [...rows.map((r) => ({ ...r, own: true })), ...rivals.map((r) => ({ ...r, fam: '', own: false }))].sort((a, b) => b.speed - a.speed);
  const max = Math.max(1, ...all.map((r) => r.speed * RANGE.max)) * 1.06;
  const min = Math.min(...all.map((r) => r.speed * RANGE.min)) * 0.86;
  const x = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <section>
      <h3 className="rule-head">
        行動順（毎ラウンド、素早さ×{RANGE.min}〜{RANGE.max}）
      </h3>
      <ol>
        {all.map((r, i) => (
          <li key={`${r.name}-${i}`} className="grid grid-cols-[8.5rem_3rem_minmax(0,1fr)] items-center gap-2 border-b border-[var(--border)] py-1.5 text-sm">
            <span className={`truncate ${r.own ? 'font-bold' : ''}`}>{r.name}</span>
            <span className="text-right tabular-nums">{num(r.speed)}</span>
            <span className="relative h-4">
              <span
                className="absolute inset-y-0"
                style={{ left: `${x(r.speed * RANGE.min)}%`, right: `${100 - x(r.speed * RANGE.max)}%`, background: r.own ? familyColor(r.fam) : '#8a8a86' }}
              />
              <span className="sr-only">
                {num(r.speed * RANGE.min)}から{num(r.speed * RANGE.max)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Chances({ rows, rivals }: { rows: { name: string; speed: number }[]; rivals: { name: string; speed: number }[] }) {
  return (
    <section className="min-w-0">
      <h3 className="rule-head mb-2">先に動ける確率</h3>
      <div className="overflow-x-auto">
        <table className="stat-table text-sm">
          <thead>
            <tr>
              <td />
              {rivals.map((r, i) => (
                <th key={i} scope="col" className="px-1.5!">
                  {r.name || '相手'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.name}>
                <th scope="row" className="px-2! text-left!">
                  {m.name}
                </th>
                {rivals.map((r, i) => {
                  const p = firstChance(m.speed, r.speed, RANGE) * 100;
                  return (
                    <td key={i} className="font-bold">
                      {p >= 100 ? '必ず' : p <= 0 ? '0%' : `${Math.min(99, Math.max(1, Math.round(p)))}%`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function SheetView({ dict, members, sheet }: { dict: Dq4Dictionary; members: BuildMember[]; sheet: BuildSheet }) {
  const rows = members
    .map((m) => ({ m, name: m.monster, speed: memberStats(dict, m)[4], fam: dict.monsters.get(m.monster)!.fam }))
    .sort((a, b) => b.speed - a.speed);
  const rivals = sheet.rivals.filter((r) => r.speed > 0);
  const plans = sheet.plans.filter((p) => p.foe.trim() || p.plan.trim());
  const cols = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' }[rows.length as 1 | 2 | 3 | 4];
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-x-6 border-b-4 border-[var(--foreground)] pb-2">
          <h2 className="text-2xl font-bold leading-tight lg:text-3xl">{sheetTitle(sheet, members)}</h2>
          <p className="text-sm">DQM4 構築シート　{rows.map((r) => r.m.size).sort().join('・')}</p>
        </div>
        {sheet.aim.trim() && <p className="whitespace-pre-wrap">{sheet.aim}</p>}
      </header>
      <div className={`grid border-2 border-[var(--foreground)] ${cols}`}>
        {rows.map((r) => (
          <Card key={r.name} dict={dict} member={r.m} />
        ))}
      </div>
      <div className={rivals.length > 0 ? 'grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10' : ''}>
        <TurnOrder rows={rows} rivals={rivals} />
        {rivals.length > 0 && <Chances rows={rows} rivals={rivals} />}
      </div>
      {plans.length > 0 && (
        <section>
          <h3 className="rule-head">相手別の動き</h3>
          <dl>
            {plans.map((p, i) => (
              <div key={i} className="grid gap-x-4 border-b border-[var(--border)] lg:grid-cols-[12rem_minmax(0,1fr)]">
                <dt className="bg-[var(--surface-sunken)] px-2.5 py-2 text-sm font-bold">{p.foe}</dt>
                <dd className="whitespace-pre-wrap px-2.5 py-2 text-sm lg:px-0">{p.plan}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className="text-xs text-[var(--muted)]">
        能力は＋値最大での計算値に、スキルとアクセサリーの分を足したもの。特技の横の数字は、覚えるのに必要なポイント。行動順の倍率は未確定。データの出典は
        Game-Cap（{dict.data.fetched} 取得）。
      </p>
    </article>
  );
}
