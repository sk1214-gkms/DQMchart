'use client';
// DQM4 じてんの一覧と検索結果。攻略本のデータページと同じ「見出し帯＋表」で出す。
// 行には押さなくても答えが分かる中身を出し、幅の広い画面では列を増やす（能力・持っているモンスターなど）。
// モンスターは系統の色の帯で区切り、端のツメ（索引）で系統へ飛べる。
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FamilyIcon } from '@/components/FamilyIcon';
import { FamilyMark, bandStyle } from '@/components/MonsterBadges';
import { FAMILY_LABEL, KIND_LABEL, traitHoldersBySize } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import type { Dq4Kind } from '@/lib/dqm4/types';
import { EntryLink } from './views';
import type { Go } from './views';

export interface EntryRef {
  kind: Dq4Kind;
  name: string;
  /** 検索で見つかった理由（3 は効果の説明に含む） */
  score?: number;
}

export const entryKey = (e: EntryRef) => `${e.kind}:${e.name}`;

/** 列の幅（スマホ／PC）。compact は、PC で右に中身を出しているときの細い一覧 */
const GRID: Record<Dq4Kind, string> = {
  monster:
    'grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,6.5rem)_1.25rem_1.25rem] lg:grid-cols-[1.75rem_minmax(0,15rem)_minmax(0,1fr)_3rem_3rem_repeat(6,3.5rem)_4rem]',
  skill: 'grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_4rem_minmax(0,18rem)]',
  move: 'grid-cols-[minmax(0,1fr)_2.25rem_4.25rem_2.25rem_2.5rem] lg:grid-cols-[minmax(0,14rem)_3rem_5rem_3rem_4rem_minmax(0,1fr)]',
  trait: 'grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_4.5rem_4.5rem_5rem]',
};
const COMPACT = 'grid-cols-[1.75rem_minmax(0,1fr)_auto]';

const PC = 'hidden lg:block';
const num = (n: number) => n.toLocaleString('ja-JP');

/** 表の頭。読み上げでは、行の中の言葉で足りるので出さない */
function Head({ kind }: { kind: Dq4Kind }) {
  const cells: Record<Dq4Kind, [string, string?][]> = {
    monster: [['No.', 'text-right'], ['名前'], ['スキル'], ['位', 'text-center'], ['型', 'text-center'], ...['HP', 'MP', '攻撃', '守備', '素早さ', '賢さ', '合計'].map((t): [string, string] => [t, `${PC} text-right`])],
    skill: [['スキル'], ['覚える特技'], ['最大', `${PC} text-right`], ['持っているモンスター', PC]],
    move: [['特技'], ['MP', 'text-right'], ['対象'], ['属性'], ['威力'], ['覚えるスキル', PC]],
    trait: [['特性'], ['効果'], ['S・L', `${PC} text-right`], ['Lのみ', `${PC} text-right`], ['アクセ', `${PC} text-center`]],
  };
  return (
    <div aria-hidden className={`grid gap-x-2 border-b-2 border-[var(--foreground)] pb-1 text-xs text-[var(--muted)] ${GRID[kind]}`}>
      {cells[kind].map(([t, c], i) => (
        <span key={i} className={c}>
          {t}
        </span>
      ))}
    </div>
  );
}

const names = (list: { name: string }[], max: number) =>
  list.slice(0, max).map((m) => m.name).join('、') + (list.length > max ? ` ほか${list.length - max}` : '');

