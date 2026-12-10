'use client';
// ホームの最初に出すウィンドウ。
// DQ のメッセージウィンドウ（紺の地に白い角丸の線）に見立て、今のタイトルの実データから
// 特殊配合を1つ選んで「親＋親、線、子」の筆算の形で見せる。
// ドット文字はこのウィンドウの中だけで使う（ほかの画面の読みやすさは変えない）。
import { DotGothic16 } from 'next/font/google';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { FamilyMark, familyName } from '@/components/MonsterBadges';
import { useTitleData, useTitleReady } from '@/components/TitleProvider';
import { announce } from '@/lib/announce';
import type { BreedingExample } from '@/lib/breedingExample';
import { breedingExamples, defaultExampleIndex, nextExampleIndex } from '@/lib/breedingExample';
import type { Monster, TitleData } from '@/lib/engine/types';

// 日本語の字は Google 側で細かく分けて配られ、画面で使う字の分だけ読み込まれる。
// 全部を先読みすると重いので preload はしない（読み込むまではいつものゴシックで出る）
const dotFont = DotGothic16({
  weight: '400',
  subsets: ['latin'],
  preload: false,
  display: 'swap',
  variable: '--font-dot',
});

function describeMonster(data: TitleData, m: Monster): string {
  return `${m.name}（${familyName(data, m.familyId)}・${m.rank}ランク）`;
}

/** 読み上げ用の一文（画面の筆算は見た目だけにして、こちらを読ませる） */
function describeExample(data: TitleData, e: BreedingExample): string {
  const [a, b] = e.parents;
  return `${describeMonster(data, a)}と${describeMonster(data, b)}を配合すると、${describeMonster(data, e.child)}が生まれます。`;
}

/**
 * headingLevel: 作品名の見出しの段。ホームの先頭に DQM4 の欄を置いたので、その下の「過去作の配合ツール」の中では 3 にする
 */
