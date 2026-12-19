'use client';
// 保存した構築シートの一覧の読み書き。PT の画面と構築シートの画面で同じものを見る。
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { SAVED_SHEETS_KEY, parseSaved } from '@/lib/dqm4/saved-sheets';
import type { SavedSheet } from '@/lib/dqm4/saved-sheets';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';

const snapshot = () => getKey(SAVED_SHEETS_KEY);
const subscribe = (cb: () => void) => subscribeKey(SAVED_SHEETS_KEY, cb);

/** 書き込めないとき（容量不足・プライベートブラウズ）は update が例外を投げる */
export function useSavedSheets(): [SavedSheet[], (change: (list: SavedSheet[]) => SavedSheet[]) => void] {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const list = useMemo(() => parseSaved(raw), [raw]);
  // 続けて書き換えても前の変更を消さないよう、保存済みの最新から作る
  const update = useCallback((change: (list: SavedSheet[]) => SavedSheet[]) => setKey(SAVED_SHEETS_KEY, JSON.stringify(change(parseSaved(snapshot())))), []);
  return [list, update];
}
