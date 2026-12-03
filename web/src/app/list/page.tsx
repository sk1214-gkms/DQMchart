'use client';
// モンスター図鑑: そのタイトルのモンスターを一覧して探す。
//
// 名前が分かっているなら「モンスターを調べる」の絞り込みで足りるが、
// 「？？？系のSSランクって何がいるんだっけ」のように眺めて探す入口が無かった。
//
// 絞り込み（名前・系統・ランク）は URL（?q=&f=&r=）に残す。戻ったり共有したりしても同じ一覧が出るように。
// ホームの系統リンクから来たとき（?family=<系統ID>）はその系統で絞った状態で開く。
import {
  Suspense,
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AcquisitionBadge,
  FamilyMark,
  RankText,
  familyColor,
  familyName,
} from '@/components/MonsterBadges';
import { Icon } from '@/components/Icon';
import { useTitleData, useTitleReady } from '@/components/TitleProvider';
import { announce } from '@/lib/announce';
import { normalizeForSearch } from '@/lib/battle/monsters';
import { getRuleset } from '@/lib/engine/registry';
import { useStoredValue } from '@/lib/useStoredValue';
import type { BreedingRuleset, FamilyDef, Monster, TitleData } from '@/lib/engine/types';
import { facetCounts, filterMonsters } from './filter';
import type { ListConditions } from './filter';

type SortKey = 'tier' | 'rank' | 'name';

/** 一覧の区切り（系統で分けないときは family が null の1つだけ） */
interface MonsterGroup {
  family: FamilyDef | null;
  monsters: Monster[];
}

/**
 * 0体のチップ（今の条件では1体も出ない）の見た目。押せないことを、灰色の地・点線の枠・灰色のアイコンで示す。
 * disabled にすると、フォーカスしたまま選択を外したときにフォーカスが失われるので、
 * aria-disabled にして押しても何もしないようにする（読み上げでは「使用不可」と伝わる）
 */
const CHIP_OFF =
  'aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:bg-[var(--surface-sunken)] aria-disabled:font-normal aria-disabled:text-[var(--disabled-fg)] aria-disabled:[&_.family-chip]:grayscale';

/** URL に残す絞り込み */
interface ListQuery {
  q: string;
  f: string[];
  r: string[];
}

function parseQuery(sp: URLSearchParams): ListQuery {
  const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);
  return {
    q: sp.get('q') ?? '',
    // ?family= はホームの系統リンクから来たとき
    f: list(sp.get('f') ?? sp.get('family')),
    r: list(sp.get('r')),
  };
}

function buildQuery({ q, f, r }: ListQuery): string {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (f.length) p.set('f', f.join(','));
  if (r.length) p.set('r', r.join(','));
  return p.toString();
}

/** 配列の要素をトグルする */
function toggle(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
}

// 「今このタイトルで手に入るか」は全モンスターぶん配合をさかのぼるので重い（作品によっては数百ミリ秒）。
// 一覧を先に出してから少しずつ（1回 12ms まで）計算し、終わったら「入手不可」を付ける。
// 結果は作品ごとに覚えておき、図鑑を開き直したときは使い回す。
const reachableDone = new Map<string, Set<string>>();
const reachableRunning = new Set<string>();
const reachableListeners = new Set<() => void>();

function startReachable(engine: BreedingRuleset, data: TitleData): void {
  if (reachableDone.has(data.id) || reachableRunning.has(data.id)) return;
  reachableRunning.add(data.id);
  const out = new Set<string>();
  let i = 0;
  const step = () => {
    const until = performance.now() + 12;
    while (i < data.monsters.length && performance.now() < until) {
      const m = data.monsters[i++];
      if (engine.plan(m.id, data)) out.add(m.id);
    }
    if (i < data.monsters.length) {
      window.setTimeout(step, 0);
      return;
    }
    reachableDone.set(data.id, out);
    reachableRunning.delete(data.id);
    reachableListeners.forEach((cb) => cb());
  };
  window.setTimeout(step, 0);
}