export function HomeHero({ headingLevel = 1 }: { headingLevel?: 1 | 2 | 3 }) {
  const Heading = `h${headingLevel}` as const;
  const data = useTitleData();
  // サーバーで描いた時点では保存したタイトルが分からない（既定の DQM3 で描かれる）。
  // 別のタイトルの例が一瞬出て入れ替わらないよう、そろうまでは枠だけ出す
  const ready = useTitleReady();
  const examples = useMemo(() => breedingExamples(data), [data]);
  const [picked, setPicked] = useState<{ titleId: string; index: number } | null>(null);
  const index =
    picked && picked.titleId === data.id ? picked.index : defaultExampleIndex(data.id, examples);
  const example = examples[index];

  const showAnother = () => {
    const next = nextExampleIndex(index, examples.length, Math.random());
    setPicked({ titleId: data.id, index: next });
    announce(`ほかの配合を表示しました。${describeExample(data, examples[next])}`);
  };

  return (
    <section aria-labelledby="home-title" className={`dq-window on-dark ${dotFont.variable}`}>
      <div className="dq-window-inner grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:gap-12">
        {/* PC（2列のとき）は収録数の一文を左下に置き、右の列（例とコマンド）と下端をそろえる */}
        <div className="flex flex-col">
          {/* 「ドラゴンクエストモンスター／ズ3」のように語の途中で折り返さないよう、シリーズ名の後で折る */}
          {/* ドット文字は 16px の整数倍（32px・48px）だと点がそろってきれいに出る。スマホの 28px は2行に収めるための例外 */}
          <Heading id="home-title" className="dq-dot text-[1.75rem] leading-tight text-white sm:text-[2rem] lg:text-[3rem] lg:leading-[1.2]">
            {data.name.startsWith('ドラゴンクエスト') ? (
              <>
                ドラゴンクエスト
                <wbr />
                {data.name.slice('ドラゴンクエスト'.length)}
              </>
            ) : (
              data.name
            )}
          </Heading>
          <p className="mt-4 max-w-[34em] leading-relaxed text-white/90 [word-break:auto-phrase]">
            目標のモンスターまでの配合ルートを、逆算・シミュレート・作図できます。
          </p>
          <p className="mt-2 max-w-[34em] text-sm leading-relaxed text-white/80 [word-break:auto-phrase] lg:mt-auto lg:pt-6">
            モンスター{data.monsters.length}体と特殊配合{data.specialRecipes.length}
            通りを収録しています。タイトルは画面上部で切り替えられます。
          </p>
        </div>

        {example && (
          <div>
            <figure>
              <figcaption className="text-sm text-white/85">特殊配合の例</figcaption>
              {ready ? (
                <>
                  <p className="sr-only">{describeExample(data, example)}</p>
                  {/* 見本が変わるたびに作り直して、線を引いて子が現れる動きをもう一度出す */}
                  <BreedingSum key={example.recipeId} data={data} example={example} />
                </>
              ) : (
                <BreedingSumSkeleton />
              )}
            </figure>
            {/* DQ のコマンド選択の見立て。▶ は指している（ホバー・フォーカス）コマンドに付く */}
            <ul className="dq-commands mt-4">
              <li>
                {ready ? (
                  <Link
                    href={`/auto?target=${encodeURIComponent(example.child.id)}`}
                    className="dq-command dq-dot"
                  >
                    {example.child.name}の配合チャートを見る
                  </Link>
                ) : (
                  <span aria-hidden className="block min-h-11" />
                )}
              </li>
              {examples.length > 1 && (
                <li>
                  {ready ? (
                    <button type="button" className="dq-command dq-dot" onClick={showAnother}>
                      ほかの配合を見る
                    </button>
                  ) : (
                    <span aria-hidden className="block min-h-11" />
                  )}
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/** 配合の筆算（親・親の下に線を引き、その下に子）。見た目だけ（読み上げは describeExample の文） */
function BreedingSum({ data, example }: { data: TitleData; example: BreedingExample }) {
  const [a, b] = example.parents;
  return (
    <div aria-hidden className="dq-sum mt-3">
      <SumRow data={data} monster={a} />
      <SumRow data={data} monster={b} op="＋" />
      <span className="dq-rule" />
      <SumRow data={data} monster={example.child} child />
    </div>
  );
}

function SumRow({
  data,
  monster,
  op,
  child,
}: {
  data: TitleData;
  monster: Monster;
  op?: string;
  child?: boolean;
}) {
  return (
    <div className={`dq-sum-row ${child ? 'dq-born' : ''}`}>
      <span className="dq-dot text-center text-xl text-white">{op}</span>
      <FamilyMark familyId={monster.familyId} size={child ? 'lg' : 'md'} />
      <span className="min-w-0">
        <span
          className={`dq-dot block text-white ${child ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'}`}
        >
          {monster.name}
        </span>
        <span className="block text-xs text-white/80">
          {familyName(data, monster.familyId)} {monster.rank}ランク
        </span>
      </span>
    </div>
  );
}

/** タイトルがそろうまでの枠（高さを本物とそろえて、入れ替わるときに下がずれないようにする） */
function BreedingSumSkeleton() {
  return (
    <div aria-hidden className="dq-sum mt-3">
      {[0, 1].map((i) => (
        <div key={i} className="dq-sum-row">
          <span />
          <span className="h-8 w-8 rounded-full bg-white/15" />
          <span className="flex flex-col gap-1.5 py-1">
            <span className="h-4 w-32 rounded bg-white/15" />
            <span className="h-3 w-20 rounded bg-white/10" />
          </span>
        </div>
      ))}
      <span className="col-span-full h-0.5 bg-white/30" />
      <div className="dq-sum-row">
        <span />
        <span className="h-10 w-10 rounded-full bg-white/15" />
        <span className="flex flex-col gap-1.5 py-1">
          <span className="h-5 w-40 rounded bg-white/15" />
          <span className="h-3 w-20 rounded bg-white/10" />
        </span>
      </div>
    </div>
  );
}
