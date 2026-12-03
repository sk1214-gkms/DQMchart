'use client';
// React Flow用のモンスターノード。配合の親子は「親が上・子が下」で接続する。
// 枠線＝配合の状態（色・線種＋文字のバッジ）、左端の帯＝系統（役割の違う情報を色で混ぜない）。
import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import type { Orientation } from '@/components/Orientation';

/**
 * ok=配合成立（自動チャートでは「配合で作る」）／ng=その親からは作れない／warn=親が足りない／
 * wild=配合せず直接入手／none=まだ判定できない／mid=4体配合の途中で作る子（種族は自由）
 */
export type MonsterNodeStatus = 'ok' | 'ng' | 'warn' | 'wild' | 'none' | 'mid';

export type MonsterNodeData = {
  label: string;
  sub: string;
  status: MonsterNodeStatus;
  /** 状態を文字で示すバッジ。省略すると状態ごとの既定（エディタ向けの文言）を出す */
  badge?: string;
  /** 何体必要か。2以上なら「×N」のチップを出す */
  count?: number;
  /** 系統の識別色。指定があればノード左端に帯で表示する */
  familyColor?: string;
  rank?: string;
  /** フロー図の向き。縦なら上下、横なら左右に接続点を置く */
  orientation?: Orientation;
  /** 押すと配合手順を開閉できるノードか */
  expandable?: boolean;
  /** 配合手順を開いている（直接入手に戻せる）か */
  expanded?: boolean;
  /** 開閉ボタンを押したとき */
  onToggle?: (monsterId: string) => void;
  /** 見るだけの図。線をつなぐ丸（接続点）を見せない */
  readOnly?: boolean;
  /** エディタでの検証・保存用。自動生成ツリーでは開閉の対象を表す */
  monsterId?: string;
};

export type MonsterFlowNode = Node<MonsterNodeData, 'monster'>;

/** 状態ごとの既定のバッジ文言（色だけで伝えないため、必ず文字でも出す） */
export const statusBadge: Record<MonsterNodeStatus, string> = {
  ok: '✓ 成立',
  ng: '✕ 作れない',
  warn: '親が不足',
  wild: '直接入手',
  none: '配合が必要',
  mid: '中間',
};

// 枠の色・線種で状態を表す。地は白に揃え、作れないものと中間だけ地の色を変える
const frameStyles: Record<MonsterNodeStatus, string> = {
  ok: 'border-[var(--status-ok)] bg-white',
  ng: 'border-[var(--status-ng)] bg-[var(--status-ng-bg)]',
  warn: 'border-[var(--status-warn)] bg-white',
  wild: 'border-[var(--status-info)] bg-white',
  none: 'border-[var(--border)] bg-white',
  mid: 'border-dashed border-[var(--muted)] bg-[var(--surface-sunken)]',
};

const badgeStyles: Record<MonsterNodeStatus, string> = {
  ok: 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]',
  ng: 'bg-white text-[var(--status-ng)]',
  warn: 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]',
  wild: 'bg-[var(--surface-sunken)] text-[var(--status-info)]',
  none: 'bg-[var(--surface-sunken)] text-[var(--muted)]',
  mid: 'bg-white text-[var(--muted)]',
};

/**
 * 画像として書き出すときに使う実際の色（CSS変数は SVG の中で解決されないため値で持つ。
 * globals.css の --status-* / --surface-* と同じ値にすること）
 */
export const statusColors: Record<
  MonsterNodeStatus,
  { border: string; bg: string; text: string; badgeBg: string; dashed?: boolean }
> = {
  ok: { border: '#157f4d', bg: '#ffffff', text: '#157f4d', badgeBg: '#eaf6ef' },
  ng: { border: '#c92a2a', bg: '#fdecec', text: '#c92a2a', badgeBg: '#ffffff' },
  warn: { border: '#b45309', bg: '#ffffff', text: '#b45309', badgeBg: '#fdf4e6' },
  wild: { border: '#1c6fb8', bg: '#ffffff', text: '#1c6fb8', badgeBg: '#eef1f8' },
  none: { border: '#dfe3ee', bg: '#ffffff', text: '#5b6478', badgeBg: '#eef1f8' },
  mid: { border: '#5b6478', bg: '#eef1f8', text: '#5b6478', badgeBg: '#ffffff', dashed: true },
};

