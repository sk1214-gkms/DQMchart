'use client';
// フロー図の向き（縦＝親が上／横＝親が左）の設定と切り替えUI。
// 設定はブラウザに保存し、自動生成と手動エディタで共有する。
import { useSyncExternalStore } from 'react';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { Segmented } from '@/components/chart/Segmented';

export type Orientation = 'vertical' | 'horizontal';

const STORAGE_KEY = 'haigou-orientation-v1';
const DEFAULT: Orientation = 'vertical';

function subscribe(cb: () => void): () => void {
  return subscribeKey(STORAGE_KEY, cb);
}

function getSnapshot(): string | null {
  return getKey(STORAGE_KEY);
}

function getServerSnapshot(): string | null {
  return null;
}

export function useOrientation(): [Orientation, (v: Orientation) => void] {
  const stored = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const orientation: Orientation = stored === 'horizontal' ? 'horizontal' : DEFAULT;
  return [orientation, (v: Orientation) => setKey(STORAGE_KEY, v)];
}

/** 向きを表す矢印（記号の文字は端末ごとに形が変わるので線画で描く） */
function ArrowIcon({ down }: { down: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {down ? <path d="M12 4v16m-6-6 6 6 6-6" /> : <path d="M4 12h16m-6-6 6 6-6 6" />}
    </svg>
  );
}

export function OrientationToggle({
  value,
  onChange,
}: {
  value: Orientation;
  onChange: (v: Orientation) => void;
}) {
  return (
    <Segmented
      label="図の向き"
      value={value}
      onChange={onChange}
      options={[
        {
          value: 'vertical',
          label: (
            <>
              <ArrowIcon down />
              縦（親が上）
            </>
          ),
        },
        {
          value: 'horizontal',
          label: (
            <>
              <ArrowIcon down={false} />
              横（親が左）
            </>
          ),
        },
      ]}
    />
  );
}