/** 手に入るモンスターの集合。計算が終わるまでは null */
function useReachable(engine: BreedingRuleset, data: TitleData): Set<string> | null {
  const subscribe = useCallback(
    (cb: () => void) => {
      reachableListeners.add(cb);
      startReachable(engine, data);
      return () => {
        reachableListeners.delete(cb);
      };
    },
    [engine, data],
  );
  return useSyncExternalStore(
    subscribe,
    () => reachableDone.get(data.id) ?? null,
    () => null,
  );
}

/**
 * 一覧の1件。押すと「モンスターを調べる」でそのモンスターを開く。
 * 系統は左端の帯で示す。系統ごとに分けているときは見出しに系統名とアイコンがあるので、
 * カードには丸アイコンを置かない（同じことを3回示さない。名前の幅も広く取れる）。
 * 分けていないときは丸アイコンと系統名を出す（色だけで系統を伝えない）。
 */
const MonsterCard = memo(function MonsterCard({
  monster,
  reachable,
  familyLabel,
  showFamily,
}: {
  monster: Monster;
  reachable: boolean;
  familyLabel: string;
  /** 系統で分けていないときは系統を丸アイコンと文字でも出す */
  showFamily: boolean;
}) {
  return (
    <Link
      href={`/monster?m=${encodeURIComponent(monster.id)}`}
      prefetch={false}
      className={`flex h-full w-full min-w-0 items-start gap-2 rounded-lg border border-l-4 border-[var(--border)] p-2 text-left transition-[box-shadow] hover:shadow-[var(--shadow-raised)] ${
        reachable ? 'bg-white' : 'bg-[var(--surface-sunken)]'
      }`}
      style={{ borderLeftColor: familyColor(monster.familyId) }}
    >
      {showFamily && <FamilyMark familyId={monster.familyId} size="sm" />}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {/* 2列だと「メタルスコーピオ／ン」のように1文字だけ次の行に落ちるので、行の長さをそろえて折る */}
        <span className="text-balance text-sm font-semibold leading-snug [overflow-wrap:anywhere]">
          {monster.name}
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[var(--muted)]">
          <RankText rank={monster.rank} />
          {monster.tier !== undefined && (
            <span className="whitespace-nowrap tabular-nums">位階{monster.tier}</span>
          )}
          {/* 分けているときも、リンクだけをたどる読み上げのために系統名を添える */}
          <span className={showFamily ? 'whitespace-nowrap' : 'sr-only'}>{familyLabel}</span>
          {monster.obtainable ? (
            <AcquisitionBadge kind={monster.acquisition} discontinued={monster.discontinued} />
          ) : (
            <span className="badge font-normal text-[var(--muted)]">配合で作る</span>
          )}
          {!reachable && <span className="badge-ng">入手不可</span>}
        </span>
      </span>
    </Link>
  );
});

/** 読み込み中の骨組み。作品の保存値を読むまで一覧を出さない（DQM3 の一覧が一瞬出て入れ替わらないように） */
function ListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <h1 className="text-xl font-bold">モンスター図鑑</h1>
      <p role="status" className="sr-only">
        読み込み中です
      </p>
      <div aria-hidden className="card flex flex-col gap-3">
        <div className="h-11 rounded-lg bg-[var(--surface-sunken)]" />
        <div className="h-24 rounded-lg bg-[var(--surface-sunken)]" />
        <div className="h-20 rounded-lg bg-[var(--surface-sunken)]" />
      </div>
      <div aria-hidden className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-[92px] rounded-lg bg-[var(--surface-sunken)]" />
        ))}
      </div>
    </div>
  );
}

export default function ListPage() {
  // useSearchParams を使う部分は Suspense で包む（Next 16。静的に描くページで必要）
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ListGate />
    </Suspense>
  );
}

function ListGate() {
  const data = useTitleData();
  const ready = useTitleReady();
  if (!ready) return <ListSkeleton />;
  return <ListBody data={data} />;
}