// 接続点は指でも掴めるよう既定より大きくする
const handleClass = '!h-4 !w-4 !border-2 !border-[var(--action)] !bg-white';
// 見るだけの図では線の端の位置を決めるためだけに置き、見せない
const hiddenHandleClass = '!h-px !w-px !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0';

function MonsterNodeView({ data, selected }: NodeProps<MonsterFlowNode>) {
  // 横向きのときは左から右へ流れるよう接続点を左右に置く
  const horizontal = data.orientation === 'horizontal';
  const targetPosition = horizontal ? Position.Left : Position.Top;
  const sourcePosition = horizontal ? Position.Right : Position.Bottom;
  const badge = data.badge ?? statusBadge[data.status];
  const handle = data.readOnly ? hiddenHandleClass : handleClass;

  return (
    <div
      // 入手方法の説明が長いモンスターがいるので幅に上限を付ける。
      // 上限が無いとノードが極端に横長になり、隣のノードと重なって図が読めなくなる
      className={`relative w-48 overflow-hidden rounded-lg border-2 py-2 pl-4 pr-2.5 text-xs shadow-[var(--shadow-card)] ${
        frameStyles[data.status]
      } ${selected ? 'ring-2 ring-[var(--action)] ring-offset-1' : ''}`}
    >
      {data.familyColor && (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-1.5"
          style={{ background: data.familyColor }}
        />
      )}
      <Handle type="target" position={targetPosition} className={handle} isConnectable={!data.readOnly} />
      <div className="flex items-start gap-1.5">
        <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-[var(--foreground)]">
          {data.label}
        </span>
        {data.count !== undefined && data.count > 1 && (
          <span className="badge shrink-0 font-bold tabular-nums">×{data.count}</span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span
          className={`whitespace-nowrap rounded px-1 text-xs font-bold leading-5 ${badgeStyles[data.status]}`}
        >
          {badge}
        </span>
        {data.sub.split('\n')[0] && (
          <span className="text-xs leading-snug text-[var(--muted)]">{data.sub.split('\n')[0]}</span>
        )}
      </div>
      {data.sub.split('\n').slice(1).map((line, i) => (
        <div key={i} className="mt-0.5 text-xs leading-snug text-[var(--muted)]">
          {line}
        </div>
      ))}
      {data.expandable && data.monsterId && (
        <button
          type="button"
          // ノードはつかんで動かせない設定でも、念のためドラッグ・パンの対象から外す。
          // ノード自体は押せない（pointer-events: none）ので、ボタンだけ押せるように戻す
          className="nodrag nopan pointer-events-auto mt-1.5 flex min-h-9 w-full items-center justify-center gap-1 rounded-md border bg-white px-1.5 text-xs font-semibold text-[var(--action)] transition-colors hover:bg-[var(--surface-hover)]"
          style={{ borderColor: 'var(--border)' }}
          aria-expanded={Boolean(data.expanded)}
          aria-label={`${data.label}：${data.expanded ? '配合をやめて直接入手に戻す' : '配合で作る手順を開く'}`}
          onClick={() => data.monsterId && data.onToggle?.(data.monsterId)}
        >
          <svg
            viewBox="0 0 24 24"
            className={`h-3.5 w-3.5 transition-transform ${data.expanded ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            focusable="false"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
          {data.expanded ? '直接入手に戻す' : '配合で作る手順を開く'}
        </button>
      )}
      <Handle type="source" position={sourcePosition} className={handle} isConnectable={!data.readOnly} />
    </div>
  );
}

// 図のノードは数が多いので、中身が変わらないときは描き直さない（大きさを測ったあとの再描画など）
export const MonsterNode = memo(MonsterNodeView);

export const nodeTypes = { monster: MonsterNode };
