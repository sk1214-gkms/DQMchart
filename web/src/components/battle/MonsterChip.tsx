// 対戦ノートのモンスター表示。名前・系統アイコン・系統色だけで表す。
// 公式のモンスター画像は使わない（公開するため。DQM4 のガイドラインは公式画像の転載・配布を禁止している）。
//
// 系統色は丸いアイコンの地にだけ使い、その上に文字は置かない（明るい系統色の上は読みにくい）。
// チップの地は白・枠は灰にそろえる（系統の淡い色の地にすると、スライム系が「選択中」の淡い青と見分けにくい）。
// 系統名は読み上げ用の文字で添える。
import type { MouseEvent } from 'react';
import { FamilyIcon } from '@/components/FamilyIcon';
import { familyColor, familyOnColor } from '@/components/MonsterBadges';
import { FAMILY_NAMES } from '@/lib/battle/types';
import type { MonsterSize } from '@/lib/battle/types';
import type { MonsterInfo } from '@/lib/battle/monsters';

/** 閉じる・外すの ✕（Icon.tsx と同じ流儀: 24 の枠・線 1.75・currentColor） */
export function CloseIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** 押しても入力欄のフォーカスを外さない（スマホでキーボードを閉じずに続けて選べるように） */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export function MonsterChip({
  info,
  name,
  size,
  onToggleSize,
  onRemove,
  onClick,
  showRank = false,
  compact = false,
  wide = false,
  keepInputFocus = false,
}: {
  /** 系統が分からない名前は info なしで渡す（灰色で表示） */
  info: MonsterInfo | null;
  name: string;
  /** 枠のサイズ。省略時は登録・一覧のサイズ */
  size?: MonsterSize;
  /** 渡すとサイズの切り替え（S｜L）を出す（構築・記録の入力中） */
  onToggleSize?: () => void;
  onRemove?: () => void;
  onClick?: () => void;
  showRank?: boolean;
  compact?: boolean;
  /** 行の幅いっぱいに広げる（選んだ相手の一覧） */
  wide?: boolean;
  /** onClick のチップを押しても入力欄のフォーカスを保つ（名前の候補） */
  keepInputFocus?: boolean;
}) {
  const familyId = info?.familyId ?? '';
  const color = info ? familyColor(familyId) : 'var(--muted)';
  const label = info ? FAMILY_NAMES[familyId] : '系統未登録';
  const shownSize = size ?? info?.size ?? 'S';
  const body = (
    <>
      <span
        className={`family-chip ${compact ? 'h-5 w-5' : 'h-6 w-6'}`}
        style={{ background: color, color: info ? familyOnColor(familyId) : 'var(--surface)' }}
        title={label}
      >
        {info && <FamilyIcon familyId={familyId} className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />}
      </span>
      <span
        className={`truncate font-semibold ${compact ? 'text-xs' : 'text-sm'} ${wide ? 'min-w-0 flex-1 text-left' : ''}`}
      >
        {name}
      </span>
      {showRank && info?.rank && (
        <span className="text-xs font-bold tabular-nums text-[var(--muted)]">{info.rank}</span>
      )}
      {!onToggleSize && shownSize === 'L' && (
        <span aria-hidden className="badge" title="L サイズ（2枠）">
          L
        </span>
      )}
      <span className="sr-only">
        （{label}
        {shownSize === 'L' ? '・L サイズ' : ''}）
      </span>
    </>
  );

  const base = `${wide ? 'flex w-full' : 'inline-flex max-w-full'} items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] ${
    compact ? 'py-0.5 pl-0.5 pr-2' : 'py-1 pl-1 pr-2.5'
  }`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        onMouseDown={keepInputFocus ? keepFocus : undefined}
        className={`${base} min-h-11 transition-[background-color,box-shadow,transform] hover:bg-[var(--surface-hover)] hover:shadow-[var(--shadow-raised)] active:translate-y-px`}
      >
        {body}
      </button>
    );
  }

  const other = shownSize === 'L' ? 'S' : 'L';
  return (
    <span className={`${base} ${onRemove ? 'pr-0' : ''}`}>
      {body}
      {onToggleSize && (
        <button
          type="button"
          onClick={onToggleSize}
          className="-my-2 ml-auto grid h-11 min-w-12 shrink-0 place-items-center px-0.5"
          aria-label={`${name} のサイズ：今は ${shownSize}（${shownSize === 'L' ? '2枠' : '1枠'}）。押すと ${other} に切り替えます`}
          title="サイズを切り替える（L は2枠）"
        >
          {/* 今のサイズの側を紺の地に白文字にする（系統色の上には文字を置かない） */}
          <span
            aria-hidden
            className="flex h-7 overflow-hidden rounded-md border text-xs font-bold"
            style={{ borderColor: 'var(--action)', background: 'var(--surface)' }}
          >
            {(['S', 'L'] as const).map((s) => (
              <span
                key={s}
                className="grid w-6 place-items-center transition-colors"
                style={
                  s === shownSize
                    ? { background: 'var(--action)', color: 'var(--surface)' }
                    : { color: 'var(--muted)' }
                }
              >
                {s}
              </span>
            ))}
          </span>
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className={`-my-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--muted)] transition-colors hover:text-[var(--foreground)] ${
            onToggleSize ? 'ml-2' : 'ml-auto'
          }`}
          aria-label={`${name} を外す`}
          title="外す"
        >
          <CloseIcon />
        </button>
      )}
    </span>
  );
}