function ListBody({ data }: { data: TitleData }) {
  const engine = useMemo(() => getRuleset(data.ruleset), [data.ruleset]);
  const searchParams = useSearchParams();
  const sortId = useId();

  // 絞り込みは開いたときの URL から始める。以後は変えるたびに URL を書き換える（履歴は増やさない）
  const [query, setQuery] = useState<ListQuery>(() => parseQuery(searchParams));
  const queryString = buildQuery(query);
  // URL と絞り込みがずれたら（上のタブで図鑑を開き直したときなど）、絞り込みのほうを URL に書き戻す
  const urlString = searchParams.toString();
  useEffect(() => {
    const current = window.location.search.replace(/^\?/, '');
    if (current === queryString) return;
    // Next の router と連動する History API で書き換える（入力のたびにサーバーへ問い合わせない）
    window.history.replaceState(
      null,
      '',
      queryString ? `?${queryString}` : window.location.pathname,
    );
  }, [queryString, urlString]);

  const [sort, setSort] = useStoredValue(
    'haigou-list-sort',
    useCallback((v: string) => v === 'tier' || v === 'rank' || v === 'name', []),
  );
  const [hideUnreachable, setHideUnreachable] = useStoredValue(
    'haigou-list-hide',
    useCallback((v: string) => v === 'on' || v === 'off', []),
  );
  const [grouped, setGrouped] = useStoredValue(
    'haigou-list-group',
    useCallback((v: string) => v === 'on' || v === 'off', []),
  );
  const sortKey = (sort || (data.ruleset === 'dqm3' ? 'rank' : 'tier')) as SortKey;
  const hide = hideUnreachable === 'on';
  const byFamily = grouped !== 'off';

  // 作品を切り替えても絞り込みは残すので、今の作品に無い系統・ランクは条件に入れない
  const families = useMemo(
    () => new Set(data.families.filter((f) => query.f.includes(f.id)).map((f) => f.id)),
    [data.families, query.f],
  );
  const ranks = useMemo(
    () => new Set(data.ranks.filter((r) => query.r.includes(r.id)).map((r) => r.id)),
    [data.ranks, query.r],
  );
  // 入力中も打ち込みが引っかからないよう、一覧の絞り込みは少し遅れてよい
  const deferredText = useDeferredValue(query.q);
  const text = normalizeForSearch(deferredText);

  const reachable = useReachable(engine, data);

  const normalizedNames = useMemo(
    () => new Map(data.monsters.map((m) => [m.id, normalizeForSearch(m.name)])),
    [data.monsters],
  );

  const rankOrder = useMemo(
    () => new Map(data.ranks.map((r) => [r.id, r.order])),
    [data.ranks],
  );

  const conditions = useMemo(
    (): ListConditions => ({ text, families, ranks, reachable: hide ? reachable : null }),
    [text, families, ranks, hide, reachable],
  );

  // 系統・ランクごとの数（チップに出す）。今の名前・もう一方の軸・入手不可を隠すの条件で数える
  const counts = useMemo(
    () => facetCounts(data.monsters, normalizedNames, conditions),
    [data.monsters, normalizedNames, conditions],
  );

  const shown = useMemo(() => {
    const list = filterMonsters(data.monsters, normalizedNames, conditions);
    const cmp = (a: Monster, b: Monster) => {
      if (sortKey === 'name') return a.name.localeCompare(b.name, 'ja');
      if (sortKey === 'rank') {
        const d = (rankOrder.get(a.rank) ?? 0) - (rankOrder.get(b.rank) ?? 0);
        if (d !== 0) return d;
      }
      return (a.tier ?? Number.MAX_SAFE_INTEGER) - (b.tier ?? Number.MAX_SAFE_INTEGER);
    };
    return list.sort(cmp);
  }, [data.monsters, normalizedNames, conditions, sortKey, rankOrder]);

  // 系統ごとにまとめる（そのほうが目的のモンスターを見つけやすい）
  const groups = useMemo((): MonsterGroup[] => {
    if (!byFamily) return [{ family: null, monsters: shown }];
    return data.families
      .map((f) => ({ family: f, monsters: shown.filter((m) => m.familyId === f.id) }))
      .filter((g) => g.monsters.length > 0);
  }, [byFamily, data.families, shown]);

  // 開いた直後は先頭の数十体だけを描き、残りは画面が出てから少しずつ描く
  // （React が合間に入力を受け付けられるので、500 体以上を一度に描いて固まらない）
  const firstGroups = useMemo(() => {
    let left = 40;
    const out: MonsterGroup[] = [];
    for (const g of groups) {
      if (left <= 0) break;
      out.push({ ...g, monsters: g.monsters.slice(0, left) });
      left -= g.monsters.length;
    }
    return out;
  }, [groups]);
  const renderedGroups = useDeferredValue(groups, firstGroups);

  // 絞り込みを変えたら件数を読み上げる（開いた直後は読まない）
  const filterKey = `${text}|${[...families].join()}|${[...ranks].join()}|${hide}`;
  const firstAnnounce = useRef(true);
  useEffect(() => {
    if (firstAnnounce.current) {
      firstAnnounce.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      announce(shown.length === 0 ? '条件に合うモンスターがいません' : `${shown.length}体が見つかりました`);
    }, 400);
    return () => window.clearTimeout(t);
  }, [filterKey, shown.length]);

  const activeCount = families.size + ranks.size + (query.q ? 1 : 0);
  const searchRef = useRef<HTMLInputElement>(null);
  // スマホでは系統・ランク・並び順をたたんでおく（開いたままだと一覧が画面の下に押し出される）。PC は常に出す
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanelId = useId();
  const chipCount = families.size + ranks.size;

  const clearFilters = () => {
    setQuery({ q: '', f: [], r: [] });
    announce('絞り込みを解除しました');
    // 押したボタンは消えるので、次に操作しそうな検索欄へ移る
    searchRef.current?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h1 className="text-xl font-bold">モンスター図鑑</h1>
        <span className="whitespace-nowrap text-sm tabular-nums text-[var(--muted)]">
          {shown.length}体 / 全{data.monsters.length}体
        </span>
        {!reachable && (
          <span className="whitespace-nowrap text-xs text-[var(--muted)]">入手できるかを確認中…</span>
        )}
      </div>

      <div className="card flex min-w-0 flex-col gap-3">
        <div className="flex gap-2">
          <input
            ref={searchRef}
            className="field min-w-0 flex-1"
            type="search"
            placeholder="名前（ひらがな可）"
            aria-label="モンスターを名前で絞り込み"
            autoComplete="off"
            enterKeyHint="search"
            value={query.q}
            onChange={(e) => {
              const q = e.target.value;
              setQuery((s) => ({ ...s, q }));
            }}
          />
          <button
            type="button"
            className="btn btn-outline shrink-0 gap-1 px-3 text-sm sm:hidden"
            aria-expanded={filtersOpen}
            aria-controls={filterPanelId}
            onClick={() => setFiltersOpen((o) => !o)}
          >
            <Icon name="filter" className="h-5 w-5 text-[var(--muted)]" />
            {/* 320px のような狭い画面では検索欄に幅を譲り、文字は読み上げだけにする */}
            <span className="sr-only min-[360px]:not-sr-only">絞り込み</span>
            {chipCount > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--action)] px-1 text-xs font-bold tabular-nums text-white">
                {chipCount}
                <span className="sr-only">件選択中</span>
              </span>
            )}
            <Icon
              name="chevron-right"
              className={`h-4 w-4 transition-transform ${filtersOpen ? '-rotate-90' : 'rotate-90'}`}
            />
          </button>
        </div>

        <div id={filterPanelId} className={`${filtersOpen ? 'flex' : 'hidden'} flex-col gap-3 sm:flex`}>
          <div role="group" aria-labelledby="list-family-label">
            <p id="list-family-label" className="mb-1 text-xs font-semibold">
              系統
            </p>
            <div className="flex flex-wrap gap-x-1.5 gap-y-2">
              {data.families.map((f) => {
                const n = counts.fam.get(f.id) ?? 0;
                const pressed = families.has(f.id);
                // 0体のものは押せない見た目にする。選んでいるものは外せるよう押せるままにする
                const off = n === 0 && !pressed;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      if (!off) setQuery((s) => ({ ...s, f: toggle(s.f, f.id) }));
                    }}
                    aria-pressed={pressed}
                    aria-disabled={off || undefined}
                    aria-label={`${f.name} ${n}体`}
                    className={`chip-toggle ${CHIP_OFF}`}
                  >
                    <FamilyMark familyId={f.id} size="xs" />
                    {f.name.replace('系', '')}
                    <span className="tabular-nums font-normal text-[var(--muted)]">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div role="group" aria-labelledby="list-rank-label">
            <p id="list-rank-label" className="mb-1 text-xs font-semibold">
              ランク
            </p>
            <div className="flex flex-wrap gap-x-1.5 gap-y-2">
              {data.ranks.map((r) => {
                const n = counts.rank.get(r.id) ?? 0;
                const pressed = ranks.has(r.id);
                const off = n === 0 && !pressed;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      if (!off) setQuery((s) => ({ ...s, r: toggle(s.r, r.id) }));
                    }}
                    aria-pressed={pressed}
                    aria-disabled={off || undefined}
                    aria-label={`${r.id}ランク ${n}体`}
                    className={`chip-toggle font-bold ${CHIP_OFF}`}
                  >
                    {r.id}
                    <span className="tabular-nums font-normal text-[var(--muted)]">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] pt-2">
            <span className="flex items-center gap-2">
              <label htmlFor={sortId} className="text-sm">
                並び順
              </label>
              <select
                id={sortId}
                className="field w-auto"
                value={sortKey}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="tier">位階順</option>
                <option value="rank">ランク順</option>
                <option value="name">名前順</option>
              </select>
            </span>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={byFamily}
                onChange={(e) => setGrouped(e.target.checked ? 'on' : 'off')}
              />
              系統ごとに分ける
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={hide}
                onChange={(e) => setHideUnreachable(e.target.checked ? 'on' : 'off')}
              />
              今は入手できないものを隠す
            </label>
            {activeCount > 0 && (
              <button type="button" onClick={clearFilters} className="btn btn-outline ml-auto text-sm">
                絞り込みを解除する
              </button>
            )}
          </div>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="card flex flex-col items-start gap-3">
          <p className="text-sm text-[var(--muted)]">
            条件に合うモンスターがいません。名前の一部だけを入れるか、系統・ランクの条件を減らしてください。
          </p>
          {activeCount > 0 && (
            <button type="button" onClick={clearFilters} className="btn btn-outline text-sm">
              絞り込みを解除する
            </button>
          )}
        </div>
      ) : (
        renderedGroups.map((g) => (
          <section
            key={g.family?.id ?? 'all'}
            aria-labelledby={g.family ? `list-group-${g.family.id}` : undefined}
            aria-label={g.family ? undefined : 'モンスターの一覧'}
            // 画面外の区切りは描画を後回しにする（526 体を一度に並べると重いため）。
            // 描く前の仮の高さは列数（2・3・4 列）ごとの行数から見積もる
            className="[content-visibility:auto] [contain-intrinsic-size:auto_var(--cis-2)] sm:[contain-intrinsic-size:auto_var(--cis-3)] lg:[contain-intrinsic-size:auto_var(--cis-4)]"
            style={
              {
                '--cis-2': `${Math.ceil(g.monsters.length / 2) * 88 + 40}px`,
                '--cis-3': `${Math.ceil(g.monsters.length / 3) * 80 + 40}px`,
                '--cis-4': `${Math.ceil(g.monsters.length / 4) * 80 + 40}px`,
              } as CSSProperties
            }
          >
            {g.family && (
              <h2
                id={`list-group-${g.family.id}`}
                className="mb-2 flex items-center gap-2 text-base font-bold"
              >
                <FamilyMark familyId={g.family.id} size="sm" />
                {g.family.name}
                <span className="whitespace-nowrap text-sm font-normal tabular-nums text-[var(--muted)]">
                  {g.monsters.length}体
                </span>
              </h2>
            )}
            <ul className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
              {g.monsters.map((m) => (
                <li key={m.id} className="min-w-0">
                  <MonsterCard
                    monster={m}
                    reachable={!reachable || reachable.has(m.id)}
                    familyLabel={familyName(data, m.familyId)}
                    showFamily={!byFamily}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <p className="text-xs text-[var(--muted)]">
        モンスターを押すと、そのモンスターの作り方と使い道を表示します。
        「入手不可」は配信終了などで今は手に入らないものです（{familyName(data, 'unknown')}
        などにも含まれます）。
      </p>
    </div>
  );
}
