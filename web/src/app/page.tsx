'use client';
// ホーム。
// いちばん上に DQM4（じてん・対戦ノート）を置き、その下に過去作（ジョーカー〜DQM3）の配合ツールをまとめる。
// DQM4 は攻略サイトを「モンスターズ4 スキル」のように検索し直さなくて済むよう、ここから直接探し始められる。
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { IconName } from '@/components/Icon';
import { Icon } from '@/components/Icon';
import { HomeHero } from '@/components/HomeHero';
import { FamilyMark, familyColor } from '@/components/MonsterBadges';
import { useTitleData } from '@/components/TitleProvider';

const modes: { href: string; icon: IconName; title: string; desc: string; badge?: string }[] = [
  {
    href: '/auto',
    icon: 'tree',
    title: '配合チャート',
    desc: '作りたいモンスターを選ぶだけで、手に入るモンスターから始まる配合の手順を逆算します。',
  },
  {
    href: '/list',
    icon: 'book',
    title: 'モンスター図鑑',
    desc: '収録モンスターを一覧します。系統・ランクで絞り込んで、目当てのモンスターを探せます。',
  },
  {
    href: '/monster',
    icon: 'search',
    title: 'モンスターを調べる',
    desc: 'モンスターを選ぶと、そのモンスターの作り方（特殊配合・位階配合）と、そのモンスターを使って作れるものを表示します。',
  },
  {
    href: '/simulate',
    icon: 'flask',
    title: '配合シミュレータ',
    desc: '親2体を選ぶと、通常配合・特殊配合で生まれる子候補を表示します。',
  },
  {
    href: '/editor',
    icon: 'pencil',
    title: '手動チャートエディタ',
    desc: 'モンスターを自由に配置して線でつなぎ、配合計画を組み立てます。配合ルールに合っているか自動でチェックします。',
  },
];

const DQM4_KINDS = [
  { k: 'monster', label: 'モンスター' },
  { k: 'skill', label: 'スキル' },
  { k: 'move', label: '特技' },
  { k: 'trait', label: '特性' },
] as const;

/** DQM4 の欄: じてんの検索窓と、一覧・対戦ノートへの入口 */
function Dqm4Home() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const hintId = useId();
  return (
    <section aria-labelledby="dqm4-heading" className="card flex flex-col gap-4 border-2 border-[var(--action)] sm:p-6">
      <div>
        <p className="text-xs font-semibold text-[var(--action)]">ドラゴンクエストモンスターズ4</p>
        <h1 id="dqm4-heading" className="text-2xl font-bold">
          DQM4 じてん
        </h1>
        <p id={hintId} className="mt-1 text-sm leading-relaxed text-[var(--muted)] [word-break:auto-phrase]">
          モンスター・スキル・特技・特性を、検索し直さずにまとめて引けます。ひらがなのままでも探せます。
        </p>
      </div>
      <form
        role="search"
        action="/dqm4"
        method="get"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(q.trim() ? `/dqm4?q=${encodeURIComponent(q.trim())}` : '/dqm4');
        }}
      >
        <input
          type="search"
          name="q"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          aria-label="DQM4 じてんを検索"
          aria-describedby={hintId}
          placeholder="例：めらぞーま"
          className="field min-w-0 flex-1 text-base"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" className="btn btn-primary shrink-0">
          <Icon name="search" className="h-5 w-5" />
          探す
        </button>
      </form>
      <nav aria-label="DQM4 の一覧と対戦ノート" className="flex flex-col gap-2">
        <ul className="flex flex-wrap gap-2">
          {DQM4_KINDS.map(({ k, label }) => (
            <li key={k}>
              <Link href={`/dqm4?k=${k}`} className="btn btn-outline text-sm">
                {label}一覧
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/battle"
          className="group flex min-h-11 items-center gap-3 rounded-lg border border-[var(--border)] px-3 py-2 transition-colors hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
        >
          <Icon name="note" className="h-5 w-5 shrink-0 text-[var(--action)]" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">対戦ノート</span>
            <span className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
              オンライン対戦を記録して、よく当たる相手・苦手な相手・構築ごとの勝率を見る
            </span>
          </span>
          <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
        </Link>
      </nav>
    </section>
  );
}

export default function Home() {
  const data = useTitleData();

  return (
    <div className="flex flex-col gap-8">
      <Dqm4Home />

      <section aria-labelledby="classic-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="classic-heading" className="text-lg font-bold">
            過去作の配合ツール
          </h2>
          <p className="text-sm text-[var(--muted)] [word-break:auto-phrase]">
            ジョーカー〜DQM3。作品は画面の上で切り替えられます。
          </p>
        </div>
        <HomeHero headingLevel={3} />

        <section aria-labelledby="modes-heading">
          <h3 id="modes-heading" className="sr-only">
            使える機能
          </h3>
          {/* スマホは横長の行（アイコン左）、PC は3列のカード */}
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {modes.map((m, i) => (
              <li key={m.href} className="flex">
                <Link
                  href={m.href}
                  className={`card group flex w-full items-start gap-3 transition-[box-shadow,border-color] hover:border-[#c9d0e0] hover:shadow-[var(--shadow-raised)] sm:flex-col ${
                    i === 0 ? 'border-[var(--action)]' : ''
                  }`}
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--surface-selected)] text-[var(--action)] transition-colors group-hover:bg-[var(--action)] group-hover:text-white">
                    <Icon name={m.icon} className="h-6 w-6" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold">{m.title}</span>
                      {m.badge && <span className="badge">{m.badge}</span>}
                      {i === 0 && (
                        <span className="badge-info">おすすめ</span>
                      )}
                    </span>
                    {/* 「系／統」のように語の途中で折れないよう、文節で折り返す */}
                    <span className="text-sm leading-relaxed text-[var(--muted)] [word-break:auto-phrase]">{m.desc}</span>
                  </span>
                  <Icon
                    name="chevron-right"
                    className="mt-3 h-5 w-5 shrink-0 text-[var(--muted)] sm:hidden"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card" aria-labelledby="families-heading">
          <h3 id="families-heading" className="text-base font-bold">
            系統から図鑑を見る
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {data.families.map((f) => {
              const count = data.monsters.filter((m) => m.familyId === f.id).length;
              return (
                <li key={f.id} className="flex">
                  <Link
                    href={`/list?family=${encodeURIComponent(f.id)}`}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-l-4 bg-white p-2 transition-colors hover:bg-[var(--surface-hover)]"
                    style={{ borderColor: 'var(--border)', borderLeftColor: familyColor(f.id) }}
                  >
                    <FamilyMark familyId={f.id} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{f.name}</span>
                      <span className="block text-xs tabular-nums text-[var(--muted)]">{count}体</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </section>
    </div>
  );
}