/** inBand: 系統の帯の下に並べるとき。系統は帯で分かるので、アイコンの代わりに図鑑の番号を出す */
function cellsOf(dict: Dq4Dictionary, { kind, name, score }: EntryRef, compact: boolean, inBand: boolean): ReactNode {
  const title = <span className="font-bold leading-snug">{name}</span>;
  if (kind === 'monster') {
    const m = dict.monsters.get(name)!;
    const v = Object.values(m.cap);
    return (
      <>
        {inBand ? <span className="text-right text-xs tabular-nums text-[var(--muted)]">{m.no}</span> : <FamilyMark familyId={m.fam} size="sm" label={FAMILY_LABEL[m.fam]} />}
        {title}
        {!compact && <span className="text-xs leading-snug">{m.skill}</span>}
        <span className="text-center text-sm">
          {m.rank}
          <span className="sr-only">ランク</span>
        </span>
        {!compact && (
          <>
            <span className="text-center text-sm">
              {m.size}
              <span className="sr-only">サイズ</span>
            </span>
            {[...v, v.reduce((a, b) => a + b, 0)].map((n, i) => (
              <span key={i} aria-hidden className={`${PC} text-right text-sm tabular-nums ${i === 6 ? 'font-bold' : ''}`}>
                {num(n)}
              </span>
            ))}
          </>
        )}
      </>
    );
  }
  if (compact) return <span className="col-span-3">{title}</span>;
  if (kind === 'skill') {
    const s = dict.skills.get(name)!;
    const moves = (s.stages ?? []).filter((st) => st.type === 'move').map((st) => st.name);
    return (
      <>
        {title}
        <span className="line-clamp-2 text-xs leading-snug">{moves.join('、') || '確認中'}</span>
        <span className={`${PC} text-right text-sm tabular-nums`}>{s.max && `${s.max}pt`}</span>
        <span className={`${PC} truncate text-xs`}>{names(dict.skillMonsters.get(name) ?? [], 2) || (s.shou ? '証' : '進化')}</span>
      </>
    );
  }
  if (kind === 'move') {
    const m = dict.moves.get(name)!;
    const uses = dict.moveSkills.get(name) ?? [];
    // 効果の説明で見つかったものは、なぜ出たか分かるよう説明を出す
    const sub = score === 3 ? m.sum : uses.slice(0, 3).map((u) => `${u.skill.name} ${u.pt}pt`).join('、') + (uses.length > 3 ? ` ほか${uses.length - 3}` : '');
    return (
      <>
        {title}
        <span className="text-right text-sm tabular-nums">{m.mp?.startsWith('全') ? '全部' : m.mp}</span>
        <span className="text-xs">{m.target?.replace(/（.*）/, '')}</span>
        <span className="text-xs">{m.el}</span>
        <span className="text-xs">{m.power}</span>
        <span className="col-span-full line-clamp-2 text-xs text-[var(--muted)] lg:col-span-1">{sub}</span>
      </>
    );
  }
  const t = dict.traits.get(name)!;
  const { both, largeOnly } = traitHoldersBySize(dict, name);
  return (
    <>
      {title}
      <span className="line-clamp-2 text-xs leading-snug">{t.sum}</span>
      <span className={`${PC} text-right text-sm tabular-nums`}>{both.length > 0 ? `${both.length}体` : '―'}</span>
      <span className={`${PC} text-right text-sm tabular-nums`}>{largeOnly.length > 0 ? `${largeOnly.length}体` : '―'}</span>
      <span className={`${PC} text-center text-sm`}>{t.acc ? '可' : '―'}</span>
    </>
  );
}

function Rows({ dict, items, go, activeKey, compact, inBand = false }: { dict: Dq4Dictionary; items: EntryRef[]; go: Go; activeKey?: string; compact: boolean; inBand?: boolean }) {
  return (
    <ul>
      {items.map((e) => {
        const active = entryKey(e) === activeKey;
        return (
          <li key={entryKey(e)} className="border-b border-[var(--border)] [contain-intrinsic-size:auto_44px] [content-visibility:auto]">
            <EntryLink
              kind={e.kind}
              name={e.name}
              go={go}
              current={active}
              className={`grid min-h-11 items-center gap-x-2 gap-y-0.5 py-1.5 ${compact ? COMPACT : GRID[e.kind]} ${
                active ? 'bg-[var(--surface-selected)]' : 'hover:bg-[var(--surface-hover)]'
              }`}
            >
              {cellsOf(dict, e, compact, inBand)}
            </EntryLink>
          </li>
        );
      })}
    </ul>
  );
}

const KINDS: Dq4Kind[] = ['monster', 'skill', 'move', 'trait'];

