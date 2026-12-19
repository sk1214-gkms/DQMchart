'use client';
// 過去作（ジョーカー〜DQM3）の配合ツールの入口。
import Link from 'next/link';
import { FamilyIcon } from '@/components/FamilyIcon';
import { HomeHero } from '@/components/HomeHero';
import { bandStyle } from '@/components/MonsterBadges';
import { useTitleData } from '@/components/TitleProvider';

const modes: { href: string; title: string; desc: string }[] = [
  { href: '/auto', title: '配合チャート', desc: '作りたいモンスターから、配合の手順を逆算する' },
  { href: '/list', title: 'モンスター図鑑', desc: '系統・ランクで絞って探す' },
  { href: '/monster', title: 'モンスターを調べる', desc: '作り方と、親にして作れるもの' },
  { href: '/simulate', title: '配合シミュレータ', desc: '親2体から生まれる子を見る' },
  { href: '/editor', title: '手動チャートエディタ', desc: '配合の計画を自分で並べて線でつなぐ' },
];

export default function ClassicPage() {
  const data = useTitleData();

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="classic-heading" className="flex flex-col gap-4">
        <div>
          <h1 id="classic-heading" className="text-lg font-bold">
            過去作の配合ツール
          </h1>
          <p className="text-sm text-[var(--muted)] [word-break:auto-phrase]">
            ジョーカー〜DQM3。作品は画面の上で切り替えられます。
          </p>
        </div>
        <HomeHero headingLevel={2} />

        <section aria-labelledby="modes-heading">
          <h2 id="modes-heading" className="sr-only">
            使える機能
          </h2>
          <ul className="border-t-2 border-[var(--foreground)]">
            {modes.map((m) => (
              <li key={m.href} className="border-b border-[var(--border)]">
                <Link href={m.href} className="grid gap-x-6 gap-y-0.5 py-2.5 hover:bg-[var(--surface-hover)] sm:grid-cols-[12rem_minmax(0,1fr)]">
                  <span className="font-bold underline underline-offset-3">{m.title}</span>
                  <span className="text-sm">{m.desc}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="families-heading">
          <h2 id="families-heading" className="rule-head mb-2">
            系統から図鑑を見る
          </h2>
          <ul className="grid grid-cols-2 gap-0.5 sm:grid-cols-4">
            {data.families.map((f) => (
              <li key={f.id}>
                <Link href={`/list?family=${encodeURIComponent(f.id)}`} className="flex min-h-11 items-center gap-2 px-3 text-sm font-bold hover:underline" style={bandStyle(f.id)}>
                  <FamilyIcon familyId={f.id} className="h-5 w-5" />
                  {f.name}
                  <span className="ml-auto font-normal tabular-nums">{data.monsters.filter((m) => m.familyId === f.id).length}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </section>
    </div>
  );
}
