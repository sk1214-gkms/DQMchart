'use client';
// モンスター検索: 1体を選んで「どう作るか」「これで何が作れるか」を見る。
//
// 配合チャート（/auto）が目標から素材まで一気にさかのぼるのに対し、
// ここは1回の配合だけを見る。図鑑を引く感覚で使うための画面。
//
// 選んだモンスターは URL（?m=<id>）とブラウザの保存の両方に残す。
// URL があれば共有・再読み込みしても同じモンスターが出て、URL が無ければ前回のモンスターを出す。
// 作り方・使い道に出てくるモンスターを押すと、そのモンスターに移る（戻るで前のモンスターに戻れる）。
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { MonsterPicker } from '@/components/MonsterPicker';
import {
  AcquisitionBadge,
  FamilyMark,
  RankText,
  familyColor,
  familyName,
} from '@/components/MonsterBadges';
import { useTitleData, useTitleReady } from '@/components/TitleProvider';
import { announce } from '@/lib/announce';
import { getRuleset } from '@/lib/engine/registry';
import { howToMake, usedFor } from '@/lib/engine/lookup';
import { setKey } from '@/lib/localStore';
import { useStoredValue } from '@/lib/useStoredValue';
import type { Monster, ParentPairGroup, TitleData } from '@/lib/engine/types';

/** 同じ画面の中でほかのモンスターへ移る（URL を足して、戻るで前のモンスターに戻れるようにする） */
type Go = (id: string) => void;

function monsterHref(id: string): string {
  return `/monster?m=${encodeURIComponent(id)}`;
}

/** 修飾キー付きのクリック（新しいタブで開くなど）はブラウザに任せる */
function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * モンスター名のチップ。押すとそのモンスターに移動する。
 * 見た目は 36px だが、押せる範囲は上下に広げて 44px にしている。系統はアイコン＋読み上げ用の系統名で表す。
 */
function MonsterChip({ monster, data, go }: { monster: Monster; data: TitleData; go: Go }) {
  const fam = familyName(data, monster.familyId);
  return (
    <a
      href={monsterHref(monster.id)}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        go(monster.id);
      }}
      className="relative inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white py-1 pl-1 pr-2 text-sm text-[var(--foreground)] transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
      title={`${monster.rank}ランク・${fam}`}
    >
      <FamilyMark familyId={monster.familyId} size="sm" label={fam} />
      <span className="[overflow-wrap:anywhere]">{monster.name}</span>
      {/* 「X」だけだと閉じる×に見えるので、ほかの画面と同じ「Xランク」で書く */}
      <RankText rank={monster.rank} />
    </a>
  );
}

/**
 * 系統指定・「どれでも」など、モンスターに決まらない親の表示。
 * 押せないので枠線は付けない（枠線は押せるものの印。隣のモンスターのチップは押せる）
 */
function ConditionChip({ text }: { text: string }) {
  return (
    <span className="inline-flex min-h-9 items-center rounded-lg bg-[var(--surface-sunken)] px-2.5 text-sm text-[var(--foreground)]">
      {text}
    </span>
  );
}

/** 相方の一覧。多いときは畳んでおく */
function PartnerList({ partners, data, go }: { partners: Monster[]; data: TitleData; go: Go }) {
  const [open, setOpen] = useState(false);
  const LIMIT = 12;
  const shown = open ? partners : partners.slice(0, LIMIT);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-2">
      {shown.map((p, i) => (
        <MonsterChip key={`${p.id}-${i}`} monster={p} data={data} go={go} />
      ))}
      {partners.length > LIMIT && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="relative inline-flex min-h-9 items-center rounded-lg border border-[var(--border)] bg-white px-2.5 text-sm font-medium text-[var(--action)] transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:bg-[var(--surface-hover)]"
        >
          {open ? '閉じる' : `ほか${partners.length - LIMIT}体を見る`}
        </button>
      )}
    </span>
  );
}

