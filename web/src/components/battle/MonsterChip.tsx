// 対戦ノートのモンスター表示。名前・系統アイコン・系統色だけで表す。
// 公式のモンスター画像は使わない（公開するため。DQM4 のガイドラインは公式画像の転載・配布を禁止している）。
import { FamilyIcon } from '@/components/FamilyIcon';
import { familyBackground, familyColor } from '@/components/MonsterBadges';
import { FAMILY_NAMES } from '@/lib/battle/types';
import type { MonsterInfo } from '@/lib/battle/monsters';

const NEUTRAL = '#5b6478';

export function MonsterChip({
  info,
  name,
  onRemove,
  onClick,
  compact = false,
}: {
  /** 系統が分からない名前は info なしで渡す（灰色で表示） */
  info: MonsterInfo | null;
  name: string;
  onRemove?: () => void;
  onClick?: () => void;
  compact?: boolean;
}) {
  const familyId = info?.familyId ?? '';
  const color = info ? familyColor(familyId) : NEUTRAL;
  const label = info ? FAMILY_NAMES[familyId] : '系統未登録';
  const body = (
    <>
      <span
        className={`family-chip ${compact ? 'h-5 w-5' : 'h-6 w-6'}`}
        style={{ background: color, color: '#ffffff' }}
        title={label}
      >
        {info && <FamilyIcon familyId={familyId} className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />}
      </span>
      <span className={`truncate font-semibold ${compact ? 'text-xs' : 'text-sm'}`}>{name}</span>
      {info?.size === 'L' && (
        <span
          className="rounded border bg-white px-1 text-[10px] font-bold leading-4"
          style={{ borderColor: color, color: 'var(--foreground)' }}
          title="L サイズ（2枠）"
        >
          L
        </span>
      )}
      <span className="sr-only">（{label}）</span>
    </>
  );

  const style = {
    background: info ? familyBackground(familyId) : '#f4f6fb',
    borderColor: color,
  };
  const base = `inline-flex max-w-full items-center gap-1.5 rounded-full border ${
    compact ? 'py-0.5 pl-0.5 pr-2' : 'py-1 pl-1 pr-2.5'
  }`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${base} min-h-11 transition hover:shadow-md active:translate-y-px`}
        style={style}
      >
        {body}
      </button>
    );
  }

  return (
    <span className={base} style={style}>
      {body}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="-my-2 -mr-2 grid h-11 w-9 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:text-[var(--foreground)]"
          aria-label={`${name} を外す`}
          title="外す"
        >
          ✕
        </button>
      )}
    </span>
  );
}
