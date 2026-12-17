// 画面の入口に使う線画アイコン（1系統にそろえる。絵文字や記号は端末ごとに見た目が変わるため使わない）。
// 線の太さ 1.75・24 の枠で描き、色は文字色（currentColor）に従う。
import type { ReactNode } from 'react';

export type IconName =
  | 'home'
  | 'book'
  | 'search'
  | 'flask'
  | 'tree'
  | 'pencil'
  | 'note'
  | 'chevron-right'
  | 'filter'
  | 'party'
  | 'speed';

const paths: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M4 11.5 12 4.5l8 7" />
      <path d="M6.5 9.5V19.5h11V9.5" />
      <path d="M10 19.5v-5h4v5" />
    </>
  ),
  book: (
    <>
      <path d="M12 6.5c-1.6-1.3-4-2-7-2v13c3 0 5.4.7 7 2 1.6-1.3 4-2 7-2v-13c-3 0-5.4.7-7 2Z" />
      <path d="M12 6.5v13" />
    </>
  ),
  // 絞り込み（漏斗）
  party: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <path d="M17 14v6M14 17h6" />
    </>
  ),
  speed: <path d="M3.5 7h11M3.5 12h7M3.5 17h4M15 12.500l5.500 4.500-5.500 4.500" />,
  filter: <path d="M4 5h16l-6.2 7.4V19l-3.6-1.8v-4.8L4 5Z" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  flask: (
    <>
      <path d="M9 3.5h6" />
      <path d="M10 3.5v5.5l-5 8.8A1.8 1.8 0 0 0 6.6 20.5h10.8a1.8 1.8 0 0 0 1.6-2.7l-5-8.8V3.5" />
      <path d="M7.5 15h9" />
    </>
  ),
  // 配合の木（目標から親へ枝分かれする）
  tree: (
    <>
      <circle cx="12" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
      <path d="M12 7v5M6 17v-5h12v5" />
    </>
  ),
  pencil: (
    <>
      <path d="M4.5 19.5h4l10-10-4-4-10 10v4Z" />
      <path d="m13 7 4 4" />
    </>
  ),
  note: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M9 8h6M9 12h6" />
      <path d="m9 16 1.5 1.5L14 14" />
    </>
  ),
  'chevron-right': <path d="m9.5 6 6 6-6 6" />,
};

export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
