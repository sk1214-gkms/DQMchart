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
import { announce } from '@/lib/announce';
import { KIND_LABEL, search } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { loadDictionary } from '@/lib/dqm4/load';
import type { Dq4Kind } from '@/lib/dqm4/types';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { Browse, ResultList, entryKey } from './results';
import type { EntryRef } from './results';
import { EntryLink, MonsterView, MoveView, SkillView, TraitView, byMovesHref } from './views';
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
      <div className="h-11 border-2 border-[var(--border)]" />
      <p className="text-sm text-[var(--muted)]">読み込み中…</p>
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
      <div className="panel flex flex-col items-start gap-3" role="alert">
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
  // 何も選んでいなければモンスターの一覧を出す（開いてすぐ見られるように）
  const shownKind: Dq4Kind = kind ?? 'monster';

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

  const list = trimmed ? (
    result.hits.length > 0 ? (
      <>
        <ResultList dict={dict} items={result.hits} go={go} activeKey={viewKey} compact={view !== null} />
        {totalHits > result.hits.length && (
          <p className="text-xs text-[var(--muted)]">先頭の{result.hits.length}件</p>
        )}
      </>
    ) : (
      <p className="py-4 text-sm">「{trimmed}」は見つかりませんでした。</p>
    )
  ) : (
    <>
      {recent.length > 0 && !view && (
        <div className="flex items-center gap-3 overflow-x-auto text-sm [scrollbar-width:none]">
          <span className="shrink-0 text-xs text-[var(--muted)]">最近</span>
          {recent.slice(0, 8).map((e) => (
            <EntryLink
              key={entryKey(e)}
              kind={e.kind}
              name={e.name}
              go={go}
              className="inline-flex min-h-8 shrink-0 items-center underline underline-offset-3"
            />
          ))}
        </div>
      )}
      {shownKind === 'move' && (
        <Link href={byMovesHref([])} className="inline-flex min-h-8 items-center self-start text-sm underline underline-offset-3">
          特技の組み合わせからスキルを探す
        </Link>
      )}
      {shownKind === 'trait' && (
        <Link href="/dqm4/materials" className="inline-flex min-h-8 items-center self-start text-sm underline underline-offset-3">
          強化素材がもらえる探検先
        </Link>
      )}
      <Browse key={shownKind} dict={dict} kind={shownKind} go={go} activeKey={viewKey} compact={view !== null} />
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="sr-only">DQM4 じてん</h1>
        <p id={hintId} className="sr-only">
          モンスター・スキル・特技・特性を、ひらがなのままでも探せます。
        </p>
        <div className="flex flex-col gap-2 lg:flex-row">
          <div className="relative flex-1">
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="DQM4 じてんを検索"
              aria-describedby={hintId}
              placeholder="名前で検索（ひらがな可）"
              className="field w-full border-2 border-[var(--foreground)] pr-12 text-base [&::-webkit-search-cancel-button]:appearance-none"
              value={input}
              onChange={(e) => onInput(e.target.value)}
              onKeyDown={onKeyDown}
            />
            {input && (
              <button
                type="button"
                aria-label="入力を消す"
                className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-xl leading-none"
                onClick={() => {
                  onInput('');
                  inputRef.current?.focus();
                }}
              >
                <span aria-hidden>×</span>
              </button>
            )}
          </div>
          {/* 種類の切り替え。検索中は「すべて」と件数を出す */}
          <div role="group" aria-label="種類" className={`seg ${view ? 'hidden lg:inline-flex' : 'flex'} *:flex-1 lg:shrink-0 lg:*:flex-none`}>
            {([...(trimmed ? [null] : []), ...KINDS] as (Dq4Kind | null)[]).map((k) => {
              const on = trimmed ? kind === k : shownKind === k;
              const n = k === null ? totalHits : result.counts[k];
              return (
                <button key={k ?? 'all'} type="button" aria-pressed={on} className="max-sm:px-0.5! max-sm:text-[0.8125rem]!" onClick={() => setKind(k)}>
                  {k === null ? 'すべて' : KIND_LABEL[k]}
                  {trimmed && <span className="ml-1 font-normal tabular-nums max-sm:ml-0 max-sm:block max-sm:text-xs max-sm:leading-none">{n}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className={view ? 'lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-8' : ''}>
        <div
          className={`flex-col gap-3 ${
            view
              ? 'hidden lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:flex lg:max-h-[calc(100dvh-var(--header-h)-2rem)] lg:overflow-y-auto lg:overscroll-contain'
              : 'flex'
          }`}
        >
          {list}
        </div>

        {view && (
          <div>
            <a
              href={listUrl}
              className="-mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-3 lg:hidden"
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState(null, '', listUrl);
              }}
            >
              {urlQ ? `「${urlQ}」の検索結果` : `${KIND_LABEL[shownKind]}一覧`}
            </a>
            <Detail dict={dict} view={view} go={go} headingRef={headingRef} />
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
