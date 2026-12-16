'use client';
// DQM4 じてん: 欲しい特技を複数選んで、それを覚えるスキルを探す。
// 選んだ特技と探し方は URL に残す（?m=特技&m=特技&op=or）。再読み込みや、スキルの中身から戻ったときも同じ結果になる。
import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { MoveFinder } from '../move-finder';
import { byMovesHref } from '../views';
import { DictionaryLoading, WithDictionary } from '../with-dictionary';

export default function ByMovesPage() {
  // useSearchParams を使う部分は Suspense で包む（静的に描くページで必要）
  return (
    <Suspense fallback={<DictionaryLoading />}>
      <WithDictionary>{(dict) => <ByMoves dict={dict} />}</WithDictionary>
    </Suspense>
  );
}

function ByMoves({ dict }: { dict: Dq4Dictionary }) {
  const params = useSearchParams();
  const selected = useMemo(() => [...new Set(params.getAll('m'))].filter((m) => dict.moves.has(m)), [params, dict]);
  const mode = params.get('op') === 'or' ? 'or' : 'and';
  return (
    <div className="flex flex-col gap-3">
      <Link href="/dqm4" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-[var(--action)]">
        <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
        DQM4 じてん
      </Link>
      <h1 className="text-lg font-bold">特技からスキルを探す</h1>
      <h2 className="sr-only">特技を選ぶ</h2>
      <MoveFinder
        dict={dict}
        selected={selected}
        mode={mode}
        onChange={(moves, next) => window.history.replaceState(null, '', byMovesHref(moves, next))}
      />
    </div>
  );
}
