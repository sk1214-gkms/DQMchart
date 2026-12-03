'use client';
// 画面幅や指で操作する端末かどうかを、ハイドレーションのずれなく読む。
import { useCallback, useSyncExternalStore } from 'react';

export function useMediaQuery(query: string, serverValue = false): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** スマホ幅（ヘッダーが1段・下にタブバーが出る幅）。globals.css の 640px 未満と同じ */
export const MOBILE_QUERY = '(max-width: 639.98px)';
/** 指で操作する端末（1本指のなぞりはページのスクロールに使う） */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

const noop = () => () => {};

/** ハイドレーションが終わったか（サーバーの HTML と食い違わないよう、端末の保存値はこの後で読む） */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
