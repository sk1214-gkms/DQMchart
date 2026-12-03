'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import type { IconName } from '@/components/Icon';
import { Icon } from '@/components/Icon';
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
  {
    href: '/battle',
    icon: 'note',
    title: '対戦ノート',
    badge: 'DQM4',
    desc: 'オンライン対戦の結果を記録して、よく当たる相手・苦手な相手・構築ごとの勝率を集計します。',
  },
];

export default function Home() {
  const data = useTitleData();

  const stats = useMemo(() => {
    const obtainable = data.monsters.filter((m) => m.obtainable).length;
    return [
      { label: 'モンスター', value: data.monsters.length },
      { label: '特殊配合', value: data.specialRecipes.length },
      { label: '配合不要', value: obtainable },
    ];
  }, [data]);

  return (
    <div className="flex flex-col gap-6">
      {/*
        紺のグラデーション。明るい端を brand-500 そのものにすると、白い文字でも 4.4:1 しか取れない。
        明るい端を brand-500 と brand-700 の半々にし、小さな文字は白 90%（どこでも 5.7:1 以上）、
        数字の箱（白 12% を重ねて明るくなる）の中は白（5.1:1 以上）にする
      */}
      <section className="on-dark overflow-hidden rounded-2xl bg-[linear-gradient(135deg,var(--brand-700),color-mix(in_srgb,var(--brand-500)_50%,var(--brand-700)))] p-5 text-white shadow-[var(--shadow-raised)] sm:p-7">
        <p className="text-xs font-medium text-white/90">いま選んでいるタイトル</p>
        {/* 「ドラゴンクエストモンスター／ズ3」のように語の途中で折り返さないよう、シリーズ名の後で折る */}
        <h1 className="mt-1 text-2xl font-bold leading-tight sm:text-3xl">
          {data.name.startsWith('ドラゴンクエスト') ? (
            <>
              ドラゴンクエスト
              <wbr />
              {data.name.slice('ドラゴンクエスト'.length)}
            </>
          ) : (
            data.name
          )}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-white/90">
          目標のモンスターまでの配合ルートを、逆算・シミュレート・作図できます。タイトルは画面上部で切り替えられます。
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md sm:gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg bg-white/12 px-3 py-2">
              <dt className="text-xs text-white">{s.label}</dt>
              <dd className="text-lg font-bold tabular-nums sm:text-xl">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="modes-heading">
        <h2 id="modes-heading" className="sr-only">
          使える機能
        </h2>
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

      <section className="card">
        <h2 className="text-base font-bold">系統から図鑑を見る</h2>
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
    </div>
  );
}
