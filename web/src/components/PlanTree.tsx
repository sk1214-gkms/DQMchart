'use client';
// 配合手順をツリー形式で表示する。
// 手数が多いモンスターは番号付きの一覧だと構造が追えないため、
// 親子関係をそのままインデントで見せる。
// 同じモンスターが再び出てきたときは中身を畳んで「上と同じ」にまとめる（押すと最初の行へ移る）。
//
// 枝の線は CSS の枠線で引く（罫線文字だと行が折り返したときに線が途切れ、読み上げも「縦線」になる）。
// 「文字でコピー」だけは、貼り付け先で形が分かるよう罫線文字のテキストにする。
import { useMemo, useRef, useState } from 'react';
import type { BreedingPlan, Monster, TitleData } from '@/lib/engine/types';
import { Icon } from '@/components/Icon';
import { acquisitionLabel, familyName } from '@/components/MonsterBadges';
import { announce } from '@/lib/announce';

const METHOD_LABEL: Record<string, string> = {
  normal: '通常配合',
  special: '特殊配合',
  quad: '4体配合',
};

/**
 * 入手方法の説明はいくつも並んでいることがあるので、ツリーでは先頭の1つだけ出す。
 * 「夢見るタマゴ(金/虹)」のように括弧の中に区切り文字が入ることがあるため、
 * 括弧の外にある区切りだけで切る。
 */
function firstDetail(detail: string): string {
  let depth = 0;
  for (let i = 0; i < detail.length; i++) {
    const c = detail[i];
    if (c === '（' || c === '(') depth += 1;
    else if (c === '）' || c === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (c === '／' || c === '/' || c === '。')) return detail.slice(0, i).trim();
  }
  return detail.trim();
}

function howToGet(m: Monster): string {
  return m.acquisitionDetail ? firstDetail(m.acquisitionDetail) : `${acquisitionLabel(m.acquisition)}で入手`;
}

/** ツリーの1つの枝 */
type TreeNode = {
  plan: BreedingPlan;
  count: number;
  /** 2回目以降に出てきた配合（中身は最初の1回目を見る） */
  repeated: boolean;
  children: TreeNode[];
};

/**
 * 直接入手できるモンスターを「配合で作る」に切り替えたもの（図で開いた素材）を反映するための関数。
 * 渡さなければ計画のまま表示する。
 */
export type PlanResolver = (plan: BreedingPlan, ancestorIds: Set<string>) => BreedingPlan;

/** 何回も出てくるモンスターは2回目以降を畳んで、ツリー全体を小さくする */
function buildTree(plan: BreedingPlan, resolve?: PlanResolver): TreeNode {
  const expandedOnce = new Set<string>();

  const walk = (raw: BreedingPlan, count: number, ancestors: Set<string>): TreeNode => {
    const p = resolve ? resolve(raw, ancestors) : raw;
    const repeated = p.kind === 'breed' && expandedOnce.has(p.monster.id);
    const node: TreeNode = { plan: p, count, repeated, children: [] };
    if (p.kind !== 'breed' || repeated) return node;
    expandedOnce.add(p.monster.id);

    // 同じモンスターが複数要る場合は1行にまとめる（同じ素材なら手順も同じため）
    const groups: Array<{ plan: BreedingPlan; count: number }> = [];
    for (const parent of p.parents) {
      const same = groups.find((g) => g.plan.monster.id === parent.monster.id);
      if (same) same.count += 1;
      else groups.push({ plan: parent, count: 1 });
    }
    const next = new Set(ancestors).add(p.monster.id);
    node.children = groups.map((g) => walk(g.plan, g.count, next));
    return node;
  };

  return walk(plan, 1, new Set());
}

