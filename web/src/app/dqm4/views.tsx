'use client';
// DQM4 じてんの1件ずつの画面（特技・スキル・特性・モンスター）。
//
// 攻略サイトで検索し直していた「隣の情報」を、同じ画面の中で1回押すだけで見られるようにする。
// - 特技: 覚えるスキル（何pt）と、そのスキルをはじめから持つモンスター
// - スキル: 何ptで何を覚えるか・進化・持っているモンスター
// - 特性: 持っているモンスター（使える条件）・覚えるスキル
// - モンスター: スキル・特性・耐性・入手場所・配合・親にして作れるもの
import type { MouseEvent, ReactNode, Ref } from 'react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { FamilyMark } from '@/components/MonsterBadges';
import { FAMILY_LABEL, KIND_LABEL, bestExpeditions, materialPlaces, traitHoldersBySize, traitWhen, unpackResist } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary, ResistItem, SkillUse, TraitHolder } from '@/lib/dqm4/dictionary';
import type { Dq4Kind, Dq4Monster, Dq4Move, Dq4Parent, Dq4Skill, Dq4Trait } from '@/lib/dqm4/types';

/** 同じ画面の中で別の項目へ移る（URL を足して、戻るで前の項目に戻れるようにする） */
export type Go = (kind: Dq4Kind, name: string) => void;

export function entryHref(kind: Dq4Kind, name: string): string {
  return `/dqm4?v=${kind}:${encodeURIComponent(name)}`;
}

/** 「対戦PTを組む」画面（/dqm4/build）。特性を渡すと、その特性を持つモンスターを比べるところから始まる */
export function buildHref(trait?: string): string {
  return trait ? `/dqm4/build?t=${encodeURIComponent(trait)}` : '/dqm4/build';
}

/** 「特技からスキルを探す」画面（/dqm4/by-moves）を、特技を選んだ状態で開く */
export function byMovesHref(moves: string[], mode: 'and' | 'or' = 'and'): string {
  const p = new URLSearchParams(moves.map((m) => ['m', m]));
  if (mode === 'or') p.set('op', 'or');
  const s = p.toString();
  return s ? `/dqm4/by-moves?${s}` : '/dqm4/by-moves';
}

/** 修飾キー付きのクリック（新しいタブで開くなど）はブラウザに任せる */
function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** 項目の名前のリンク。押すと同じ画面の中でその項目へ移る */
export function EntryLink({
  kind,
  name,
  go,
  className = 'locate-link font-semibold',
  children,
}: {
  kind: Dq4Kind;
  name: string;
  go: Go;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <a
      href={entryHref(kind, name)}
      className={className}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        go(kind, name);
      }}
    >
      {children ?? name}
    </a>
  );
}

/** モンスターのチップ（系統のアイコン・名前・ランク） */
export function MonsterChip({ monster, go, note }: { monster: Dq4Monster; go: Go; note?: string }) {
  const fam = FAMILY_LABEL[monster.fam] ?? '';
  return (
    <EntryLink
      kind="monster"
      name={monster.name}
      go={go}
      className="relative inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white py-1 pl-1 pr-2 text-sm text-[var(--foreground)] transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
    >
      <FamilyMark familyId={monster.fam} size="xs" label={fam} />
      <span className="font-semibold">{monster.name}</span>
      <span className="text-xs text-[var(--muted)]">
        {monster.rank}
        {note && <span>・{note}</span>}
      </span>
    </EntryLink>
  );
}

function MonsterChips({ list, go, note }: { list: Dq4Monster[]; go: Go; note?: (m: Dq4Monster) => string | undefined }) {
  return (
    <ul className="flex flex-wrap gap-x-1.5 gap-y-2">
      {list.map((m) => (
        <li key={m.name}>
          <MonsterChip monster={m} go={go} note={note?.(m)} />
        </li>
      ))}
    </ul>
  );
}

