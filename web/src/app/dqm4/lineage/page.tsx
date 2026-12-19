'use client';
// 系統ボーナス: 1体を選んで、上げたい能力から親・祖父母の系統と使える種族を見る。
// 選んだ内容は URL に残す（?m=モンスター&up=攻撃など&sub=次の能力&size=L&n=性格）。
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHead } from '@/components/PageHead';
import { STAT_KEYS } from '@/lib/dqm4/build';
import type { BuildRaise, BuildSize } from '@/lib/dqm4/build';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { LineagePlanner } from '../lineage-planner';
import { entryHref } from '../views';
import { DictionaryLoading, WithDictionary } from '../with-dictionary';

export default function LineagePage() {
  // useSearchParams を使う部分は Suspense で包む（静的に描くページで必要）
  return (
    <Suspense fallback={<DictionaryLoading />}>
      <WithDictionary>{(dict) => <Body dict={dict} />}</WithDictionary>
    </Suspense>
  );
}

function Body({ dict }: { dict: Dq4Dictionary }) {
  const params = useSearchParams();
  const monster = dict.monsters.get(params.get('m') ?? '');
  const stat = (k: string) => STAT_KEYS.find((s) => s === params.get(k)) ?? null;
  const raise: BuildRaise = { main: stat('up'), sub: stat('sub'), nature: params.get('n') ?? 'まじめ' };
  const size: BuildSize = (params.get('size') ?? monster?.size) === 'L' ? 'L' : 'S';
  const update = (patch: Partial<BuildRaise & { size: BuildSize }>) => {
    const next = { ...raise, size, ...patch };
    const p = new URLSearchParams({ m: monster?.name ?? '', size: next.size });
    if (next.main) p.set('up', next.main);
    if (next.sub) p.set('sub', next.sub);
    if (next.nature !== 'まじめ') p.set('n', next.nature);
    window.history.replaceState(null, '', `/dqm4/lineage?${p}`);
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={monster ? `${monster.name}の育て方` : '育て方'}
        back={monster ? { href: entryHref('monster', monster.name), label: monster.name } : { href: '/dqm4?k=monster', label: 'モンスターの一覧' }}
      >
        {monster && (
          <div role="group" aria-label="サイズ" className="seg">
            {(['S', 'L'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={size === s} onClick={() => update({ size: s })}>
                {s}サイズ
              </button>
            ))}
          </div>
        )}
      </PageHead>
      {monster ? (
        <section className="mx-auto w-full max-w-3xl" aria-label={`${monster.name}の系統ボーナス`}>
          <h2 className="sr-only">{monster.name}の系図を決める</h2>
          <LineagePlanner
            key={monster.name}
            dict={dict}
            monster={monster}
            size={size}
            value={raise}
            onChange={update}
          />
        </section>
      ) : (
        <p className="text-sm">モンスターの画面の「育て方を見る」から開いてください。</p>
      )}
    </div>
  );
}