/** 検索結果。種類ごとに表を分け、いちばん合うものがある種類を先に出す */
export function ResultList({ dict, items, go, activeKey, compact = false }: { dict: Dq4Dictionary; items: EntryRef[]; go: Go; activeKey?: string; compact?: boolean }) {
  const groups = KINDS.map((k) => [k, items.filter((x) => x.kind === k)] as const)
    .filter(([, list]) => list.length > 0)
    .sort(([, a], [, b]) => items.indexOf(a[0]) - items.indexOf(b[0]));
  return (
    <div className="flex flex-col gap-5">
      {groups.map(([k, list]) => (
        <section key={k} aria-label={KIND_LABEL[k]}>
          <h2 className="band">
            {KIND_LABEL[k]}
            <span className="font-normal tabular-nums">{list.length}</span>
          </h2>
          <Rows dict={dict} items={list} go={go} activeKey={activeKey} compact={compact} />
        </section>
      ))}
    </div>
  );
}

/** 種類ごとの一覧（検索欄が空のとき）。モンスターは系統、ほかは分類の帯で区切る */
export function Browse({ dict, kind, go, activeKey, compact = false }: { dict: Dq4Dictionary; kind: Dq4Kind; go: Go; activeKey?: string; compact?: boolean }) {
  const [cat, setCat] = useState('');
  // 特性の一覧だけ: アクセサリーに付けられるものに絞る
  const [accOnly, setAccOnly] = useState(false);
  const all: { name: string; cat: string }[] =
    kind === 'monster'
      ? dict.data.monsters.map((m) => ({ name: m.name, cat: m.fam }))
      : kind === 'skill'
        ? dict.data.skills
        : kind === 'move'
          ? dict.data.moves
          : dict.data.traits.filter((t) => !accOnly || t.acc);
  const groups = new Map<string, EntryRef[]>();
  for (const x of all) groups.set(x.cat, [...(groups.get(x.cat) ?? []), { kind, name: x.name }]);
  const monster = kind === 'monster';
  // 細い一覧を出したとき（PC で中身を開いたとき）は、いま見ている行が見える位置から始める
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = compact ? rootRef.current?.querySelector<HTMLElement>('[aria-current="true"]') : null;
    const box = rootRef.current?.parentElement;
    if (!row || !box) return;
    box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
  }, [compact]);
  const shown = [...groups].filter(([c]) => !cat || c === cat);
  return (
    <div ref={rootRef} className="flex flex-col gap-3">
      {monster ? (
        <nav aria-label="系統へ飛ぶ" className={`tsume ${compact ? '' : 'tsume-wide'}`}>
          {[...groups.keys()].map((f) => (
            <button key={f} type="button" aria-label={FAMILY_LABEL[f]} style={bandStyle(f)} onClick={() => document.getElementById(`group-${f}`)?.scrollIntoView()}>
              <FamilyIcon familyId={f} className="h-4.5 w-4.5" />
              <span className="tsume-label">{FAMILY_LABEL[f]}</span>
            </button>
          ))}
        </nav>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <select aria-label="分類" className="field w-auto max-w-full" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">すべての分類（{all.length}）</option>
            {[...groups].map(([c, list]) => (
              <option key={c} value={c}>
                {c}（{list.length}）
              </option>
            ))}
          </select>
          {kind === 'trait' && (
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={accOnly} onChange={(e) => setAccOnly(e.target.checked)} />
              アクセサリーに付けられる
            </label>
          )}
        </div>
      )}
      {/* スマホは右端にツメがあるので、その幅だけ空ける */}
      <div className={monster ? 'max-lg:pr-4' : ''}>
        {!compact && <Head kind={kind} />}
        {shown.map(([c, items]) => (
          <section key={c} id={`group-${c}`} aria-label={monster ? FAMILY_LABEL[c] : c} className="mb-5 lg:scroll-mt-10">
            <h2 className="band" style={monster ? bandStyle(c) : undefined}>
              {monster && <FamilyIcon familyId={c} className="h-4 w-4" />}
              {monster ? FAMILY_LABEL[c] : c}
              <span className="font-normal tabular-nums">{items.length}</span>
            </h2>
            <Rows dict={dict} items={items} go={go} activeKey={activeKey} compact={compact} inBand />
          </section>
        ))}
      </div>
    </div>
  );
}