/** 一覧が長いときは最初の何件かだけ出し、「すべて見る」で残りを出す */
function MoreList<T>({ items, limit, render }: { items: T[]; limit: number; render: (shown: T[]) => ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, limit);
  return (
    <>
      {render(shown)}
      {items.length > limit && (
        <button type="button" className="btn btn-ghost self-start text-sm" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '少なく表示' : `すべて見る（あと${items.length - limit}件）`}
        </button>
      )}
    </>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-bold">
        {title}
        {count !== undefined && <span className="ml-1 font-normal tabular-nums text-[var(--muted)]">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}

/** 名前・種類・主な数値の見出し部分 */
function Header({
  kind,
  name,
  headingRef,
  badges,
  children,
}: {
  kind: Dq4Kind;
  name: string;
  headingRef: Ref<HTMLHeadingElement>;
  badges?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge-info">{KIND_LABEL[kind]}</span>
        {badges}
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-bold leading-tight text-balance">
        {name}
      </h2>
      {children}
    </header>
  );
}

/** 数値の並び（消費MP・対象など） */
function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg bg-[var(--surface-selected)] px-3 py-2">
          <dt className="text-xs text-[var(--muted)]">{label}</dt>
          <dd className="font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 出典へのリンク（このアプリに載せていない育成論・数値の詳しい説明は元のページで） */
function Source({ dict, path }: { dict: Dq4Dictionary; path: string }) {
  return (
    <p className="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
      出典：
      <a className="underline" href={`${dict.data.source}${path}`} target="_blank" rel="noopener noreferrer">
        Game-Cap「ドラゴンクエストモンスターズ4攻略」のこのページ
      </a>
      （{dict.data.fetched} に取得。ゲームの更新で変わることがあります）
    </p>
  );
}

/** スキルの行（「何pt で覚えるか」と、はじめから持っているモンスター） */
function SkillUseRow({ dict, use, go }: { dict: Dq4Dictionary; use: SkillUse; go: Go }) {
  const holders = dict.skillMonsters.get(use.skill.name) ?? [];
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <EntryLink kind="skill" name={use.skill.name} go={go} />
        <span className="badge tabular-nums">{use.pt}pt</span>
        {use.power && <span className="text-xs text-[var(--muted)]">{use.power}</span>}
      </div>
      <p className="text-xs text-[var(--muted)]">
        {holders.length > 0
          ? `はじめから持つ：${holders
              .slice(0, 4)
              .map((m) => m.name)
              .join('・')}${holders.length > 4 ? ` ほか${holders.length - 4}体` : ''}`
          : use.skill.shou
            ? 'はじめから持つモンスターなし（証で覚える）'
            : 'はじめから持つモンスターなし（配合・進化で作る）'}
      </p>
    </li>
  );
}

function SkillUses({ dict, uses, go }: { dict: Dq4Dictionary; uses: SkillUse[]; go: Go }) {
  return (
    <MoreList
      items={uses}
      limit={8}
      render={(shown) => (
        <ul className="flex flex-col divide-y divide-[var(--border)]">
          {shown.map((u) => (
            <SkillUseRow key={`${u.skill.name}-${u.pt}`} dict={dict} use={u} go={go} />
          ))}
        </ul>
      )}
    />
  );
}

// ---------------------------------------------------------------- 特技

