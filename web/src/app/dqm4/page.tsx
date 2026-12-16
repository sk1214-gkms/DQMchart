'use client';
// DQM4 じてん: モンスター・スキル・特技・特性を1つの検索欄でまとめて引く。
//
// 攻略サイトは「モンスターズ4 スキル」「モンスターズ4 特技」のように検索してページを探し、
// そこからさらに検索し直さないと隣の情報（その特技を覚えるスキル、そのスキルを持つモンスター）に着かない。
// ここでは名前を打つだけで種類を問わず候補が出て、どの項目からも1回押すだけで隣へ移れる。
//
// 状態は URL に残す（?q=検索語 &k=種類 &v=種類:名前）。戻るで前の項目・前の検索結果に戻れる。
// スマホは「検索結果」か「1件の中身」のどちらかを出し、PC は左に結果・右に中身を並べる。
import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { announce } from '@/lib/announce';
import { KIND_LABEL, search } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { loadDictionary } from '@/lib/dqm4/load';
import type { Dq4Kind } from '@/lib/dqm4/types';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { Browse, ResultList, entryKey } from './results';
import type { EntryRef } from './results';
import { MonsterView, MoveView, SkillView, TraitView, buildHref, byMovesHref } from './views';
import type { Go } from './views';

const KINDS: Dq4Kind[] = ['monster', 'skill', 'move', 'trait'];
const RECENT_KEY = 'dqm4-recent-v1';
const RECENT_MAX = 12;
/** PC の2列表示（左に結果・右に中身）になる幅 */
const WIDE = '(min-width: 1024px)';

function buildUrl({ q, k, v }: { q?: string; k?: Dq4Kind | null; v?: string | null }): string {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (k) p.set('k', k);
  if (v) p.set('v', v);
  const s = p.toString();
  return s ? `/dqm4?${s}` : '/dqm4';
}

function parseView(v: string | null): EntryRef | null {
  if (!v) return null;
  const i = v.indexOf(':');
  const kind = v.slice(0, i) as Dq4Kind;
  const name = v.slice(i + 1);
  return i > 0 && KINDS.includes(kind) && name ? { kind, name } : null;
}

function exists(dict: Dq4Dictionary, e: EntryRef): boolean {
  const map = { monster: dict.monsters, skill: dict.skills, move: dict.moves, trait: dict.traits }[e.kind];
  return map.has(e.name);
}

function readRecent(raw: string | null): EntryRef[] {
  try {
    const list = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.map((k: string) => parseView(k)).filter((e): e is EntryRef => e !== null) : [];
  } catch {
    return [];
  }
}

export default function Dq4Page() {
  // useSearchParams を使う部分は Suspense で包む（Next 16。静的に描くページで必要）
  return (
    <Suspense fallback={<Skeleton />}>
      <Dq4Body />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <div className="h-6 w-40 animate-pulse rounded bg-[var(--surface-selected)]" />
      <div className="h-12 animate-pulse rounded-lg bg-[var(--surface-selected)]" />
      <p className="text-sm text-[var(--muted)]">DQM4 のデータを読み込んでいます…</p>
    </div>
  );
}

function Dq4Body() {
  const [dict, setDict] = useState<Dq4Dictionary | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadDictionary().then(
      (d) => alive && setDict(d),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (failed) {
    return (
      <div className="card flex flex-col items-start gap-3" role="alert">
        <p>DQM4 のデータを読み込めませんでした。電波の良いところで、もう一度試してください。</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setFailed(false);
            setAttempt((a) => a + 1);
          }}
        >
          もう一度読み込む
        </button>
      </div>
    );
  }
  if (!dict) return <Skeleton />;
  return <Dictionary dict={dict} />;
}

