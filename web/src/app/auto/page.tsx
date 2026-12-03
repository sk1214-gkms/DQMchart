'use client';
// 配合チャート（自動生成）: 目標モンスターから配合ツリーを逆算し、手順・素材・図で見せる。
//
// 速さのための分け方:
// - 計算（どう作るか・どこに並べるか）は目標などが変わったときだけ。図の向きは座標の付け直しだけにする
// - 目標を選んだ直後は「計算中…」の骨組みを先に出し、計算はそのあとで行う（useDeferredValue）
// - 見ていない表示（図・番号順の一覧）は描かない
//
// 目標を選んだら選択欄（名前・系統ランク・一覧の3段）は「目標：○○［変更する］」の1行に畳む。
// 開いたままだとスマホでは手順の先頭が最初の画面に入らないため。
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { ReactFlowProvider } from '@xyflow/react';
import { MonsterPicker } from '@/components/MonsterPicker';
import { FamilyMark, RankText, acquisitionLabel, familyName } from '@/components/MonsterBadges';
import { useOrientation } from '@/components/Orientation';
import { useTitleData } from '@/components/TitleProvider';
import { CopyTreeButton, PlanTree } from '@/components/PlanTree';
import type { PlanResolver, TreeChecklist } from '@/components/PlanTree';
import { Segmented } from '@/components/chart/Segmented';
import { MOBILE_QUERY, useMediaQuery } from '@/components/chart/useMediaQuery';
import { useChecklist } from '@/components/chart/storage';
import { getRuleset } from '@/lib/engine/registry';
import { explainUnreachable } from '@/lib/engine/blockers';
import { useStoredValue } from '@/lib/useStoredValue';
import { announce } from '@/lib/announce';
import type { Monster, TitleData } from '@/lib/engine/types';
import { buildGraph, cachedPlanByBreeding, countBreedings, layoutGraph } from './flow';
import type { BreedStep } from './flow';
import { ChartView, autoLegend } from './ChartView';
import { MaterialsList } from './MaterialsList';
import { StepList } from './StepList';

type ResultView = 'steps' | 'materials' | 'chart';

/** 画像保存はReactFlowの状態を参照するため、ページ全体をProviderで包む */
export default function AutoPage() {
  return (
    <ReactFlowProvider>
      <AutoPageContent />
    </ReactFlowProvider>
  );
}

/**
 * `/auto?target=<モンスターID>` で開かれたら、その目標を選ぶ（保存してある前回の目標より優先）。
 * 一度反映したら URL からは外す（そのあと別の目標を選んでも、再読み込みで戻らないように）。
 */
