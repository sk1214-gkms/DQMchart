'use client';
// 配合シミュレータ: 親2体 → 子候補（通常配合＋特殊配合）
//
// 選んだ親は URL（?a=&b=）とブラウザの保存の両方に残す。再読み込み・共有しても同じ組み合わせが出て、
// URL が無ければ前回の組み合わせを出す。子候補を押すと「モンスターを調べる」でその子を開く。
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { MonsterPicker } from '@/components/MonsterPicker';
import { FamilyMark, RankText, familyColor, familyName } from '@/components/MonsterBadges';
import { useTitleData, useTitleReady } from '@/components/TitleProvider';
import { announce } from '@/lib/announce';
import { getRuleset } from '@/lib/engine/registry';
import { useStoredValue } from '@/lib/useStoredValue';
import type { TitleData } from '@/lib/engine/types';

function monsterHref(id: string): string {
  return `/monster?m=${encodeURIComponent(id)}`;
}

/** 読み込み中の骨組み（作品の保存値を読むまで別の作品の内容を出さない） */
function SimulateSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <h1 className="text-xl font-bold">配合シミュレータ</h1>
      <p role="status" className="sr-only">
        読み込み中です
      </p>
      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div aria-hidden className="card flex flex-col gap-2">
          <div className="h-5 w-16 rounded bg-[var(--surface-sunken)]" />
          <div className="h-11 rounded-lg bg-[var(--surface-sunken)]" />
          <div className="mt-2 h-5 w-16 rounded bg-[var(--surface-sunken)]" />
          <div className="h-11 rounded-lg bg-[var(--surface-sunken)]" />
        </div>
        <div aria-hidden className="card h-40 bg-[var(--surface-sunken)]" />
      </div>
    </div>
  );
}

export default function SimulatePage() {
  // useSearchParams を使う部分は Suspense で包む（Next 16。静的に描くページで必要）
  return (
    <Suspense fallback={<SimulateSkeleton />}>
      <SimulateGate />
    </Suspense>
  );
}

function SimulateGate() {
  const data = useTitleData();
  const ready = useTitleReady();
  if (!ready) return <SimulateSkeleton />;
  return <SimulateBody data={data} />;
}

