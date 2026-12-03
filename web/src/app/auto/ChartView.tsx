'use client';
// 自動チャートの図（見るだけ）。
//
// - 最初は「目標とその親・祖父母」あたりを読める大きさで見せる（全体を入れると文字が読めない）
// - マウスのホイールはページのスクロールに渡す（拡大・縮小は Ctrl＋ホイールかボタン）
// - スマホは1本指でなぞるとページがスクロールする。図を動かす・拡大するのは2本指かボタン
import { useCallback, useEffect, useRef } from 'react';
import {
  Background,
  Controls,
  ReactFlow,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import type { Edge, ReactFlowState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChartImageButton } from '@/components/ChartImageButton';
import type { ChartImageInfo } from '@/components/ChartImageButton';
import { nodeTypes } from '@/components/MonsterNode';
import type { MonsterFlowNode } from '@/components/MonsterNode';
import { OrientationToggle } from '@/components/Orientation';
import type { Orientation } from '@/components/Orientation';
import { Icon } from '@/components/Icon';
import { ChartLegend } from '@/components/chart/ChartLegend';
import type { LegendItem } from '@/components/chart/ChartLegend';
import { jaAriaLabelConfig } from '@/components/chart/flowA11y';
import { COARSE_POINTER_QUERY, MOBILE_QUERY, useMediaQuery } from '@/components/chart/useMediaQuery';
import styles from '@/components/chart/chart.module.css';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 2;

export const autoLegend: LegendItem[] = [
  { status: 'ok', badge: '配合で作る', label: '配合で作るモンスター（緑の枠）' },
  { status: 'wild', badge: '直接入手', label: '集める素材。野生・タマゴなどで手に入れる（青の枠）' },
  { status: 'mid', label: '4体配合の途中で作る子。種族は自由（点線の枠）' },
];

function clamp(v: number, lo: number, hi: number) {
  return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
}

export function ChartView({
  nodes,
  edges,
  rootNodeId,
  focusIds,
  fitKey,
  locate,
  openAt,
  onOpened,
  onBack,
  orientation,
  onOrientationChange,
  fileName,
  imageInfo,
  updating,
}: {
  nodes: MonsterFlowNode[];
  edges: Edge[];
  rootNodeId: string;
  /** 「目標に戻る」で見せるノード（目標・親・祖父母） */
  focusIds: string[];
  /** これが変わったら（目標や向きが変わったら）「目標に戻る」の位置にする */
  fitKey: string;
  /** 開閉したノード。そのノードの位置へ寄せる */
  locate: { nodeId: string; seq: number } | null;
  /** 手順の一覧で名前を押して来たとき、最初に見せるノード */
  openAt: string | null;
  /** openAt を見せ終えた（次に図を開いたときは、いつもどおり目標から見せる） */
  onOpened: () => void;
  /** 手順の一覧から来たとき、その行へ戻る */
  onBack: (() => void) | null;
  orientation: Orientation;
  onOrientationChange: (v: Orientation) => void;
  fileName: string;
  imageInfo: ChartImageInfo;
  /** 開閉の計算中 */
  updating: boolean;
}) {
  const mobile = useMediaQuery(MOBILE_QUERY);
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  // スマホでは 0.75 倍でも文字が 10px 前後になる。これより小さくすると読めない
  const readableZoom = mobile ? 0.75 : 0.8;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // 「図をとばす」で移る先（図のすぐ後の説明）
  const afterRef = useRef<HTMLParagraphElement>(null);
  const { fitView, setCenter, getNodesBounds, getInternalNode, getViewport, setViewport, getZoom } =
    useReactFlow<MonsterFlowNode>();
  // 目標のノードの大きさが測れたか。見るだけの図では onNodesChange を渡さないので、
  // useNodesInitialized は true にならない（測った大きさは React Flow の中にだけ入る）。中を直接見る
  const rootReady = useStore(
    useCallback(
      (s: ReactFlowState) => {
        const n = s.nodeLookup.get(rootNodeId);
        return Boolean(n?.measured.width && n.measured.height);
      },
      [rootNodeId],
    ),
  );

  /** 目標とその親・祖父母が入るように寄せる。読めない大きさまでは縮めない */
  const fitFocus = useCallback(
    (duration: number): boolean => {
      const el = wrapperRef.current?.querySelector('.react-flow');
      const root = getInternalNode(rootNodeId);
      if (!el || !root?.measured.width || !root.measured.height) return false;
      const rect = el.getBoundingClientRect();
      const pad = 24;
      const b = getNodesBounds(focusIds);
      const fit = Math.min((rect.width - pad * 2) / b.width, (rect.height - pad * 2) / b.height);
      const zoom = clamp(fit, readableZoom, 1);
      // 中心は目標・親・祖父母のまとまりの真ん中。ただし目標が画面から外れないようにする
      const halfW = (rect.width / 2 - pad) / zoom;
      const halfH = (rect.height / 2 - pad) / zoom;
      const rw = root.measured.width;
      const rh = root.measured.height;
      const rx = root.internals.positionAbsolute.x + rw / 2;
      const ry = root.internals.positionAbsolute.y + rh / 2;
      const cx = clamp(b.x + b.width / 2, rx - halfW + rw / 2, rx + halfW - rw / 2);
      const cy = clamp(b.y + b.height / 2, ry - halfH + rh / 2, ry + halfH - rh / 2);
      void setCenter(cx, cy, { zoom, duration });
      return true;
    },
    [focusIds, getInternalNode, getNodesBounds, readableZoom, rootNodeId, setCenter],
  );

  // 目標・向きが変わったら、ノードの大きさが分かってから「目標に戻る」の位置にする。
  // 手順の一覧で名前を押して来たときは、そのモンスターを真ん中に出し、少しの間だけ枠で示す
  const fittedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!rootReady || fittedKey.current === fitKey) return;
    if (openAt && nodes.some((n) => n.id === openAt)) {
      fittedKey.current = fitKey;
      onOpened();
      rootRef.current?.scrollIntoView({ block: 'start' });
      wrapperRef.current?.focus({ preventScroll: true });
      void fitView({ nodes: [{ id: openAt }], minZoom: readableZoom, maxZoom: readableZoom, duration: 0 }).then(() => {
        const el = wrapperRef.current?.querySelector<HTMLElement>(
          `.react-flow__node[data-id="${CSS.escape(openAt)}"]`,
        );
        if (!el) return;
        el.dataset.located = 'true';
        window.setTimeout(() => delete el.dataset.located, 2400);
      });
      return;
    }
    if (fitFocus(0)) fittedKey.current = fitKey;
  }, [rootReady, fitKey, fitFocus, openAt, onOpened, nodes, fitView, readableZoom]);

  // 素材の手順を開いた・閉じたら、そのノードの位置へ寄せる（拡大率はそのまま）。
  // 図を開く前に押したものには反応しないよう、最初に受け取った分は済んだことにしておく。
  // fitView は大きさを測り終えるまで待ってから動く
  const locatedSeq = useRef<number | null>(locate?.seq ?? null);
  useEffect(() => {
    if (!locate || locatedSeq.current === locate.seq) return;
    if (!nodes.some((n) => n.id === locate.nodeId)) return;
    locatedSeq.current = locate.seq;
    const zoom = getZoom();
    const parents = edges.filter((e) => e.target === locate.nodeId).map((e) => ({ id: e.source }));
    void fitView({
      nodes: [{ id: locate.nodeId }, ...parents],
      minZoom: zoom,
      maxZoom: zoom,
      duration: 300,
    });
  }, [locate, nodes, edges, fitView, getZoom]);

  // キーボードでノードの中のボタンに移ってきたとき、図の外にあると見えないので、そのノードへ寄せる
  // （ノードごとに useReactFlow を持たせると、ノードの数だけ重くなるのでここでまとめて受ける）
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      const id = target?.closest<HTMLElement>('.react-flow__node')?.dataset.id;
      if (!id || !target?.matches(':focus-visible')) return;
      const zoom = getZoom();
      void fitView({ nodes: [{ id }], minZoom: zoom, maxZoom: Math.max(zoom, 0.8), duration: 200 });
    };
    wrapper.addEventListener('focusin', onFocusIn);
    return () => wrapper.removeEventListener('focusin', onFocusIn);
  }, [fitView, getZoom]);

  // スマホ: 2本指で図を動かす・拡大縮小する（1本指はページのスクロールに使うので React Flow には渡さない）
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !coarse) return;
    type Start = { dist: number; mx: number; my: number; left: number; top: number; vp: ReturnType<typeof getViewport> };
    let start: Start | null = null;
    const dist = (t: TouchList) =>
      Math.max(1, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY));
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) {
        start = null;
        return;
      }
      const flow = wrapper.querySelector('.react-flow');
      if (!flow) return;
      const r = flow.getBoundingClientRect();
      start = {
        dist: dist(e.touches),
        mx: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        my: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        left: r.left,
        top: r.top,
        vp: getViewport(),
      };
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const zoom = clamp((start.vp.zoom * dist(e.touches)) / start.dist, MIN_ZOOM, MAX_ZOOM);
      // 指を置いたときの中点の下にあった図の位置が、いまの中点の下に来るようにする
      const fx = (start.mx - start.left - start.vp.x) / start.vp.zoom;
      const fy = (start.my - start.top - start.vp.y) / start.vp.zoom;
      void setViewport({ x: mx - start.left - fx * zoom, y: my - start.top - fy * zoom, zoom });
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null;
    };
    wrapper.addEventListener('touchstart', onStart, { passive: true });
    wrapper.addEventListener('touchmove', onMove, { passive: false });
    wrapper.addEventListener('touchend', onEnd, { passive: true });
    wrapper.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      wrapper.removeEventListener('touchstart', onStart);
      wrapper.removeEventListener('touchmove', onMove);
      wrapper.removeEventListener('touchend', onEnd);
      wrapper.removeEventListener('touchcancel', onEnd);
    };
  }, [coarse, getViewport, setViewport]);

  return (
    <div ref={rootRef} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {onBack && (
          <button type="button" className="btn btn-outline mr-auto gap-1 text-sm" onClick={onBack}>
            <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
            手順に戻る
          </button>
        )}
        <span className="text-sm text-[var(--muted)]">図の向き</span>
        <OrientationToggle value={orientation} onChange={onOrientationChange} />
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <button type="button" className="btn btn-outline text-sm" onClick={() => fitFocus(300)}>
          目標に戻る
        </button>
        <button
          type="button"
          className="btn btn-outline text-sm"
          onClick={() => void fitView({ padding: 0.05, duration: 300, minZoom: MIN_ZOOM })}
        >
          全体を見る
        </button>
        <ChartImageButton fileName={fileName} info={imageInfo} />
      </div>
      {/* 図の中には「配合で作る手順を開く」ボタンが並ぶので、キーボードでは図をとばせるようにする（Tab のときだけ見える） */}
      <button
        type="button"
        className="btn btn-outline sr-only self-start text-sm focus:not-sr-only focus:px-4"
        onClick={() => afterRef.current?.focus()}
      >
        図をとばす
      </button>
      <div
        ref={wrapperRef}
        className={`${styles.canvas} ${styles.viewOnly} relative h-[62vh] min-h-[320px] overflow-hidden rounded-xl border bg-white shadow-[var(--shadow-card)] sm:h-[560px]`}
        style={{ borderColor: 'var(--border)' }}
        role="region"
        aria-label={`${imageInfo.title}（図）`}
        // 手順の一覧から来たとき、ここへフォーカスを移す（押したボタンは一覧ごと消えるため）
        tabIndex={-1}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          nodesConnectable={false}
          nodesDraggable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          // 見るだけなので「矢印キーで動かせる」などの案内は出さない
          disableKeyboardA11y
          // ホイールはページのスクロールに使う。拡大・縮小は Ctrl＋ホイール（トラックパッドのピンチ）かボタン
          zoomOnScroll={false}
          panOnScroll={false}
          preventScrolling={false}
          zoomOnDoubleClick={false}
          // 指で操作する端末では1本指のなぞりをページのスクロールに渡す（2本指の操作は上で自前で扱う）
          panOnDrag={!coarse}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          ariaLabelConfig={jaAriaLabelConfig}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls showInteractive={false} showFitView={false} position="bottom-right" />
        </ReactFlow>
        {updating && (
          <p className="pointer-events-none absolute inset-x-0 top-2 mx-auto w-fit rounded-full border bg-white px-3 py-1 text-sm shadow-[var(--shadow-raised)]" style={{ borderColor: 'var(--border)' }}>
            計算中…
          </p>
        )}
      </div>
      <p ref={afterRef} tabIndex={-1} className="text-sm text-[var(--muted)]">
        {coarse
          ? '図の上を1本指でなぞるとページがスクロールします。図を動かす・拡大するときは2本指で操作するか、右下のボタンを使ってください。'
          : 'ドラッグで図を動かせます。拡大・縮小は Ctrl＋ホイールか右下のボタンで行います。'}
        「配合で作る手順を開く」を押すと、その素材を配合で作る場合の手順を図に足します。
      </p>
      <ChartLegend items={autoLegend} />
    </div>
  );
}