/** 文字でコピーするときの形（罫線文字で枝を描く） */
function toText(root: TreeNode): string {
  const lines: string[] = [];
  const describe = (n: TreeNode) => {
    const m = n.plan.monster;
    const name = n.count > 1 ? `${m.name} ×${n.count}` : m.name;
    if (n.repeated) return `${name}（上と同じ）`;
    if (n.plan.kind === 'wild') return `${name}（${howToGet(m)}）`;
    return `${name}（${METHOD_LABEL[n.plan.method] ?? '配合'}）`;
  };
  const walk = (n: TreeNode, prefix: string, isLast: boolean, depth: number) => {
    const connector = depth === 0 ? '' : isLast ? '└─ ' : '├─ ';
    lines.push(prefix + connector + describe(n));
    const childPrefix = depth === 0 ? '' : prefix + (isLast ? '   ' : '│  ');
    n.children.forEach((c, i) => walk(c, childPrefix, i === n.children.length - 1, depth + 1));
  };
  walk(root, '', true, 0);
  return lines.join('\n');
}

export type TreeChecklist = {
  got: Set<string>;
  made: Set<string>;
  onToggle: (kind: 'got' | 'made', monsterId: string, on: boolean) => void;
};

/** チェック欄。見た目は 36px でも、押せる範囲は縦 44px にする（.chip-toggle と同じ考え方） */
function CheckCell({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']">
      <input
        type="checkbox"
        className="h-5 w-5 cursor-pointer accent-[var(--action)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
    </label>
  );
}