/** 位階配合・通常配合の組み合わせ。軸の親ごとにまとめて出す */
function PairGroups({ groups, data, go }: { groups: ParentPairGroup[]; data: TitleData; go: Go }) {
  const [open, setOpen] = useState(false);
  const LIMIT = 8;
  const shown = open ? groups : groups.slice(0, LIMIT);
  return (
    <div className="flex flex-col gap-2">
      {shown.map((g) => (
        <div key={g.basis.id} className="rounded-lg border border-[var(--border)] bg-white p-2 text-sm">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <MonsterChip monster={g.basis} data={data} go={go} />
            <span aria-hidden className="text-[var(--muted)]">
              ×
            </span>
            <span className="text-xs text-[var(--muted)]">
              次のいずれか（<span className="tabular-nums">{g.partners.length}</span>体）
            </span>
          </div>
          <PartnerList partners={g.partners} data={data} go={go} />
        </div>
      ))}
      {groups.length > LIMIT && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="btn btn-outline self-start text-sm"
        >
          {open ? '組み合わせを畳む' : `ほか${groups.length - LIMIT}通りの組み合わせを見る`}
        </button>
      )}
    </div>
  );
}

const METHOD_LABEL = { normal: '通常・位階配合', special: '特殊配合', quad: '4体配合' } as const;

/** 読み込み中の骨組み（作品の保存値を読むまで別の作品の内容を出さない） */
function MonsterSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <h1 className="text-xl font-bold">モンスターを調べる</h1>
      <p role="status" className="sr-only">
        読み込み中です
      </p>
      <div aria-hidden className="card flex max-w-xl flex-col gap-2">
        <div className="h-5 w-24 rounded bg-[var(--surface-sunken)]" />
        <div className="h-12 rounded-lg bg-[var(--surface-sunken)]" />
      </div>
      <div aria-hidden className="card h-24 bg-[var(--surface-sunken)]" />
    </div>
  );
}

export default function MonsterPage() {
  // useSearchParams を使う部分は Suspense で包む（Next 16。静的に描くページで必要）
  return (
    <Suspense fallback={<MonsterSkeleton />}>
      <MonsterGate />
    </Suspense>
  );
}

function MonsterGate() {
  const data = useTitleData();
  const ready = useTitleReady();
  if (!ready) return <MonsterSkeleton />;
  return <MonsterBody data={data} />;
}

