'use client';
// 組みかけの PT の読み書き。ブラウザに残すので、どの画面から開いても続きになる。
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { BUILD_KEY, OLD_BUILD_KEY, parseBuild } from '@/lib/dqm4/build';
import type { BuildState } from '@/lib/dqm4/build';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';

/** 今の形が無ければ、前の形で残したものを読む */
const snapshot = () => getKey(BUILD_KEY) ?? getKey(OLD_BUILD_KEY);
const subscribe = (cb: () => void) => subscribeKey(BUILD_KEY, cb);

export function useBuild(dict: Dq4Dictionary): [BuildState, (change: (s: BuildState) => BuildState) => void] {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const state = useMemo(() => parseBuild(raw, dict), [raw, dict]);
  // 続けて書き換えても前の変更を消さないよう、保存済みの最新から作る
  const update = useCallback(
    (change: (s: BuildState) => BuildState) => setKey(BUILD_KEY, JSON.stringify(change(parseBuild(snapshot(), dict)))),
    [dict],
  );
  return [state, update];
}