function Branch({
  node,
  data,
  checklist,
  onLocate,
  onJump,
  isRoot,
}: {
  node: TreeNode;
  data: TitleData;
  checklist?: TreeChecklist;
  onLocate?: (monsterId: string) => void;
  /** 「上と同じ手順」を押したとき、最初に出てきた同じモンスターの行へ移る */
  onJump: (monsterId: string) => void;
  isRoot?: boolean;
}) {
  const m = node.plan.monster;
  const wild = node.plan.kind === 'wild';
  const first = node.plan.kind === 'breed' && !node.repeated;
  const done = checklist
    ? wild
      ? checklist.got.has(m.id)
      : checklist.made.has(m.id)
    : false;

  return (
    <li
      className={
        isRoot
          ? ''
          : // 親から伸びる線: 上から自分の行の中ほどまで「└」を描き、最後の子以外は下まで縦線を伸ばす
            "relative pl-3.5 before:absolute before:left-0 before:top-0 before:h-4 before:w-2.5 before:rounded-bl-md before:border-b-2 before:border-l-2 before:border-[color-mix(in_srgb,var(--muted)_40%,white)] before:content-[''] after:absolute after:bottom-0 after:left-0 after:top-0 after:border-l-2 after:border-[color-mix(in_srgb,var(--muted)_40%,white)] after:content-[''] last:after:hidden"
      }
    >
      <div
        // 配合で作るモンスターの最初の行。「上と同じ手順」から飛んでくる先（少しの間だけ色で示す）
        data-tree-first={first ? m.id : undefined}
        tabIndex={first && !onLocate ? -1 : undefined}
        className="-mx-1 flex items-start gap-1 rounded-md px-1 transition-[background-color,box-shadow] duration-300 data-[flash=true]:bg-[var(--surface-selected)] data-[flash=true]:shadow-[0_0_0_2px_var(--action)]"
      >
        <div
          className={`min-w-[9rem] flex-1 py-1.5 leading-snug ${
            node.repeated || done ? 'text-[var(--muted)]' : ''
          }`}
        >
          <span className="mr-1.5 inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 align-middle">
            {onLocate ? (
              <button
                type="button"
                data-locate={m.id}
                onClick={() => onLocate(m.id)}
                // 「上と同じ手順」と並ぶ行は、どちらも押せる高さを 24px 以上にして隣と離す（WCAG 2.5.8）
                className={`locate-link text-sm ${node.repeated ? 'inline-flex min-h-6 items-center' : 'font-semibold'}`}
              >
                {m.name}
                <span className="sr-only">（図で場所を見る）</span>
              </button>
            ) : (
              <span className={`text-sm ${node.repeated ? '' : 'font-semibold'}`}>{m.name}</span>
            )}
            {node.count > 1 && <span className="badge font-bold tabular-nums">×{node.count}</span>}
            {node.repeated ? (
              <button
                type="button"
                onClick={() => onJump(m.id)}
                className="locate-link ml-1 inline-flex min-h-6 items-center gap-0.5 text-xs text-[var(--action)]"
              >
                <Icon name="chevron-right" className="h-3.5 w-3.5 -rotate-90" />
                上と同じ手順
                <span className="sr-only">（最初に出てくる{m.name}の行へ移る）</span>
              </button>
            ) : node.plan.kind === 'breed' ? (
              <span className="badge-info">{METHOD_LABEL[node.plan.method] ?? '配合'}</span>
            ) : null}
          </span>
          <span className="whitespace-nowrap text-xs text-[var(--muted)]">
            {m.rank}・{familyName(data, m.familyId)}
          </span>
          {wild && !node.repeated && (
            <span className="block text-xs text-[var(--muted)]">{howToGet(m)}</span>
          )}
        </div>
        {checklist &&
          (node.repeated ? (
            <span className="w-9 shrink-0" aria-hidden />
          ) : (
            <CheckCell
              label={wild ? `${m.name}を集めた` : `${m.name}を作った`}
              checked={done}
              onChange={(on) => checklist.onToggle(wild ? 'got' : 'made', m.id, on)}
            />
          ))}
      </div>
      {node.children.length > 0 && (
        <ul className="ml-1.5">
          {node.children.map((c, i) => (
            <Branch
              key={`${c.plan.monster.id}-${i}`}
              node={c}
              data={data}
              checklist={checklist}
              onLocate={onLocate}
              onJump={onJump}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function PlanTree({
  plan,
  data,
  resolve,
  checklist,
  onLocate,
}: {
  plan: BreedingPlan;
  data: TitleData;
  /** 図で「配合で作る」に切り替えた素材を反映する */
  resolve?: PlanResolver;
  /** 集めた・作ったのチェックを付けられるようにする */
  checklist?: TreeChecklist;
  /** 名前を押したとき、図でそのモンスターの場所を見せる */
  onLocate?: (monsterId: string) => void;
}) {
  const tree = useMemo(() => buildTree(plan, resolve), [plan, resolve]);
  const regionRef = useRef<HTMLDivElement>(null);

  /** 「上と同じ手順」から、最初に出てきた同じモンスターの行へ移る（名前のボタンにフォーカスを置く） */
  const jumpTo = (monsterId: string) => {
    const row = regionRef.current?.querySelector<HTMLElement>(
      `[data-tree-first="${CSS.escape(monsterId)}"]`,
    );
    if (!row) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    (row.querySelector<HTMLElement>('button.locate-link') ?? row).focus({ preventScroll: true });
    row.dataset.flash = 'true';
    window.setTimeout(() => delete row.dataset.flash, 2000);
    const name = data.monsters.find((x) => x.id === monsterId)?.name;
    if (name) announce(`最初に出てくる${name}の行へ移りました`);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-[var(--muted)]">
        下の素材から上の目標へ向かって作ります。
        {checklist && '右の四角で、集めた・作ったの印を付けられます。'}
        {onLocate && '名前を押すと図で場所を表示し、'}
        「上と同じ手順」を押すと最初に出てくる行へ移ります。
      </p>
      <div
        ref={regionRef}
        role="region"
        aria-label="配合手順のツリー"
        // 深い段は横にはみ出すことがあるので、キーボードでも横に動かせるようにする
        tabIndex={0}
        className="overflow-x-auto rounded-lg border bg-white px-3 py-2"
        style={{ borderColor: 'var(--border)' }}
      >
        <ul>
          <Branch
            node={tree}
            data={data}
            checklist={checklist}
            onLocate={onLocate}
            onJump={jumpTo}
            isRoot
          />
        </ul>
      </div>
    </div>
  );
}

/**
 * ツリーを罫線文字のテキストでコピーするボタン。
 * 「ツリー／番号順」の切り替えと同じ行に置く（説明の横に並べるとスマホで説明が細い列に押し込まれるため）
 */
export function CopyTreeButton({ plan, resolve }: { plan: BreedingPlan; resolve?: PlanResolver }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toText(buildTree(plan, resolve)));
      setCopied(true);
      announce('配合手順を文字でコピーしました');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      announce('コピーできませんでした。画面の文字を選んでコピーしてください。');
    }
  };
  return (
    <button type="button" onClick={copy} className="btn btn-outline shrink-0 text-sm">
      {copied ? 'コピーしました' : '文字でコピーする'}
    </button>
  );
}