/** 何も選んでいないときの使い方 */
function HowToUse({ hasOne }: { hasOne: boolean }) {
  const steps = [
    '親①の欄に名前を入れて、すぐ下に出る候補を押します（ひらがなでも探せます。横の「一覧」から選んでもかまいません）。',
    '親②も同じように選びます。',
    '生まれる子の候補がここに出ます。候補を押すと、そのモンスターの作り方と使い道を調べられます。',
  ];
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="sim-howto-heading">
      <h2 id="sim-howto-heading" className="text-base font-bold">
        {hasOne ? 'もう1体の親を選んでください' : '親を2体選ぶと、生まれる子が分かります'}
      </h2>
      <ol className="flex flex-col gap-2 text-sm">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2">
            <span aria-hidden className="step-badge">
              {i + 1}
            </span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SimulateBody({ data }: { data: TitleData }) {
  const searchParams = useSearchParams();
  const isValid = useCallback((v: string) => data.monsters.some((m) => m.id === v), [data]);
  const [storedA, setStoredA] = useStoredValue(`haigou-sim-a-${data.id}`, isValid);
  const [storedB, setStoredB] = useStoredValue(`haigou-sim-b-${data.id}`, isValid);

  // この画面で選んだもの（作品ごと）。開いたときの URL に親があれば、それから始める
  const [picked, setPicked] = useState<{ titleId: string; a: string; b: string } | null>(() => {
    if (!searchParams.has('a') && !searchParams.has('b')) return null;
    const ok = (v: string | null) => (v && data.monsters.some((m) => m.id === v) ? v : '');
    return { titleId: data.id, a: ok(searchParams.get('a')), b: ok(searchParams.get('b')) };
  });
  const current = picked && picked.titleId === data.id ? picked : null;
  const aId = current ? current.a : storedA;
  const bId = current ? current.b : storedB;

  const setA = (id: string) => setPicked({ titleId: data.id, a: id, b: bId });
  const setB = (id: string) => setPicked({ titleId: data.id, a: aId, b: id });

  // 選んだ親を保存し、URL にも出しておく（履歴は増やさない）
  useEffect(() => {
    if (aId !== storedA) setStoredA(aId);
    if (bId !== storedB) setStoredB(bId);
    const p = new URLSearchParams();
    if (aId) p.set('a', aId);
    if (bId) p.set('b', bId);
    const qs = p.toString();
    if (window.location.search.replace(/^\?/, '') !== qs) {
      window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
    }
  }, [aId, bId, storedA, storedB, setStoredA, setStoredB]);

  const results = useMemo(() => {
    const a = data.monsters.find((m) => m.id === aId);
    const b = data.monsters.find((m) => m.id === bId);
    if (!a || !b) return null;
    return getRuleset(data.ruleset).candidates(a, b, data);
  }, [data, aId, bId]);

  // 選んだ2体が祖父母に含まれる4体配合を参考表示（4体配合の判定には祖父母4体が必要）
  const quadHints = useMemo(() => {
    if (!aId || !bId) return [];
    const monsterName = (id: string) => data.monsters.find((m) => m.id === id)?.name ?? id;
    const familyLabel = (id: string) => data.families.find((f) => f.id === id)?.name ?? id;
    return data.specialRecipes
      .filter(
        (r) =>
          r.parents.length === 4 &&
          [aId, bId].every((id) =>
            r.parents.some((p) => p.kind === 'monster' && p.monsterId === id),
          ),
      )
      .map((r) => ({
        recipeId: r.id,
        childId: r.childId,
        childName: monsterName(r.childId),
        parentNames: r.parents.map((p) => {
          if (p.kind === 'monster') return monsterName(p.monsterId);
          if (p.kind === 'family') return familyLabel(p.familyId);
          return 'なんでも';
        }),
      }));
  }, [data, aId, bId]);

  // 作品ごとの呼び名。DQM3 は通常配合、ほかは位階配合
  const normalLabel = data.ruleset === 'dqm3' ? '通常配合' : '位階配合';

  // 結果が変わったら件数を読み上げる（開いた直後は読まない）
  const firstAnnounce = useRef(true);
  useEffect(() => {
    if (firstAnnounce.current) {
      firstAnnounce.current = false;
      return;
    }
    if (results === null) return;
    announce(
      results.length === 0
        ? 'この組み合わせから生まれる子はデータにありません'
        : `生まれる子候補は${results.length}件です`,
    );
  }, [results]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">配合シミュレータ</h1>

      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <section aria-label="親を選ぶ" className="card flex min-w-0 flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <MonsterPicker data={data} value={aId} onChange={setA} label="親①" collapseOnSelect />
            <MonsterPicker data={data} value={bId} onChange={setB} label="親②" collapseOnSelect />
          </div>
          {aId && bId && (
            <button
              type="button"
              onClick={() => {
                setPicked({ titleId: data.id, a: bId, b: aId });
                announce('親①と親②を入れ替えました');
              }}
              className="btn btn-outline self-start text-sm"
            >
              親①と親②を入れ替える
            </button>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {quadHints.length > 0 && (
            <section
              aria-labelledby="sim-quad-heading"
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-sunken)] px-3 py-2 text-sm"
            >
              <h2 id="sim-quad-heading" className="font-bold">
                この2体が祖父母に含まれる4体配合があります
              </h2>
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {quadHints.map((h) => (
                  <li key={h.recipeId}>
                    <Link
                      href={monsterHref(h.childId)}
                      prefetch={false}
                      className="font-semibold text-[var(--action)] underline"
                    >
                      {h.childName}
                    </Link>
                    ← {h.parentNames.join(' ＋ ')}
                    <span className="text-[var(--muted)]">
                      （この4体を祖父母にして2回配合し、その子同士を配合）
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {results === null ? (
            <HowToUse hasOne={Boolean(aId || bId)} />
          ) : results.length === 0 ? (
            <p className="card text-sm text-[var(--muted)]">
              この組み合わせから生まれる子はデータに登録されていません。親を選び直してください。
            </p>
          ) : (
            <section aria-labelledby="sim-result-heading">
              <h2
                id="sim-result-heading"
                className="mb-1 flex flex-wrap items-baseline gap-x-2 text-base font-bold"
              >
                生まれる子候補
                <span className="whitespace-nowrap text-sm font-normal tabular-nums text-[var(--muted)]">
                  {results.length}件
                </span>
              </h2>
              <p className="mb-2 text-sm text-[var(--muted)]">
                押すと、そのモンスターの作り方と使い道を調べられます。
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {results.map((c, i) => (
                  <li key={`${c.child.id}-${c.method}-${i}`} className="min-w-0">
                    <Link
                      href={monsterHref(c.child.id)}
                      prefetch={false}
                      className="flex min-h-16 w-full items-center gap-2.5 rounded-lg border border-l-4 border-[var(--border)] bg-white p-2.5 transition-[box-shadow] hover:shadow-[var(--shadow-raised)]"
                      style={{ borderLeftColor: familyColor(c.child.familyId) }}
                    >
                      <FamilyMark familyId={c.child.familyId} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-semibold [overflow-wrap:anywhere]">{c.child.name}</span>
                        <span className="flex flex-wrap items-center gap-x-1.5">
                          <RankText rank={c.child.rank} />
                          <span className="whitespace-nowrap text-xs text-[var(--muted)]">
                            {familyName(data, c.child.familyId)}
                          </span>
                        </span>
                      </span>
                      <span
                        // 配合の方法はどの画面でも .badge-info（手順のツリー・一覧と同じ色）
                        className="badge-info shrink-0"
                      >
                        {c.method === 'special' ? '特殊配合' : normalLabel}
                      </span>
                      <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
