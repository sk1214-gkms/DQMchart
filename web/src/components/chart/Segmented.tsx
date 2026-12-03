'use client';
// 「縦／横」「ツリー／番号順」「手順／素材／図」のような、いくつかから1つを選ぶ切り替え。
// 画面ごとに大きさや色が違うと別の部品に見えるので、チャートまわりはすべてこれを使う。
import type { ReactNode } from 'react';

export type SegmentOption<T extends string> = {
  value: T;
  label: ReactNode;
  /** 見えている文字だけでは足りないとき（件数だけ・アイコンだけなど）の読み上げ名 */
  ariaLabel?: string;
};

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  fullWidth = false,
}: {
  /** まとまりの名前（読み上げ用。例:「図の向き」） */
  label: string;
  value: T;
  options: Array<SegmentOption<T>>;
  onChange: (value: T) => void;
  /** スマホで横幅いっぱいに等分する */
  fullWidth?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${fullWidth ? 'grid w-full sm:w-fit sm:min-w-96' : 'grid w-fit'} grid-flow-col auto-cols-fr gap-0.5 rounded-lg border bg-white p-0.5`}
      style={{ borderColor: 'var(--border)' }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={on}
            aria-label={o.ariaLabel}
            className={`flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm transition-colors ${
              on
                ? 'bg-[var(--action)] font-semibold text-white'
                : 'text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