export function MoveView({
  dict,
  move,
  go,
  headingRef,
}: {
  dict: Dq4Dictionary;
  move: Dq4Move;
  go: Go;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const uses = dict.moveSkills.get(move.name) ?? [];
  return (
    <article className="flex flex-col gap-5">
      <Header kind="move" name={move.name} headingRef={headingRef} badges={<span className="badge">{move.cat}</span>}>
        {move.sum && <p className="text-base leading-relaxed">{move.sum}</p>}
      </Header>
      <Facts
        items={[
          ['消費MP', move.mp || '―'],
          ['対象', move.target ?? '―'],
          ['属性', move.el ?? 'なし'],
          ['威力', move.power ?? '―'],
        ]}
      />
      <Section title="覚えるスキル" count={uses.length}>
        {uses.length > 0 ? <SkillUses dict={dict} uses={uses} go={go} /> : <Empty>このデータには、覚えるスキルが載っていません。</Empty>}
        <Link href={byMovesHref([move.name])} className="btn btn-outline self-start text-sm">
          ほかの特技も一緒に覚えるスキルを探す
        </Link>
      </Section>
      <Source dict={dict} path={`ability/${move.slug}.html`} />
    </article>
  );
}

// ---------------------------------------------------------------- スキル

function evolutionText(from: string[], need: number | null): string {
  if (from.length === 1) return 'を最大まで振る';
  if (need === from.length) return `の${from.length}つとも最大まで振る`;
  return `のうち、どれか${need ?? '?'}つを最大まで振る`;
}

export function SkillView({
  dict,
  skill,
  go,
  headingRef,
}: {
  dict: Dq4Dictionary;
  skill: Dq4Skill;
  go: Go;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const holders = dict.skillMonsters.get(skill.name) ?? [];
  const scouts = dict.skillScouts.get(skill.name) ?? [];
  const next = dict.skillNext.get(skill.name) ?? [];
  const stages = skill.stages ?? [];
  return (
    <article className="flex flex-col gap-5">
      <Header
        kind="skill"
        name={skill.name}
        headingRef={headingRef}
        badges={
          <>
            <span className="badge">{skill.cat}</span>
            {skill.max && <span className="badge tabular-nums">最大{skill.max}pt</span>}
            {skill.shou && <span className="badge">証で覚える</span>}
          </>
        }
      />

      <Section title="覚える特技・効果" count={stages.length}>
        {stages.length > 0 ? (
          <ol className="flex flex-col divide-y divide-[var(--border)]">
            {stages.map((st) => {
              const move = st.type === 'move' ? dict.moves.get(st.name) : undefined;
              return (
                <li key={`${st.pt}-${st.name}`} className="flex items-start gap-3 py-2">
                  <span className="w-12 shrink-0 pt-0.5 text-right text-sm font-bold tabular-nums">{st.pt}pt</span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      {st.type === 'effect' ? (
                        <span className="font-semibold">{st.name}</span>
                      ) : (
                        <EntryLink kind={st.type} name={st.name} go={go} />
                      )}
                      <span className="text-xs text-[var(--muted)]">{st.kind}</span>
                    </span>
                    {(move || st.power) && (
                      <span className="text-xs text-[var(--muted)]">
                        {[move && `MP${move.mp}`, move?.target, move?.el, st.power].filter(Boolean).join('・')}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <Empty>中身はまだ出典で確認中です。</Empty>
        )}
      </Section>

      {(skill.from || next.length > 0) && (
        <Section title="スキルの進化">
          <ul className="flex flex-col gap-2 text-sm">
            {skill.from?.map((evo) => (
              <li key={evo.from.join()}>
                <span className="text-[var(--muted)]">作り方：</span>
                {evo.from.map((f, i) => (
                  <span key={f}>
                    {i > 0 && '・'}
                    {dict.skills.has(f) ? <EntryLink kind="skill" name={f} go={go} /> : <span>{f}</span>}
                  </span>
                ))}
                {evolutionText(evo.from, evo.need)}
              </li>
            ))}
            {next.map((n) => (
              <li key={n.to}>
                <span className="text-[var(--muted)]">進化先：</span>
                <EntryLink kind="skill" name={n.to} go={go} />
                {n.partners.length > 0 && (
                  <span>
                    （
                    {n.partners.map((p, i) => (
                      <span key={p}>
                        {i > 0 && '・'}
                        {dict.skills.has(p) ? <EntryLink kind="skill" name={p} go={go} /> : p}
                      </span>
                    ))}
                    {n.need === n.partners.length + 1 ? 'も最大まで' : 'のどれか1つも最大まで'}）
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="はじめから持っているモンスター" count={holders.length}>
        {holders.length > 0 ? (
          <MoreList items={holders} limit={24} render={(shown) => <MonsterChips list={shown} go={go} />} />
        ) : (
          <Empty>{skill.shou ? 'いません（証で覚えさせる）。' : 'いません（配合・進化で作る）。'}</Empty>
        )}
      </Section>

      {skill.ways && skill.ways.length > 0 && (
        <Section title="証・タマゴなどでの手に入れ方">
          <ul className="flex flex-col gap-0.5 text-sm">
            {skill.ways.map((w, i) => (
              <li key={i}>
                <span className="text-[var(--muted)]">{w.how}</span>
                {w.at && <span className="ml-2 font-semibold">{w.at}</span>}
                {w.note && <span className="ml-2 tabular-nums">{w.note}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {scouts.length > 0 && (
        <Section title="スカウトしたとき2つ目に持っていることがある" count={scouts.length}>
          <MoreList items={scouts} limit={24} render={(shown) => <MonsterChips list={shown} go={go} />} />
        </Section>
      )}
      <Source dict={dict} path={`skill/${skill.slug}.html`} />
    </article>
  );
}

// ---------------------------------------------------------------- 特性

/** 強化の素材と、それぞれをもらえるモンスター探検隊の探検先（「愁嘆の魔巣・入口」のように名前に「・」が入るので「、」で区切る） */
function AccessoryMaterials({ dict, mats }: { dict: Dq4Dictionary; mats: [string, number][] }) {
  const best = bestExpeditions(dict, mats.map(([name]) => name));
  return (
    <>
      <ul className="flex flex-col divide-y divide-[var(--border)]">
        {mats.map(([name, n]) => (
          <li key={name} className="flex flex-col gap-0.5 py-1.5 text-sm">
            <span>
              <span className="font-semibold">{name}</span>
              <span className="ml-1 font-bold tabular-nums">×{n}</span>
            </span>
            <span className="text-xs text-[var(--muted)]">
              探検隊：{materialPlaces(dict, name).map((e) => e.place).join('、') || 'もらえる探検先なし'}
            </span>
          </li>
        ))}
      </ul>
      {mats.length > 1 && best.count > 1 && (
        <p className="rounded-lg bg-[var(--surface-selected)] px-3 py-2 text-sm">
          まとめて集めるなら：<b>{best.places.map((e) => e.place).join('、')}</b>
          （{best.count === mats.length ? `${mats.length}種とも` : `${mats.length}種のうち${best.count}種`}もらえる）
        </p>
      )}
      <Link href="/dqm4/materials" className="locate-link self-start text-sm">
        探検隊の素材の一覧を見る
      </Link>
    </>
  );
}

/** 特性を持つモンスターを、使えるようになるレベルごとにまとめて出す */
function HolderGroups({ list, go }: { list: TraitHolder[]; go: Go }) {
  const groups = new Map<number, Dq4Monster[]>();
  for (const h of list) groups.set(h.lv, [...(groups.get(h.lv) ?? []), h.monster]);
  return (
    <>
      {[...groups].map(([lv, monsters]) => (
        <div key={lv} className="flex flex-col gap-1.5">
          <h4 className="text-xs font-semibold text-[var(--muted)]">
            {traitWhen(lv, false)} <span className="font-normal tabular-nums">{monsters.length}体</span>
          </h4>
          <MoreList items={monsters} limit={24} render={(shown) => <MonsterChips list={shown} go={go} />} />
        </div>
      ))}
    </>
  );
}

export function TraitView({
  dict,
  trait,
  go,
  headingRef,
}: {
  dict: Dq4Dictionary;
  trait: Dq4Trait;
  go: Go;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { both, largeOnly } = traitHoldersBySize(dict, trait.name);
  const uses = dict.traitSkills.get(trait.name) ?? [];
  return (
    <article className="flex flex-col gap-5">
      <Header kind="trait" name={trait.name} headingRef={headingRef} badges={<span className="badge">{trait.cat}</span>}>
        {trait.sum && <p className="text-base leading-relaxed">{trait.sum}</p>}
      </Header>
      {uses.length > 0 && (
        <Section title="覚えるスキル" count={uses.length}>
          <SkillUses dict={dict} uses={uses} go={go} />
        </Section>
      )}
      {trait.acc && (
        <Section title="アクセサリーに付けられる">
          <p className="text-sm">
            アクセサリー強化屋で <span className="font-bold tabular-nums">{trait.acc.gold.toLocaleString('ja-JP')}G</span> と、次の素材。
          </p>
          <AccessoryMaterials dict={dict} mats={trait.acc.mats} />
          <p className="text-xs text-[var(--muted)]">強化は1つのアクセサリーに2回まで。付けた特性は外せません。</p>
        </Section>
      )}
      {both.length + largeOnly.length === 0 ? (
        <Section title="持っているモンスター" count={0}>
          <Empty>
            この特性を持つモンスターはいません
            {trait.acc ? '（アクセサリーに付けて使う）' : uses.length > 0 ? '（スキルで覚える）' : ''}。
          </Empty>
        </Section>
      ) : (
        <>
          <Link href={buildHref(trait.name)} className="btn btn-outline self-start text-sm">
            ほかの特性・ステータスで比べて選ぶ
          </Link>
          <Section title="S でも L でも使えるモンスター" count={both.length}>
            {both.length > 0 ? <HolderGroups list={both} go={go} /> : <Empty>いません。</Empty>}
          </Section>
          <Section title="L サイズのときだけ使えるモンスター" count={largeOnly.length}>
            {largeOnly.length > 0 ? <HolderGroups list={largeOnly} go={go} /> : <Empty>いません。</Empty>}
          </Section>
        </>
      )}
      <Source dict={dict} path={`trait/${trait.slug}.html`} />
    </article>
  );
}

// ---------------------------------------------------------------- モンスター

const RES_ORDER = ['弱点', '軽減', '激減', '無効', '回復'] as const;
const RES_STYLE: Record<string, string> = {
  弱点: 'badge-ng',
  軽減: 'badge-info',
  激減: 'badge-info',
  無効: 'badge-ok',
  回復: 'badge-ok',
};

function Resist({ items }: { items: ResistItem[] }) {
  const groups = RES_ORDER.map((label) => [label, items.filter((x) => x.label === label)] as const).filter(
    ([, list]) => list.length > 0,
  );
  return (
    <div className="flex flex-col gap-2">
      <dl className="flex flex-col gap-2">
        {groups.map(([label, list]) => (
          <div key={label} className="flex items-start gap-2">
            <dt className="w-10 shrink-0 pt-1 text-xs font-semibold text-[var(--muted)]">{label}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {list.map((x) => (
                <span key={x.key} className={`${RES_STYLE[label]} tabular-nums`}>
                  {x.key}
                  <span className="ml-1 text-[0.7rem] font-normal">{x.value}</span>
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-[var(--muted)]">書いていないものは「普通」（数字は耐性の値）。</p>
    </div>
  );
}

const STAT_LABELS = ['最大HP', '最大MP', '攻撃力', '守備力', 'すばやさ', 'かしこさ'];

/** 基礎値と、S・L サイズにしたときの能力の上限を並べる */
function Stats({ monster }: { monster: Dq4Monster }) {
  const base = Object.values(monster.cap);
  const s = monster.capS ?? base;
  const l = monster.capL;
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const rows = [...STAT_LABELS.map((label, i) => [label, base[i], s[i], l?.[i]] as const), ['合計', sum(base), sum(s), l && sum(l)] as const];
  return (
    <>
      <table className="w-full max-w-md text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
            <th scope="col" className="py-1.5 text-left font-normal">
              能力
            </th>
            <th scope="col" className="py-1.5 text-right font-semibold text-[var(--foreground)]">
              基礎値
            </th>
            <th scope="col" className="py-1.5 text-right font-normal">
              S の上限
            </th>
            <th scope="col" className="py-1.5 text-right font-normal">
              L の上限
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)] tabular-nums">
          {rows.map(([label, b, sv, lv]) => (
            <tr key={label}>
              <th scope="row" className="py-1.5 text-left font-normal">
                {label}
              </th>
              <td className="py-1.5 text-right font-bold">{b.toLocaleString('ja-JP')}</td>
              <td className="py-1.5 text-right">{sv.toLocaleString('ja-JP')}</td>
              <td className="py-1.5 text-right">{lv?.toLocaleString('ja-JP') ?? '―'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-[var(--muted)]">
        性格・＋値・配合の系統ボーナスは入れていない値。「1～2回行動」などを使えるサイズでは、その分だけ上限が下がる。
      </p>
    </>
  );
}

function ParentView({ p, dict, go }: { p: Dq4Parent; dict: Dq4Dictionary; go: Go }) {
  if ('m' in p) {
    const m = dict.monsters.get(p.m);
    return m ? <MonsterChip monster={m} go={go} /> : <span className="text-sm">{p.m}</span>;
  }
  if ('fam' in p) {
    return (
      <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--surface-selected)] py-1 pl-1 pr-2 text-sm">
        <FamilyMark familyId={p.fam} size="xs" />
        {FAMILY_LABEL[p.fam] ?? p.fam}のどれか
      </span>
    );
  }
  return <span className="text-sm">{p.text}</span>;
}

export function MonsterView({
  dict,
  monster,
  go,
  headingRef,
}: {
  dict: Dq4Dictionary;
  monster: Dq4Monster;
  go: Go;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const [size, setSize] = useState<'S' | 'L'>(monster.size === 'L' ? 'L' : 'S');
  const skill = monster.skill ? dict.skills.get(monster.skill) : undefined;
  const makes = dict.monsterMakes.get(monster.name) ?? [];
  const field = monster.get?.find((g) => g.how === 'field');
  const breed = monster.get?.find((g) => g.how === 'breed');
  const others = monster.get?.filter((g) => g.how === 'other') ?? [];
  const res = monster.res ? unpackResist(monster.res, size) : null;
  const fam = FAMILY_LABEL[monster.fam] ?? '';
  const sizeId = useId();

  return (
    <article className="flex flex-col gap-5">
      <Header kind="monster" name={monster.name} headingRef={headingRef}>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="tabular-nums text-[var(--muted)]">No.{monster.no}</span>
          <span className="inline-flex items-center gap-1">
            <FamilyMark familyId={monster.fam} size="xs" />
            {fam}
          </span>
          <span className="font-semibold">{monster.rank}ランク</span>
          <span>{monster.size}サイズ</span>
        </p>
      </Header>

      <Section title="スキル">
        {skill ? (
          <div className="flex flex-col gap-1">
            <EntryLink kind="skill" name={skill.name} go={go} />
            {skill.stages && (
              <p className="text-xs text-[var(--muted)]">
                {skill.stages
                  .filter((s) => s.type === 'move')
                  .map((s) => s.name)
                  .join('・')}
              </p>
            )}
          </div>
        ) : (
          <Empty>{monster.skill ?? '載っていません'}</Empty>
        )}
        {monster.scout2 && monster.scout2.length > 0 && (
          <p className="text-sm">
            <span className="text-[var(--muted)]">スカウトしたときの2つ目（どれか1つ）：</span>
            {monster.scout2.map((s, i) => (
              <span key={s}>
                {i > 0 && '・'}
                <EntryLink kind="skill" name={s} go={go} />
              </span>
            ))}
          </p>
        )}
      </Section>

      <Section title="特性" count={monster.traits?.length ?? 0}>
        <ul className="flex flex-col divide-y divide-[var(--border)]">
          {monster.traits?.map((t) => {
            const tr = dict.traits.get(t.name);
            return (
              <li key={`${t.name}-${t.lv}`} className="flex items-start gap-3 py-2">
                <span className="w-24 shrink-0 pt-0.5 text-xs text-[var(--muted)]">{traitWhen(t.lv, Boolean(t.l))}</span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <EntryLink kind="trait" name={t.name} go={go} />
                  {tr?.sum && <span className="text-xs text-[var(--muted)]">{tr.sum}</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {monster.traits?.some((t) => t.l) && (
          <p className="text-xs text-[var(--muted)]">（L）は L サイズのときに使える特性。</p>
        )}
      </Section>

      {res && (
        <Section title="耐性">
          {/* S と L で耐性が違うモンスターだけ、サイズを切り替えられるようにする */}
          {monster.res?.l && (
            <div role="group" aria-labelledby={sizeId} className="flex items-center gap-2">
              <span id={sizeId} className="text-xs text-[var(--muted)]">
                サイズ
              </span>
              {(['S', 'L'] as const).map((s) => (
                <button key={s} type="button" aria-pressed={size === s} className="chip-toggle" onClick={() => setSize(s)}>
                  {s}サイズ
                </button>
              ))}
            </div>
          )}
          <Resist items={res} />
        </Section>
      )}

      <Section title="入手方法">
        {field && field.how === 'field' ? (
          <ul className="flex flex-col gap-1 text-sm">
            {field.places.map((p) => (
              <li key={`${p.region}-${p.place}`}>
                <span className="text-[var(--muted)]">{p.region}　</span>
                <span className="font-semibold">{p.place}</span>
                <span className="ml-2 text-xs text-[var(--muted)]">{[p.time.join('・'), ...(p.tags ?? [])].filter(Boolean).join('・')}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>フィールドでは出会えません。</Empty>
        )}
        {others.map((o) => o.how === 'other' && <p key={o.title} className="text-sm">{o.title}</p>)}
        {breed && breed.how === 'breed' && breed.recipes.length > 0 && (
          <ul className="flex flex-col gap-2">
            {breed.recipes.map((r, i) => (
              <li key={i} className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-[var(--muted)]">{r.kind}</span>
                {r.grand ? (
                  <span className="flex flex-col gap-1">
                    {r.grand.map((pair, j) => (
                      <span key={j} className="flex flex-wrap items-center gap-1.5 text-sm">
                        <span className="text-xs text-[var(--muted)]">親{j + 1}＝</span>
                        <ParentView p={{ m: pair[0] }} dict={dict} go={go} />
                        <span aria-hidden>×</span>
                        <span className="sr-only">と</span>
                        <ParentView p={{ m: pair[1] }} dict={dict} go={go} />
                        <span className="text-xs text-[var(--muted)]">の子</span>
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center gap-1.5">
                    {r.parents?.map((p, j) => (
                      <span key={j} className="inline-flex items-center gap-1.5">
                        {j > 0 && (
                          <>
                            <span aria-hidden>×</span>
                            <span className="sr-only">と</span>
                          </>
                        )}
                        <ParentView p={p} dict={dict} go={go} />
                      </span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {makes.length > 0 && (
        <Section title="親にして作れるモンスター" count={makes.length}>
          <MoreList
            items={makes}
            limit={12}
            render={(shown) => (
              <ul className="flex flex-col divide-y divide-[var(--border)]">
                {/* 「× 相手 → 生まれるモンスター」の式の形で見せる（4体配合は、ほかの祖父母3体と） */}
                {shown.map((u, i) => (
                  <li key={`${u.child.name}-${i}`} className="flex flex-col gap-1 py-2">
                    <span className="text-xs text-[var(--muted)]">{u.kind}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span aria-hidden className="text-[var(--muted)]">
                        ×
                      </span>
                      <span className="sr-only">{u.others.length === 1 ? 'と配合すると' : 'ほかの祖父母'}</span>
                      {u.others.map((p, j) => (
                        <ParentView key={j} p={p} dict={dict} go={go} />
                      ))}
                      <span aria-hidden className="text-[var(--muted)]">
                        →
                      </span>
                      <span className="sr-only">から、</span>
                      <MonsterChip monster={u.child} go={go} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          />
        </Section>
      )}

      <Section title="基礎値と能力の上限">
        <Stats monster={monster} />
        <Link href={`/dqm4/lineage?m=${encodeURIComponent(monster.name)}`} className="btn btn-outline self-start text-sm">
          系統ボーナスで上限を上げる
        </Link>
      </Section>
      <Source dict={dict} path={`monster/${monster.slug}.html`} />
    </article>
  );
}
