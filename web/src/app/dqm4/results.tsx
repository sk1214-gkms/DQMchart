'use client';
// DQM4 じてんの検索結果と、種類ごとの一覧。
// 行には「押さなくても答えが分かる」ことを1行で出す（特技なら覚えるスキルと pt、特性なら効果）。
import { useId, useState } from 'react';
import { FamilyMark } from '@/components/MonsterBadges';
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

/** 行の左の小さな印（モンスターは系統のアイコン。特技・特性はどちらも「特」で始まるので別の字にする） */
const KIND_MARK: Record<Dq4Kind, string> = { monster: 'モ', skill: 'ス', move: '技', trait: '性' };

/** 行の2行目（種類ごとの主な中身） */
function describe(dict: Dq4Dictionary, { kind, name }: EntryRef): { meta: string; sub?: string; fam?: string } {
  if (kind === 'monster') {
    const m = dict.monsters.get(name);
    if (!m) return { meta: '' };
    return {
      meta: `${m.rank}ランク・${FAMILY_LABEL[m.fam] ?? ''}・${m.size}`,
      sub: m.skill ? `スキル：${m.skill}` : undefined,
      fam: m.fam,
    };
  }
  if (kind === 'skill') {
    const s = dict.skills.get(name);
    if (!s) return { meta: '' };
    const moves = (s.stages ?? []).filter((st) => st.type === 'move').map((st) => st.name);
    return {
      meta: [s.cat, s.max && `最大${s.max}pt`, s.shou && '証で覚える'].filter(Boolean).join('・'),
      sub: moves.length > 0 ? moves.slice(0, 5).join('・') + (moves.length > 5 ? '…' : '') : undefined,
    };
  }
  if (kind === 'move') {
    const m = dict.moves.get(name);
    if (!m) return { meta: '' };
    const uses = dict.moveSkills.get(name) ?? [];
    return {
      meta: [m.cat, `MP${m.mp}`, m.target, m.el, m.power].filter(Boolean).join('・'),
      sub:
        uses.length > 0
          ? `覚える：${uses
              .slice(0, 3)
              .map((u) => `${u.skill.name} ${u.pt}pt`)
              .join('・')}${uses.length > 3 ? ` ほか${uses.length - 3}` : ''}`
          : undefined,
    };
  }
  const t = dict.traits.get(name);
  if (!t) return { meta: '' };
  const { both, largeOnly } = traitHoldersBySize(dict, name);
  return {
    meta: [
      t.cat,
      both.length > 0 && `S・L ${both.length}体`,
      largeOnly.length > 0 && `L だけ ${largeOnly.length}体`,
      t.acc && 'アクセサリー可',
    ]
      .filter(Boolean)
      .join('・'),
    sub: t.sum,
  };
}

export function ResultList({
  dict,
  items,
  go,
  activeKey,
  showKind = true,
}: {
  dict: Dq4Dictionary;
  items: EntryRef[];
  go: Go;
  activeKey?: string;
  showKind?: boolean;
}) {
  return (
    <ul className="flex flex-col">
      {items.map((e) => {
        const d = describe(dict, e);
        // 効果の説明で見つかったものは、なぜ出たか分かるよう2行目に説明を出す
        if (e.score === 3) d.sub = (e.kind === 'move' ? dict.moves.get(e.name)?.sum : dict.traits.get(e.name)?.sum) ?? d.sub;
        const active = entryKey(e) === activeKey;
        return (
          <li key={entryKey(e)} className="[contain-intrinsic-size:auto_64px] [content-visibility:auto]">
            <EntryLink
              kind={e.kind}
              name={e.name}
              go={go}
              className={`flex items-start gap-2.5 rounded-lg px-2 py-2.5 transition-colors hover:bg-[var(--surface-hover)] ${
                active ? 'bg-[var(--surface-selected)]' : ''
              }`}
            >
              {d.fam ? (
                <FamilyMark familyId={d.fam} size="sm" label={FAMILY_LABEL[d.fam]} />
              ) : (
                <span
                  aria-hidden
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[var(--surface-selected)] text-[0.65rem] font-bold text-[var(--action)]"
                >
                  {KIND_MARK[e.kind]}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold text-[var(--foreground)]" aria-current={active ? 'true' : undefined}>
                    {e.name}
                  </span>
                  {showKind && <span className="text-xs text-[var(--muted)]">{KIND_LABEL[e.kind]}</span>}
                  <span className="sr-only">。</span>
                  <span className="text-xs text-[var(--muted)]">{d.meta}</span>
                </span>
                {d.sub && <span className="line-clamp-2 text-xs text-[var(--muted)]">{d.sub}</span>}
              </span>
            </EntryLink>
          </li>
        );
      })}
    </ul>
  );
}

/** 種類ごとの一覧（検索欄が空のとき）。分類で絞り込める */
export function Browse({ dict, kind, go, activeKey }: { dict: Dq4Dictionary; kind: Dq4Kind; go: Go; activeKey?: string }) {
  const [cat, setCat] = useState<string | null>(null);
  // 特性の一覧だけ: アクセサリーに付けられるものに絞る
  const [accOnly, setAccOnly] = useState(false);
  const labelId = useId();
  const all: { name: string; cat: string }[] =
    kind === 'monster'
      ? dict.data.monsters.map((m) => ({ name: m.name, cat: FAMILY_LABEL[m.fam] ?? '' }))
      : kind === 'skill'
        ? dict.data.skills.map((s) => ({ name: s.name, cat: s.cat }))
        : kind === 'move'
          ? dict.data.moves.map((m) => ({ name: m.name, cat: m.cat }))
          : dict.data.traits.map((t) => ({ name: t.name, cat: t.cat }));
  const cats = [...new Set(all.map((x) => x.cat).filter(Boolean))];
  const shown = all.filter((x) => (!cat || x.cat === cat) && (kind !== 'trait' || !accOnly || dict.traits.get(x.name)?.acc));
  return (
    <div className="flex flex-col gap-2">
      {/* 上の種類のボタンと見分けられるよう、「分類」と見える見出しを付ける */}
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <span id={labelId} className="mr-1 text-xs font-semibold text-[var(--muted)]">
          <span className="sr-only">{KIND_LABEL[kind]}の</span>分類
        </span>
        <button type="button" className="chip-toggle" aria-pressed={cat === null} onClick={() => setCat(null)}>
          すべて
        </button>
        {cats.map((c) => (
          <button key={c} type="button" className="chip-toggle" aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>
            {c}
          </button>
        ))}
      </div>
      {kind === 'trait' && (
        <button type="button" className="chip-toggle self-start" aria-pressed={accOnly} onClick={() => setAccOnly(!accOnly)}>
          アクセサリーに付けられるものだけ
        </button>
      )}
      <p className="text-xs tabular-nums text-[var(--muted)]">{shown.length}件</p>
      <ResultList dict={dict} items={shown.map((x) => ({ kind, name: x.name }))} go={go} activeKey={activeKey} showKind={false} />
    </div>
  );
}