function MonsterBody({ data }: { data: TitleData }) {
  const engine = useMemo(() => getRuleset(data.ruleset), [data.ruleset]);
  const searchParams = useSearchParams();
  const urlId = searchParams.get('m') ?? '';

  const isValid = useCallback((v: string) => data.monsters.some((m) => m.id === v), [data]);
  const [storedId, setStoredId] = useStoredValue(`haigou-monster-${data.id}`, isValid);

  // この画面で選んだもの（作品ごと）。URL の書き換えが反映されるまでの間も、選んだものをすぐ出すため
  const [picked, setPicked] = useState<{ titleId: string; id: string } | null>(null);
  // 戻る・進むで URL が変わったら、その URL のモンスターに合わせる
  const [seenUrlId, setSeenUrlId] = useState(urlId);
  if (urlId !== seenUrlId) {
    setSeenUrlId(urlId);
    if (isValid(urlId)) setPicked({ titleId: data.id, id: urlId });
  }

  const pickedId = picked && picked.titleId === data.id && isValid(picked.id) ? picked.id : '';
  const monsterId = pickedId || (isValid(urlId) ? urlId : storedId);

  // 今のモンスターを、次に開いたとき用に保存し、URL にも出しておく
  useEffect(() => {
    if (!monsterId) return;
    if (monsterId !== storedId) setStoredId(monsterId);
    const current = new URLSearchParams(window.location.search).get('m') ?? '';
    if (current !== monsterId) {
      window.history.replaceState(null, '', monsterHref(monsterId));
    }
  }, [monsterId, storedId, setStoredId]);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterMove = useRef(false);

  /** 一覧から選んだとき（URL は置き換えるだけ） */
  const choose = useCallback(
    (id: string) => {
      setPicked({ titleId: data.id, id });
    },
    [data.id],
  );

  /** 作り方・使い道のモンスターを押したとき（URL を足して、戻るで前のモンスターに戻れるようにする） */
  const go = useCallback<Go>(
    (id) => {
      if (id === monsterId) return;
      focusAfterMove.current = true;
      window.history.pushState(null, '', monsterHref(id));
      setPicked({ titleId: data.id, id });
    },
    [data.id, monsterId],
  );

  // 押したチップは消えるので、移った先のモンスター名へフォーカスを移す（画面の先頭へも戻る）
  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    headingRef.current?.focus();
    headingRef.current?.scrollIntoView({ block: 'start' });
  }, [monsterId]);

  const how = useMemo(
    () => (monsterId ? howToMake(engine, data, monsterId) : null),
    [engine, data, monsterId],
  );
  const uses = useMemo(
    () => (monsterId ? usedFor(engine, data, monsterId) : []),
    [engine, data, monsterId],
  );

  // 上位ランクのものから先に出す
  const sortedUses = useMemo(() => {
    const rank = new Map(data.ranks.map((r) => [r.id, r.order]));
    return [...uses].sort(
      (a, b) => (rank.get(b.child.rank) ?? 0) - (rank.get(a.child.rank) ?? 0),
    );
  }, [uses, data.ranks]);

  const [showAllUses, setShowAllUses] = useState(false);
  const USE_LIMIT = 20;
  const shownUses = showAllUses ? sortedUses : sortedUses.slice(0, USE_LIMIT);

  const m = how?.monster;

  // モンスターが変わったら読み上げる
  const firstAnnounce = useRef(true);
  useEffect(() => {
    if (firstAnnounce.current) {
      firstAnnounce.current = false;
      return;
    }
    if (m) announce(`${m.name}を表示しました`);
  }, [m]);

  // 作品ごとの呼び名。DQM3 は通常配合、ほかは位階配合
  const normalLabel = data.ruleset === 'dqm3' ? '通常配合' : '位階配合';
  const hasQuad = useMemo(
    () => data.specialRecipes.some((r) => r.parents.length === 4),
    [data.specialRecipes],
  );

  /** 配合チャートの目標をこのモンスターにしてから移る */
  const chartLink = m ? (
    <Link
      href="/auto"
      onClick={() => setKey(`haigou-auto-target-${data.id}`, m.id)}
      className="btn btn-primary grow text-sm sm:grow-0"
    >
      <Icon name="tree" className="h-5 w-5" />
      <span>
        <span className="sr-only">{m.name}の</span>配合チャートを見る
      </span>
    </Link>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">モンスターを調べる</h1>
      <div className="card max-w-xl">
        <MonsterPicker
          data={data}
          value={monsterId}
          onChange={choose}
          label="調べるモンスター"
          collapseOnSelect
        />
      </div>

      {!m ? (
        <div className="card flex flex-col gap-2 text-sm">
          <p>モンスターを選ぶと、次のことが分かります。</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[var(--muted)]">
            <li>そのモンスターの作り方（親の組み合わせ）</li>
            <li>そのモンスターを親にして作れるモンスター</li>
          </ul>
          <p className="text-[var(--muted)]">
            名前はひらがなでも探せます。
            <Link href="/list" className="font-medium text-[var(--action)] underline">
              図鑑から探す
            </Link>
            こともできます。
          </p>
        </div>
      ) : (
        <>
          <div
            className="card flex flex-wrap items-center gap-3 border-l-4"
            style={{ borderLeftColor: familyColor(m.familyId) }}
          >
            <FamilyMark familyId={m.familyId} size="lg" />
            <div className="min-w-0 flex-1">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-lg font-bold [overflow-wrap:anywhere]"
              >
                {m.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <RankText rank={m.rank} />
                <span className="whitespace-nowrap text-xs text-[var(--muted)]">
                  {familyName(data, m.familyId)}
                </span>
                {m.tier !== undefined && (
                  <span className="whitespace-nowrap text-xs tabular-nums text-[var(--muted)]">
                    位階{m.tier}
                  </span>
                )}
                {m.obtainable && (
                  <AcquisitionBadge kind={m.acquisition} discontinued={m.discontinued} />
                )}
              </div>
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              {chartLink}
              <Link
                href={`/list?f=${encodeURIComponent(m.familyId)}`}
                className="btn btn-outline grow text-sm sm:grow-0"
              >
                <Icon name="book" className="h-5 w-5" />
                図鑑で{familyName(data, m.familyId)}を見る
              </Link>
            </div>
          </div>

          <section className="card" aria-labelledby="how-heading">
            <h2 id="how-heading" className="mb-3 flex items-start gap-2 text-base font-bold">
              <span aria-hidden className="step-badge">
                1
              </span>
              {m.name}の作り方
            </h2>

            {m.obtainable && (
              <p className="mb-3 rounded-lg bg-[var(--status-ok-bg)] px-3 py-2 text-sm">
                配合しなくても手に入ります
                {m.acquisitionDetail && (
                  <span className="block text-xs text-[var(--muted)]">{m.acquisitionDetail}</span>
                )}
              </p>
            )}

            {how.special.length > 0 && (
              <div className="mb-3">
                <h3 className="mb-1.5 text-sm font-bold text-[var(--muted)]">
                  特殊配合（{how.special.length}通り）
                </h3>
                <ul className="flex flex-col gap-1.5">
                  {how.special.map((r) => (
                    <li
                      key={r.recipe.id}
                      className="flex flex-wrap items-center gap-x-1.5 gap-y-2 rounded-lg border border-[var(--border)] bg-white px-2.5 py-2 text-sm"
                    >
                      {r.parents.map((p, i) => (
                        <span key={i} className="inline-flex items-center gap-1.5">
                          {i > 0 && (
                            <>
                              <span aria-hidden className="text-[var(--muted)]">
                                ×
                              </span>
                              <span className="sr-only">と</span>
                            </>
                          )}
                          {p.kind === 'monster' ? (
                            <MonsterChip monster={p.monster} data={data} go={go} />
                          ) : (
                            <ConditionChip text={p.text} />
                          )}
                        </span>
                      ))}
                      {r.quad && <span className="badge-info ml-1">4体配合</span>}
                    </li>
                  ))}
                </ul>
                {how.special.some((r) => r.quad) && (
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    4体配合は、その4体を祖父母にして2回配合し、生まれた子同士を配合します。
                  </p>
                )}
              </div>
            )}

            {how.pairs.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-sm font-bold text-[var(--muted)]">
                  {normalLabel}（
                  <span className="whitespace-nowrap tabular-nums">
                    {how.pairs.length}通りの組み合わせ
                  </span>
                  ）
                </h3>
                <PairGroups groups={how.pairs} data={data} go={go} />
              </div>
            )}

            {how.special.length === 0 && how.pairs.length === 0 && (
              <p className="text-sm text-[var(--muted)]">
                {how.pairsUnsupported
                  ? 'この作品では配合の組み合わせを一覧にできません。配合チャートで確認してください。'
                  : '配合で作ることはできません。'}
              </p>
            )}
          </section>

          <section className="card" aria-labelledby="uses-heading">
            <h2 id="uses-heading" className="mb-2 flex items-start gap-2 text-base font-bold">
              <span aria-hidden className="step-badge">
                2
              </span>
              <span>
                {m.name}を使って作れるモンスター
                <span className="ml-2 whitespace-nowrap text-sm font-normal tabular-nums text-[var(--muted)]">
                  {sortedUses.length}件
                </span>
              </span>
            </h2>
            <p className="mb-2 text-xs text-[var(--muted)]">
              {hasQuad ? '特殊配合・4体配合' : '特殊配合'}だけを出しています（{normalLabel}は含みません）。
            </p>
            {sortedUses.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">
                このモンスターを親に使う特殊配合はありません。
              </p>
            ) : (
              <>
                <ul className="flex flex-col gap-1.5">
                  {shownUses.map((u, i) => (
                    <li
                      key={`${u.child.id}-${u.method}-${i}`}
                      className="rounded-lg border border-[var(--border)] bg-white px-2.5 py-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <MonsterChip monster={u.child} data={data} go={go} />
                        <span className="badge-info">{METHOD_LABEL[u.method]}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-2">
                        <span className="text-xs text-[var(--muted)]">相方:</span>
                        {u.partnerText && <ConditionChip text={u.partnerText} />}
                        <PartnerList partners={u.partners} data={data} go={go} />
                      </div>
                    </li>
                  ))}
                </ul>
                {sortedUses.length > USE_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllUses(!showAllUses)}
                    aria-expanded={showAllUses}
                    className="btn btn-outline mt-2 text-sm"
                  >
                    {showAllUses ? '畳む' : `ほか${sortedUses.length - USE_LIMIT}件を表示する`}
                  </button>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