function Dictionary({ dict }: { dict: Dq4Dictionary }) {
  const searchParams = useSearchParams();
  const urlQ = searchParams.get('q') ?? '';
  const urlK = searchParams.get('k') as Dq4Kind | null;
  const kind = urlK && KINDS.includes(urlK) ? urlK : null;
  const parsed = parseView(searchParams.get('v'));
  const view = parsed && exists(dict, parsed) ? parsed : null;
  const viewKey = view ? entryKey(view) : undefined;

  // 打っている文字。URL への書き込みは少し待ってからまとめて行う（1文字ごとに履歴を書き換えない）
  const [input, setInput] = useState(urlQ);
  const [seenQ, setSeenQ] = useState(urlQ);
  if (urlQ !== seenQ) {
    // 戻る・進むで URL の検索語が変わったら、検索欄もそれに合わせる
    setSeenQ(urlQ);
    setInput(urlQ);
  }
  useEffect(() => {
    if (input === (new URLSearchParams(window.location.search).get('q') ?? '')) return;
    const t = window.setTimeout(() => {
      const cur = new URLSearchParams(window.location.search);
      window.history.replaceState(null, '', buildUrl({ q: input, k: kind, v: cur.get('v') }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [input, kind]);

  const result = useMemo(() => search(dict, input, kind), [dict, input, kind]);
  const totalHits = KINDS.reduce((n, k) => n + result.counts[k], 0);
  const trimmed = input.trim();

  // 件数を読み上げる（打ち終わるのを少し待つ）
  useEffect(() => {
    if (!trimmed) return;
    const t = window.setTimeout(() => announce(totalHits > 0 ? `${totalHits}件見つかりました` : '見つかりませんでした'), 700);
    return () => window.clearTimeout(t);
  }, [trimmed, totalHits]);

  const rawRecent = useSyncExternalStore(
    (cb) => subscribeKey(RECENT_KEY, cb),
    () => getKey(RECENT_KEY),
    () => null,
  );
  const recent = useMemo(() => readRecent(rawRecent).filter((e) => exists(dict, e)), [rawRecent, dict]);

  const inputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 一覧に戻ったとき、前に見ていた位置へ戻すための、一覧ごとのスクロール位置
  const listScroll = useRef(new Map<string, number>());
  // 画面の中で項目を移ったか（名前を押した・戻る/進む）。移ったときだけ、中身の名前へフォーカスを移す
  const moved = useRef(false);
  useEffect(() => {
    const onPop = () => {
      moved.current = true;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback<Go>(
    (k, name) => {
      const cur = new URLSearchParams(window.location.search);
      if (!cur.get('v')) {
        listScroll.current.set(buildUrl({ q: input, k: kind }), window.scrollY);
        // 打ってすぐ Enter を押すと、検索語を URL に書く前（少し待ってから書く）に移ってしまう。
        // 戻ったときに検索結果が出るよう、今の検索語を書いてから移る
        if ((cur.get('q') ?? '') !== input) window.history.replaceState(null, '', buildUrl({ q: input, k: kind }));
      }
      moved.current = true;
      window.history.pushState(null, '', buildUrl({ q: input, k: kind, v: `${k}:${name}` }));
      const key = `${k}:${name}`;
      setKey(RECENT_KEY, JSON.stringify([key, ...readRecent(getKey(RECENT_KEY)).map(entryKey).filter((x) => x !== key)].slice(0, RECENT_MAX)));
    },
    [input, kind],
  );

  // 中身を開いたら、その名前へフォーカスを移し、画面の先頭から見せる。
  // 移すのは画面の中で移ったとき（名前を押した・戻る/進む）だけ。URL から直接開いたときは動かさない
  // （何もしていないのに名前に枠が出るため）
  useLayoutEffect(() => {
    if (!viewKey || !moved.current) return;
    moved.current = false;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [viewKey]);

  // 一覧に戻ったら、前に見ていた位置へ戻す（スマホ。PC は一覧が左に出たままなので動かさない）
  const listUrl = buildUrl({ q: urlQ, k: kind });
  const prevView = useRef(viewKey);
  useLayoutEffect(() => {
    const was = prevView.current;
    prevView.current = viewKey;
    if (!was || viewKey || window.matchMedia(WIDE).matches) return;
    window.scrollTo({ top: listScroll.current.get(listUrl) ?? 0 });
  }, [viewKey, listUrl]);

  // PC で開いたとき、何も見ていなければ検索欄にフォーカスする（スマホはキーボードが出てしまうのでしない）
  useEffect(() => {
    if (window.matchMedia(WIDE).matches && window.matchMedia('(pointer: fine)').matches && !viewKey) {
      inputRef.current?.focus();
    }
    // 開いたときだけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onInput = (value: string) => {
    setInput(value);
    // スマホで中身を見ているときに打ち始めたら、検索結果に切り替える（戻るで中身に戻れる）
    if (view && !window.matchMedia(WIDE).matches) {
      window.history.pushState(null, '', buildUrl({ q: value, k: kind }));
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && result.hits[0]) {
      e.preventDefault();
      go(result.hits[0].kind, result.hits[0].name);
    } else if (e.key === 'Escape' && input) {
      e.preventDefault();
      onInput('');
    }
  };

  const setKind = (k: Dq4Kind | null) => {
    window.history.replaceState(null, '', buildUrl({ q: input, k, v: view ? entryKey(view) : null }));
  };

  const hintId = useId();
  const kindsId = useId();

  const list = trimmed ? (
    result.hits.length > 0 ? (
      <>
        <ResultList dict={dict} items={result.hits} go={go} activeKey={viewKey} />
        {totalHits > result.hits.length && (
          <p className="text-xs text-[var(--muted)]">多いので先頭の{result.hits.length}件を出しています。もう少し打つと絞り込めます。</p>
        )}
      </>
    ) : (
      <p className="py-6 text-center text-sm text-[var(--muted)]">
        「{trimmed}」は見つかりませんでした。
        <br />
        名前の一部だけでも探せます（例：「ごくい」「ぶれいく」）。
      </p>
    )
  ) : kind ? (
    <Browse dict={dict} kind={kind} go={go} activeKey={viewKey} />
  ) : (
    <Home dict={dict} recent={recent} go={go} setKind={setKind} />
  );

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="flex flex-col gap-3 lg:sticky lg:top-[calc(var(--header-h)+16px)] lg:max-h-[calc(100dvh-var(--header-h)-32px)] lg:overflow-y-auto lg:overscroll-contain lg:px-1 lg:pb-2">
        <div className={view ? 'hidden lg:block' : ''}>
          <h1 className="text-lg font-bold">DQM4 じてん</h1>
          <p id={hintId} className="text-xs text-[var(--muted)]">
            モンスター・スキル・特技・特性をまとめて探せます。ひらがなのままでも探せます。
          </p>
        </div>
        <div className="relative">
          <Icon
            name="search"
            className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="DQM4 じてんを検索"
            aria-describedby={hintId}
            placeholder="名前で探す（例：めらぞーま）"
            className="field w-full pl-10 pr-12 text-base [&::-webkit-search-cancel-button]:appearance-none"
            value={input}
            onChange={(e) => onInput(e.target.value)}
            onKeyDown={onKeyDown}
          />
          {input && (
            <button
              type="button"
              aria-label="入力を消す"
              className="absolute right-0.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-[var(--muted)] hover:text-[var(--foreground)]"
              onClick={() => {
                onInput('');
                inputRef.current?.focus();
              }}
            >
              <span aria-hidden className="text-xl leading-none">
                ×
              </span>
            </button>
          )}
        </div>

        <div className={`flex-col gap-3 ${view ? 'hidden lg:flex' : 'flex'}`}>
          {/* はじめの画面（検索欄が空で種類も選んでいない）では出さない。下の「一覧から探す」と同じ役目なので */}
          {(trimmed || kind) && (
            // 1段に収め、はみ出す分は横にずらして見る。検索中は1件も無い種類を出さない（選んでいる種類は外せるよう残す）
            <div
              role="group"
              aria-labelledby={kindsId}
              className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
            >
              <span id={kindsId} className="sr-only">
                種類で絞り込む
              </span>
              <button
                type="button"
                className="chip-toggle shrink-0"
                aria-pressed={kind === null}
                onClick={() => setKind(null)}
              >
                すべて
                {trimmed && <span className="ml-1 tabular-nums">{totalHits}</span>}
              </button>
              {KINDS.filter((k) => !trimmed || result.counts[k] > 0 || kind === k).map((k) => (
                <button
                  key={k}
                  type="button"
                  className="chip-toggle shrink-0"
                  aria-pressed={kind === k}
                  onClick={() => setKind(kind === k ? null : k)}
                >
                  {KIND_LABEL[k]}
                  {trimmed && <span className="ml-1 tabular-nums">{result.counts[k]}</span>}
                </button>
              ))}
            </div>
          )}
          {list}
        </div>
      </div>

      <div className={view ? 'card' : 'hidden lg:block'}>
        {view ? (
          <>
            <a
              href={listUrl}
              className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--action)] lg:hidden"
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState(null, '', listUrl);
              }}
            >
              <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
              {urlQ ? `「${urlQ}」の検索結果` : kind ? `${KIND_LABEL[kind]}の一覧` : 'じてんのはじめ'}に戻る
            </a>
            <Detail dict={dict} view={view} go={go} headingRef={headingRef} />
          </>
        ) : (
          <div className="card flex flex-col gap-2 text-sm text-[var(--muted)]">
            <p>左の検索結果・一覧から選ぶと、ここに中身が出ます。</p>
            <p>中に出てくる名前を押すと、その項目へ移ります（戻るで前の項目へ）。</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Detail({
  dict,
  view,
  go,
  headingRef,
}: {
  dict: Dq4Dictionary;
  view: EntryRef;
  go: Go;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const props = { dict, go, headingRef };
  // 中身を出し分ける。key を付けて、項目が変わったら中の状態（「すべて見る」など）を戻す
  if (view.kind === 'move') return <MoveView key={view.name} move={dict.moves.get(view.name)!} {...props} />;
  if (view.kind === 'skill') return <SkillView key={view.name} skill={dict.skills.get(view.name)!} {...props} />;
  if (view.kind === 'trait') return <TraitView key={view.name} trait={dict.traits.get(view.name)!} {...props} />;
  return <MonsterView key={view.name} monster={dict.monsters.get(view.name)!} {...props} />;
}

/** 検索欄が空で種類も選んでいないとき: 最近見たものと、種類ごとの一覧の入口 */
function Home({
  dict,
  recent,
  go,
  setKind,
}: {
  dict: Dq4Dictionary;
  recent: EntryRef[];
  go: Go;
  setKind: (k: Dq4Kind) => void;
}) {
  const counts: Record<Dq4Kind, number> = {
    monster: dict.data.monsters.length,
    skill: dict.data.skills.length,
    move: dict.data.moves.length,
    trait: dict.data.traits.length,
  };
  return (
    <div className="flex flex-col gap-4">
      {recent.length > 0 && (
        <section aria-labelledby="dq4-recent" className="flex flex-col gap-1">
          <h2 id="dq4-recent" className="text-sm font-bold">
            最近見たもの
          </h2>
          <ResultList dict={dict} items={recent} go={go} />
        </section>
      )}
      <section aria-labelledby="dq4-browse" className="flex flex-col gap-2">
        <h2 id="dq4-browse" className="text-sm font-bold">
          一覧から探す
        </h2>
        <ul className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <li key={k} className="flex">
              <button
                type="button"
                className="flex min-h-14 w-full flex-col items-start justify-center rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-left transition-colors hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
                onClick={() => setKind(k)}
              >
                <span className="font-semibold">{KIND_LABEL[k]}</span>
                <span className="text-xs tabular-nums text-[var(--muted)]">{counts[k]}件</span>
              </button>
            </li>
          ))}
        </ul>
        <Link
          href={buildHref()}
          className="flex min-h-14 items-center gap-2 rounded-lg border border-[var(--action)] bg-white px-3 py-2 transition-colors hover:bg-[var(--surface-hover)]"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">対戦PTを組む</span>
            <span className="text-xs text-[var(--muted)]">特性 → モンスターを比べる → スキル → 手に入れ方 → 系統ボーナス</span>
          </span>
          <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
        </Link>
        <Link
          href="/dqm4/speed"
          className="flex min-h-14 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 transition-colors hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">行動順を調べる</span>
            <span className="text-xs text-[var(--muted)]">乱数を入れても、サポート役が必ず先に動けるか</span>
          </span>
          <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
        </Link>
        <Link
          href="/dqm4/materials"
          className="flex min-h-14 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 transition-colors hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">探検隊でもらえる素材</span>
            <span className="text-xs text-[var(--muted)]">アクセサリー強化の素材が、どの探検先でもらえるか</span>
          </span>
          <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
        </Link>
        <Link
          href={byMovesHref([])}
          className="flex min-h-14 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 transition-colors hover:border-[var(--action)] hover:bg-[var(--surface-hover)]"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">特技からスキルを探す</span>
            <span className="text-xs text-[var(--muted)]">欲しい特技を複数選んで、すべて／どれか覚えるスキルを出す</span>
          </span>
          <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
        </Link>
      </section>
      <p className="text-xs text-[var(--muted)]">
        データは攻略サイト Game-Cap から事実（名前・ポイント・MP・耐性・出現場所・配合）だけを集めたものです（{dict.data.fetched}
        時点）。効果の説明はこのアプリの言葉で短く書いています。
      </p>
    </div>
  );
}