function TargetFromUrl({
  data,
  onTarget,
}: {
  data: TitleData;
  onTarget: (id: string, valid: boolean) => void;
}) {
  const params = useSearchParams();
  const target = params.get('target');
  useEffect(() => {
    if (!target) return;
    onTarget(target, data.monsters.some((m) => m.id === target));
    const url = new URL(window.location.href);
    url.searchParams.delete('target');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [target, data, onTarget]);
  return null;
}

function AutoPageContent() {
  const data = useTitleData();
  // 選んだモンスターは保存する。スマホでタブが破棄されても選び直しにならないように
  const [targetId, setTargetId] = useStoredValue(
    `haigou-auto-target-${data.id}`,
    useCallback((v: string) => data.monsters.some((m) => m.id === v), [data]),
  );
  const [urlNotice, setUrlNotice] = useState('');

  const [orientation, setOrientation] = useOrientation();
  // 直接入手できるモンスターでも配合ルートを見たいときに切り替える
  const [forceBreeding, setForceBreeding] = useState(false);
  // 図や素材の一覧で「配合で作る手順を開く」を押したモンスター
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // 配合手順の見せ方（ツリー＝親子関係が分かる／番号順＝上から順に作業できる）
  // 表示形式は覚えておく。既定を変えると「前の表示が無くなった」と見えてしまうため
  const [storedStepView, setStepView] = useStoredValue(
    'haigou-step-view',
    useCallback((v: string) => v === 'tree' || v === 'list', []),
  );
  const stepView = storedStepView === 'list' ? 'list' : 'tree';
  // 配合で作れる素材も全部さかのぼるか。
  // 切ると「入手できるところ」で止まり、入れるとスカウトなどでしか
  // 手に入らないモンスターまで下がる
  const [storedExpandAll, setExpandAll] = useStoredValue(
    'haigou-expand-all',
    useCallback((v: string) => v === 'on' || v === 'off', []),
  );
  const expandAll = storedExpandAll === 'on';

  // 結果の見せ方（手順／素材／図）。スマホは手順から、パソコンは図から見せる
  const mobile = useMediaQuery(MOBILE_QUERY);
  const [storedView, setView] = useStoredValue(
    'haigou-auto-view',
    useCallback((v: string) => v === 'steps' || v === 'materials' || v === 'chart', []),
  );
  const view: ResultView = (storedView as ResultView) || (mobile ? 'steps' : 'chart');

  // 手順の一覧で名前を押したら、図に切り替えてそのモンスターを見せる。
  // 図からは「手順に戻る」で、押した行へ戻れるようにする（長い一覧の頭からやり直さなくて済むように）
  const [openAt, setOpenAt] = useState<string | null>(null);
  const [backTo, setBackTo] = useState<string | null>(null);
  const returnRow = useRef<string | null>(null);
  const clearOpenAt = useCallback(() => setOpenAt(null), []);
  const changeView = (v: ResultView) => {
    setBackTo(null);
    setView(v);
  };
  const showInChart = (monsterId: string) => {
    setOpenAt(`m-${monsterId}`);
    setBackTo(monsterId);
    setView('chart');
    const name = data.monsters.find((m) => m.id === monsterId)?.name;
    if (name) announce(`図で${name}の場所を表示しました`);
  };
  const backToSteps = () => {
    returnRow.current = backTo;
    setBackTo(null);
    setView('steps');
  };
  useEffect(() => {
    const id = returnRow.current;
    if (view !== 'steps' || !id) return;
    returnRow.current = null;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-locate="${CSS.escape(id)}"]`);
      el?.scrollIntoView({ block: 'center' });
      el?.focus({ preventScroll: true });
    });
  }, [view]);

  // ---- 重い計算は、入力を遅らせて（先に「計算中…」を出してから）行う ----
  const input = useMemo(
    () => ({ data, targetId, forceBreeding, expanded, expandAll }),
    [data, targetId, forceBreeding, expanded, expandAll],
  );
  const deferred = useDeferredValue(input);
  const pending = deferred !== input;
  const targetPending = deferred.targetId !== targetId || deferred.data !== data;
  const dData = deferred.data;
  const engine = useMemo(() => getRuleset(dData.ruleset), [dData.ruleset]);

  /** 目標が直接入手できる場合でも、配合で作る方法があるか */
  const breedingPlan = useMemo(
    () => (deferred.targetId ? cachedPlanByBreeding(engine, dData, deferred.targetId) : null),
    [engine, dData, deferred.targetId],
  );

  const plan = useMemo(() => {
    if (!deferred.targetId) return null;
    const direct = engine.plan(deferred.targetId, dData);
    return deferred.forceBreeding && breedingPlan ? breedingPlan : direct;
  }, [engine, dData, deferred.targetId, deferred.forceBreeding, breedingPlan]);

  // 図の開閉ボタン。押したノードへ図を寄せるために、どれを押したかも覚える
  const [locate, setLocate] = useState<{ nodeId: string; seq: number } | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const toggleExpand = useCallback((monsterId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(monsterId)) next.delete(monsterId);
      else next.add(monsterId);
      return next;
    });
    setLocate((prev) => ({ nodeId: `m-${monsterId}`, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const graph = useMemo(
    () =>
      plan
        ? buildGraph(plan, dData, {
            engine,
            expanded: deferred.expanded,
            expandAll: deferred.expandAll,
            onToggle: toggleExpand,
          })
        : null,
    [plan, dData, engine, deferred.expanded, deferred.expandAll, toggleExpand],
  );

  // 図の座標は向きにだけ依存する。図を開いていないときは作らない
  const flowNodes = useMemo(
    () => (graph && view === 'chart' ? layoutGraph(graph, orientation) : null),
    [graph, orientation, view],
  );

  // ツリーにも、図で開いた素材を反映する
  const resolve = useCallback<PlanResolver>(
    (p, ancestors) => {
      if (p.kind !== 'wild' || ancestors.has(p.monster.id)) return p;
      if (!deferred.expandAll && !deferred.expanded.has(p.monster.id)) return p;
      return cachedPlanByBreeding(engine, dData, p.monster.id) ?? p;
    },
    [deferred.expandAll, deferred.expanded, engine, dData],
  );

  // 同じ配合を複数回行う場合は回数をまとめる
  const stepCounts = useMemo(() => {
    if (!graph) return [];
    const counts = new Map<string, { step: BreedStep; count: number }>();
    for (const s of graph.steps) {
      const key = `${s.childId}|${s.parents.map((p) => p.id).join('|')}|${s.method}`;
      const cur = counts.get(key);
      if (cur) cur.count += 1;
      else counts.set(key, { step: s, count: 1 });
    }
    return Array.from(counts.values());
  }, [graph]);

  // 最初に集める必要のある素材（配合ツリーの葉）を必要数つきで集計。展開状態を反映する
  const materials = useMemo(() => {
    if (!graph) return [];
    const counts = new Map<string, { monster: Monster; count: number }>();
    for (const monster of graph.leaves) {
      const cur = counts.get(monster.id);
      if (cur) cur.count += 1;
      else counts.set(monster.id, { monster, count: 1 });
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [graph]);

  const expandedHere = useMemo(
    () => (graph ? dData.monsters.filter((m) => graph.expandedHereIds.has(m.id)) : []),
    [graph, dData],
  );

  const targetMonster = dData.monsters.find((m) => m.id === deferred.targetId);

  // 作れないときは、なぜ作れないのかを説明する（調べても解決しない理由なのかを伝える）
  const blockReason = useMemo(
    () =>
      deferred.targetId && !plan ? explainUnreachable(engine, dData, deferred.targetId) : null,
    [engine, dData, deferred.targetId, plan],
  );

  // 配合の延べ回数。図や素材の一覧で「配合で作る」に切り替えた分も入れる（手順の数と食い違わないように）
  const breedTotal = useMemo(
    () => (plan?.kind === 'breed' ? countBreedings(plan, resolve) : 0),
    [plan, resolve],
  );

  // ---- 集めた・作ったのチェック ----
  const { list: checks, toggle: toggleCheck, clear: clearChecks } = useChecklist(
    dData.id,
    deferred.targetId,
  );
  const gotCount = materials.filter((m) => checks.got.has(m.monster.id)).length;
  const madeCount = stepCounts.filter((s) => checks.made.has(s.step.childId)).length;
  const treeChecklist = useMemo<TreeChecklist>(
    () => ({ got: checks.got, made: checks.made, onToggle: toggleCheck }),
    [checks, toggleCheck],
  );

  // ---- 目標の選択欄。選んだら1行に畳み、［変更する］で開く ----
  const [pickerOpen, setPickerOpen] = useState(false);
  const showPicker = !targetId || pickerOpen;
  const chosen = data.monsters.find((m) => m.id === targetId);
  const pickerRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  // 開け閉めしたあとにフォーカスを置く場所（畳んだら［変更する］、開いたら名前の入力欄）
  const focusAfterToggle = useRef<'change' | 'picker' | null>(null);
  // 選択欄の中で最後に押したキー。一覧（select）を上下キーで見ている途中は畳まないために使う
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const where = focusAfterToggle.current;
    if (!where) return;
    if (where === 'change' && !showPicker) {
      focusAfterToggle.current = null;
      changeRef.current?.focus();
    } else if (where === 'picker' && showPicker) {
      focusAfterToggle.current = null;
      pickerRef.current
        ?.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="checkbox"]), select')
        ?.focus();
    }
  }, [showPicker]);
  const openPicker = () => {
    focusAfterToggle.current = 'picker';
    setPickerOpen(true);
  };
  const closePicker = () => {
    focusAfterToggle.current = 'change';
    setPickerOpen(false);
  };

  // ---- 目標を選んだら、結果の先頭までスクロールして知らせる ----
  const resultRef = useRef<HTMLElement>(null);
  const chosenByUser = useRef(false);
  const chooseTarget = useCallback(
    (id: string) => {
      chosenByUser.current = true;
      setUrlNotice('');
      setTargetId(id);
      // 選んだら畳む。ただしキーボードで一覧（select）を上下キーで送っている途中は畳まない
      // （Windows などでは上下キーを押すたびに選択が変わるので、1回目で閉じてしまう）。
      // そのときは［閉じる］か Esc で畳む
      const active = document.activeElement;
      const browsing =
        active instanceof HTMLSelectElement &&
        lastKey.current !== null &&
        lastKey.current !== 'Enter' &&
        lastKey.current !== ' ';
      if (id && !browsing) {
        focusAfterToggle.current = 'change';
        setPickerOpen(false);
      }
    },
    [setTargetId],
  );
  useEffect(() => {
    if (pending || !chosenByUser.current || !deferred.targetId) return;
    chosenByUser.current = false;
    const name = dData.monsters.find((m) => m.id === deferred.targetId)?.name ?? '';
    announce(
      plan
        ? plan.kind === 'breed'
          ? `${name}の配合手順を出しました。配合は${breedTotal}回（${stepCounts.length}手順）です。`
          : `${name}は配合しなくても手に入ります。`
        : `${name}への手順は見つかりませんでした。`,
    );
    // 結果が画面の外にあるときだけ動かす（選んだ場所のすぐ下に出ているなら動かさない）
    const el = resultRef.current;
    const top = el?.getBoundingClientRect().top ?? 0;
    if (el && (top < 0 || top > window.innerHeight * 0.55)) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [pending, deferred.targetId, dData, plan, breedTotal, stepCounts.length]);

  // 素材の一覧で開閉したら、次に押すボタンへフォーカスを移す（押した行は一覧から消えるため）
  const toggleFromList = useCallback(
    (monsterId: string) => {
      pendingFocus.current = deferred.expanded.has(monsterId)
        ? `expand-${monsterId}`
        : `collapse-${monsterId}`;
      toggleExpand(monsterId);
    },
    [deferred.expanded, toggleExpand],
  );
  useEffect(() => {
    if (pending || !pendingFocus.current) return;
    const el = document.querySelector<HTMLElement>(`[data-focus-key="${pendingFocus.current}"]`);
    pendingFocus.current = null;
    el?.focus();
  }, [pending, graph]);

  const onUrlTarget = useCallback(
    (id: string, valid: boolean) => {
      if (valid) {
        // URL で開いたときも、選んだあとと同じく選択欄は畳んでおく
        setTargetId(id);
        setPickerOpen(false);
        setUrlNotice('');
      } else {
        setPickerOpen(true);
        setUrlNotice(`「${id}」はこの作品のモンスターにいないため、目標にできませんでした。作品を切り替えるか、上の欄から選んでください。`);
      }
    },
    [setTargetId],
  );

  const isBreed = plan?.kind === 'breed';

  /** 作れないときの理由 */
  const blockMessage = (
    <p
      className="rounded-lg border px-3 py-2 text-sm text-[var(--status-ng)]"
      style={{ borderColor: 'var(--status-ng)', background: 'var(--status-ng-bg)' }}
    >
      {blockReason?.kind === 'discontinued' ? (
        <>
          このモンスターは今から入手することができません。
          {blockReason.roots.some((m) => m.id === deferred.targetId)
            ? '配信・通信が終了しているためです。'
            : `配合の材料になる${blockReason.roots
                .map((m) => m.name)
                .join('・')}が、配信・通信の終了により入手できないためです。`}
        </>
      ) : blockReason?.kind === 'materials' ? (
        <>
          配合の材料になる{blockReason.roots.map((m) => m.name).join('・')}
          にたどり着けないため、手順を出せませんでした。
        </>
      ) : (
        <>このモンスターへの入手ルートが見つかりませんでした（データ未整備の可能性があります）。</>
      )}
    </p>
  );

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={null}>
        <TargetFromUrl data={data} onTarget={onUrlTarget} />
      </Suspense>
      <h1 className="text-xl font-bold">配合チャート</h1>

      {/* 目標と結果のまとめ。目標を選んだあとは、選択欄を畳んで「目標：○○［変更する］」の1行にする */}
      <section
        ref={resultRef}
        className="card flex max-w-3xl scroll-mt-4 flex-col gap-3"
        aria-labelledby={showPicker ? undefined : 'result-heading'}
        aria-label={showPicker ? '目標モンスター' : undefined}
      >
        {showPicker ? (
          <div
            ref={pickerRef}
            className="flex flex-col gap-2"
            onPointerDownCapture={() => {
              lastKey.current = null;
            }}
            onKeyDownCapture={(e) => {
              lastKey.current = e.key;
            }}
            onKeyDown={(e) => {
              // 目標を選んであるなら Esc で畳む（名前を入れている途中の Esc は入力を消すほうに使う）
              const t = e.target;
              const typing = t instanceof HTMLInputElement && t.value !== '';
              if (e.key === 'Escape' && targetId && !typing) {
                e.preventDefault();
                closePicker();
              }
            }}
          >
            <MonsterPicker data={data} value={targetId} onChange={chooseTarget} label="目標モンスター" />
            {targetId && (
              <button type="button" className="btn btn-ghost self-start px-2 text-sm" onClick={closePicker}>
                閉じる
              </button>
            )}
          </div>
        ) : (
          chosen && (
            <div className="flex items-center gap-2.5">
              <FamilyMark familyId={chosen.familyId} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 id="result-heading" className="leading-snug">
                  <span className="mr-1 text-sm font-semibold text-[var(--muted)]">目標：</span>
                  <span className="text-lg font-bold">{chosen.name}</span>
                  <span className="sr-only">の作り方</span>
                </h2>
                <p className="flex flex-wrap items-center gap-x-1.5">
                  <RankText rank={chosen.rank} />
                  <span className="text-xs text-[var(--muted)]">{familyName(data, chosen.familyId)}</span>
                </p>
              </div>
              <button
                ref={changeRef}
                type="button"
                className="btn btn-outline shrink-0 px-3 text-sm"
                onClick={openPicker}
                aria-label={`目標モンスターを変更する（今は${chosen.name}）`}
              >
                変更する
              </button>
            </div>
          )
        )}
        {urlNotice && (
          <p className="rounded-lg border px-3 py-2 text-sm text-[var(--status-warn)]" style={{ borderColor: 'var(--status-warn)', background: 'var(--status-warn-bg)' }}>
            {urlNotice}
          </p>
        )}

        {!targetId ? (
          <p className="text-sm text-[var(--muted)]">
            目標モンスターを選ぶと、配合なしで手に入るモンスター（野生・タマゴ・イベント）から始まる配合手順を逆算します。
          </p>
        ) : targetPending ? (
          <SummarySkeleton />
        ) : !plan ? (
          blockMessage
        ) : plan.kind === 'wild' ? (
          <p className="text-sm text-[var(--status-info)]">
            配合不要で入手できます
            {plan.monster.acquisitionDetail
              ? `（${plan.monster.acquisitionDetail}）`
              : `（${acquisitionLabel(plan.monster.acquisition)}）`}
          </p>
        ) : (
          // 数は「配合の延べ回数（手順の種類）」と「集める素材」の2つだけ。進み具合は手順・素材のタブの中で別々に出す
          <dl className="grid grid-cols-[3fr_2fr] gap-2">
            <div className="rounded-lg bg-[var(--surface-sunken)] px-3 py-1.5">
              <dt className="text-xs text-[var(--muted)]">配合</dt>
              <dd className="flex flex-wrap items-baseline gap-x-1">
                <span className="whitespace-nowrap">
                  <span className="text-xl font-bold tabular-nums">{breedTotal}</span>
                  <span className="text-sm">回</span>
                </span>
                <span className="whitespace-nowrap text-sm text-[var(--muted)]">
                  （<span className="tabular-nums">{stepCounts.length}</span>手順）
                </span>
              </dd>
            </div>
            <div className="rounded-lg bg-[var(--surface-sunken)] px-3 py-1.5">
              <dt className="text-xs text-[var(--muted)]">集める素材</dt>
              <dd className="whitespace-nowrap">
                <span className="text-xl font-bold tabular-nums">{materials.length}</span>
                <span className="text-sm">種</span>
              </dd>
            </div>
          </dl>
        )}

        {/* 直接入手できるモンスターでも配合で作れるなら、そちらのルートも見られるようにする */}
        {!targetPending && plan && targetMonster?.obtainable && breedingPlan && (
          <label
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-[var(--action)]"
              checked={forceBreeding}
              onChange={(e) => setForceBreeding(e.target.checked)}
            />
            配合で作る手順を見る（{breedingPlan.cost}回の配合で作れます）
          </label>
        )}

        {/* 配合でも作れる素材をどこまで下げるか。
            切っていると「入手できるところ」で止まるので、
            実際にはスカウトしなくても配合で用意できる素材が葉に混ざる */}
        {!targetPending && isBreed && (
          <label
            className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--action)]"
              checked={expandAll}
              onChange={(e) => setExpandAll(e.target.checked ? 'on' : 'off')}
            />
            <span>
              スカウトなどでしか手に入らないモンスターまでさかのぼる
              <span className="block text-xs text-[var(--muted)]">
                配合でも作れる素材も配合で作る形にします（手順は長くなります）。
              </span>
            </span>
          </label>
        )}
        {pending && !targetPending && (
          <p role="status" className="text-sm text-[var(--muted)]">
            計算中…
          </p>
        )}
      </section>

      {targetId && targetPending ? (
        <ListSkeleton />
      ) : (
        isBreed &&
        plan &&
        graph && (
          <>
            {/* 並びは見出しの番号（①素材 ②手順）と同じにする。スマホの最初の表示は手順のまま */}
            <Segmented
              label="結果の見せ方"
              value={view}
              onChange={changeView}
              fullWidth
              options={[
                { value: 'materials', label: <>素材 <Count n={materials.length} /></>, ariaLabel: `素材（${materials.length}種）` },
                { value: 'steps', label: <>手順 <Count n={stepCounts.length} /></>, ariaLabel: `手順（${stepCounts.length}種）` },
                { value: 'chart', label: '図' },
              ]}
            />

            {view === 'materials' && (
              <section aria-labelledby="materials-heading" className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 id="materials-heading" className="flex items-center gap-2 text-base font-bold">
                    <span className="step-badge" aria-hidden>
                      1
                    </span>
                    {expandAll ? 'まず捕まえる素材（配合では作れないもの）' : 'まず集める素材'}
                  </h2>
                  <Progress label="集めた" done={gotCount} total={materials.length} />
                </div>
                <MaterialsList
                  data={dData}
                  materials={materials}
                  expandableIds={graph.expandableIds}
                  expandedHere={expandedHere}
                  got={checks.got}
                  onCheck={(id, on) => toggleCheck('got', id, on)}
                  onToggleExpand={toggleFromList}
                />
                <ClearChecks onClear={clearChecks} disabled={gotCount + madeCount === 0} />
              </section>
            )}

            {view === 'steps' && (
              <section aria-labelledby="steps-heading" className="flex max-w-3xl flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 id="steps-heading" className="flex items-center gap-2 text-base font-bold">
                    <span className="step-badge" aria-hidden>
                      2
                    </span>
                    配合手順
                  </h2>
                  <Progress label="作った" done={madeCount} total={stepCounts.length} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented
                    label="配合手順の見せ方"
                    value={stepView}
                    onChange={setStepView}
                    options={[
                      { value: 'tree', label: 'ツリー' },
                      { value: 'list', label: '番号順' },
                    ]}
                  />
                  {stepView === 'tree' && <CopyTreeButton plan={plan} resolve={resolve} />}
                </div>
                {stepView === 'tree' ? (
                  <PlanTree
                    plan={plan}
                    data={dData}
                    resolve={resolve}
                    checklist={treeChecklist}
                    onLocate={showInChart}
                  />
                ) : (
                  <StepList
                    steps={stepCounts}
                    data={dData}
                    engine={engine}
                    made={checks.made}
                    onCheck={(id, on) => toggleCheck('made', id, on)}
                    onLocate={showInChart}
                  />
                )}
                <ClearChecks onClear={clearChecks} disabled={gotCount + madeCount === 0} />
              </section>
            )}

            {view === 'chart' && flowNodes && targetMonster && (
              <section aria-label="配合チャートの図">
                <ChartView
                  nodes={flowNodes}
                  edges={graph.edges}
                  rootNodeId={graph.rootNodeId}
                  focusIds={graph.focusIds}
                  fitKey={`${dData.id}|${deferred.targetId}|${deferred.forceBreeding}|${deferred.expandAll}|${orientation}`}
                  // 計算が終わって図が新しくなってから寄せる
                  locate={pending ? null : locate}
                  openAt={openAt}
                  onOpened={clearOpenAt}
                  onBack={backTo ? backToSteps : null}
                  orientation={orientation}
                  onOrientationChange={setOrientation}
                  fileName={`${targetMonster.name}_配合チャート`}
                  imageInfo={{
                    title: `${targetMonster.name}の配合チャート`,
                    details: [
                      dData.name,
                      `配合 ${breedTotal}回（手順${stepCounts.length}種）`,
                      `集める素材 ${materials.length}種`,
                    ],
                    legend: autoLegend.map((l) => ({
                      status: l.status,
                      badge: l.badge,
                      label: l.label,
                    })),
                  }}
                  updating={pending}
                />
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}

function Count({ n }: { n: number }) {
  return <span className="text-xs font-normal tabular-nums opacity-80">{n}</span>;
}

/** 進み具合（12/84 のような数と細い棒） */
function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="whitespace-nowrap text-[var(--muted)]">
        {label} <span className="font-bold tabular-nums text-[var(--foreground)]">{done}</span>
        <span className="tabular-nums">/{total}</span>
      </span>
      <span
        className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--chart-track)]"
        role="progressbar"
        aria-label={`${label}の進み具合`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <span className="block h-full rounded-full bg-[var(--chart-bar)]" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function ClearChecks({ onClear, disabled }: { onClear: () => void; disabled: boolean }) {
  return (
    <div>
      <button
        type="button"
        className="btn btn-ghost px-2 text-sm"
        disabled={disabled}
        onClick={() => {
          if (!window.confirm('この目標の「集めた」「作った」の印をすべて外します。よろしいですか？')) return;
          onClear();
          announce('印をすべて外しました');
        }}
      >
        印をすべて外す
      </button>
    </div>
  );
}

/** 計算中に先に出す骨組み（まとめの数の形だけ） */
function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      <p role="status" className="text-sm font-semibold text-[var(--muted)]">
        計算中…
      </p>
      <div className="grid grid-cols-2 gap-2">
        {[0, 1].map((i) => (
          <span key={i} className="h-14 animate-pulse rounded-lg bg-[var(--surface-sunken)]" />
        ))}
      </div>
    </div>
  );
}

/** 計算中に先に出す骨組み（切り替えと一覧の形だけ） */
function ListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <span className="h-12 animate-pulse rounded-lg bg-[var(--surface-sunken)]" />
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="h-11 animate-pulse rounded-lg bg-[var(--surface-sunken)]" />
      ))}
    </div>
  );
}
