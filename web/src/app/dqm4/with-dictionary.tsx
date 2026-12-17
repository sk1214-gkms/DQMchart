'use client';
// DQM4 のデータを読み込んでから中身を描く。読み込み中と、失敗したときの表示をそろえる。
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { loadDictionary } from '@/lib/dqm4/load';

export function DictionaryLoading() {
  return (
    <p aria-busy="true" className="text-sm text-[var(--muted)]">
      読み込み中…
    </p>
  );
}

export function WithDictionary({ children }: { children: (dict: Dq4Dictionary) => ReactNode }) {
  const [dict, setDict] = useState<Dq4Dictionary | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadDictionary().then(
      (d) => alive && setDict(d),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (failed) return <p role="alert">DQM4 のデータを読み込めませんでした。画面を開き直してください。</p>;
  return dict ? children(dict) : <DictionaryLoading />;
}
