'use client';
// チャートまわりでブラウザに覚えておくもの（エディタの下書き・集めた／作ったのチェック）。
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import type { SavedChartEdge, SavedChartNode } from '@/lib/storage';

/**
 * ノード・チャートのID。
 * crypto.randomUUID は https か localhost でしか使えない。スマホから LAN の http で開いたときにも
 * 動くよう、自前で作る（src/lib/battle/store.ts の newId と同じ作り方）。
 */
export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** localStorage がいっぱい・使えないときに画面ごと落ちないようにする */
function safeSetKey(key: string, value: string): boolean {
  try {
    setKey(key, value);
    return true;
  } catch {
    return false;
  }
}

// ---------- エディタの下書き ----------

export type EditorDraft = {
  /** 保存済みチャートを開いて編集中なら、そのID */
  chartId: string | null;
  chartName: string;
  nodes: SavedChartNode[];
  edges: SavedChartEdge[];
};

export function draftKey(titleId: string): string {
  return `haigou-editor-draft-${titleId}`;
}

export function readDraft(titleId: string): EditorDraft | null {
  const raw = getKey(draftKey(titleId));
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<EditorDraft>;
    if (!Array.isArray(d.nodes) || !Array.isArray(d.edges)) return null;
    return {
      chartId: typeof d.chartId === 'string' ? d.chartId : null,
      chartName: typeof d.chartName === 'string' ? d.chartName : '',
      nodes: d.nodes,
      edges: d.edges,
    };
  } catch {
    return null;
  }
}

export function writeDraft(titleId: string, draft: EditorDraft): boolean {
  return safeSetKey(draftKey(titleId), JSON.stringify(draft));
}

// ---------- 集めた・作ったのチェック ----------

export type Checklist = {
  /** 集めた素材のモンスターID */
  got: Set<string>;
  /** 配合で作ったモンスターID */
  made: Set<string>;
};

const EMPTY = '{}';

/**
 * 目標ごとのチェックリスト。手順は目標ごとに違うので目標ごとに分けて覚える。
 * 同じモンスターは手順の中で何度出てきても「作った」は1つにまとめる。
 */
export function useChecklist(titleId: string, targetId: string) {
  const key = `haigou-auto-check-${titleId}-${targetId}`;
  const subscribe = useCallback((cb: () => void) => subscribeKey(key, cb), [key]);
  const raw = useSyncExternalStore(
    subscribe,
    () => getKey(key) ?? EMPTY,
    () => EMPTY,
  );

  const list = useMemo<Checklist>(() => {
    try {
      const v = JSON.parse(raw) as { got?: string[]; made?: string[] };
      return { got: new Set(v.got ?? []), made: new Set(v.made ?? []) };
    } catch {
      return { got: new Set(), made: new Set() };
    }
  }, [raw]);

  const write = useCallback(
    (next: Checklist) => {
      safeSetKey(key, JSON.stringify({ got: [...next.got], made: [...next.made] }));
    },
    [key],
  );

  const toggle = useCallback(
    (kind: keyof Checklist, id: string, on: boolean) => {
      const next = { got: new Set(list.got), made: new Set(list.made) };
      if (on) next[kind].add(id);
      else next[kind].delete(id);
      write(next);
    },
    [list, write],
  );

  const clear = useCallback(() => write({ got: new Set(), made: new Set() }), [write]);

  return { list, toggle, clear };
}
