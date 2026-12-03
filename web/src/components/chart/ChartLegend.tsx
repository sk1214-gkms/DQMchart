// チャート図の凡例。ノードと同じ見本（枠の色・線種＋バッジの文字）で並べる。
// 色だけで区別させないよう、見本にも文字のバッジを入れる。
import { statusBadge } from '@/components/MonsterNode';
import type { MonsterNodeStatus } from '@/components/MonsterNode';

export type LegendItem = {
  status: MonsterNodeStatus;
  /** 見本のバッジに入れる文字（省略時はノードの既定と同じ） */
  badge?: string;
  /** 説明 */
  label: string;
};

const frame: Record<MonsterNodeStatus, string> = {
  ok: 'border-[var(--status-ok)] bg-white',
  ng: 'border-[var(--status-ng)] bg-[var(--status-ng-bg)]',
  warn: 'border-[var(--status-warn)] bg-white',
  wild: 'border-[var(--status-info)] bg-white',
  none: 'border-[var(--border)] bg-white',
  mid: 'border-dashed border-[var(--muted)] bg-[var(--surface-sunken)]',
};

const text: Record<MonsterNodeStatus, string> = {
  ok: 'text-[var(--status-ok)]',
  ng: 'text-[var(--status-ng)]',
  warn: 'text-[var(--status-warn)]',
  wild: 'text-[var(--status-info)]',
  none: 'text-[var(--muted)]',
  mid: 'text-[var(--muted)]',
};

export function ChartLegend({
  items,
  showFamilyBar = true,
  title = '図の見方',
  headingLevel = 3,
}: {
  items: LegendItem[];
  /** 左端の帯（系統の色）の説明も出すか */
  showFamilyBar?: boolean;
  title?: string;
  /** 見出しの階層。置き場所の見出しの1つ下にする（見出しが飛ぶと読み上げで構造がわかりにくい） */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="rounded-lg border bg-white px-3 py-2.5" style={{ borderColor: 'var(--border)' }}>
      <Heading className="mb-1.5 text-sm font-bold">{title}</Heading>
      <ul className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.status} className="flex items-center gap-2">
            <span
              aria-hidden
              className={`inline-flex h-7 min-w-[4.5rem] shrink-0 items-center justify-center rounded-md border-2 px-1 text-xs font-bold ${frame[item.status]} ${text[item.status]}`}
            >
              {item.badge ?? statusBadge[item.status]}
            </span>
            <span className="leading-snug">{item.label}</span>
          </li>
        ))}
        {showFamilyBar && (
          <li className="flex items-center gap-2">
            <span
              aria-hidden
              className="relative inline-flex h-7 min-w-[4.5rem] shrink-0 overflow-hidden rounded-md border-2 bg-white"
              style={{ borderColor: 'var(--border)' }}
            >
              <span className="absolute inset-y-0 left-0 w-1.5 bg-[var(--family-beast)]" />
            </span>
            <span className="leading-snug">左端の帯の色＝系統（系統名はノードの中に書いてあります）</span>
          </li>
        )}
      </ul>
    </div>
  );
}
