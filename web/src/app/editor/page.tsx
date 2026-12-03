'use client';
// 手動チャートエディタ: モンスターを配置して親→子を線でつなぐ。
// 親2体がそろったノードは配合ルールエンジンで検証し、枠の色と文字（✓ 成立／✕ 作れない…）で結果を表示する。
//
// 作業中の内容は作品ごとに下書きとして自動で残す（画面を離れても消えない）。
// 作品を切り替えたら、その作品の下書きに切り替える（別の作品のチャートに上書きしない）。
//
// 「配合を追加」で置くとき、同じモンスターのノードがすでにあれば新しく作らずにそれにつなぐ
// （1つ目の配合で作った子が、2つ目の配合の親になるように）。決め方は components/chart/placeBreeding.ts。
//
// スマホ・タブレット（1024px 未満）では、「配合を追加」「1体だけ追加」を画面の下から出すシートにする。
// 図の下に並べると、置くたびに図まで戻ってまた操作欄へ下りる往復（1配合あたり約1,000px）になるため。
// 図は線でなく文字でも読めるよう、置いた配合を「親 × 親 → 子」の一覧でも出す（図を見なくても中身が分かる）。
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
} from '@xyflow/react';
import type { Connection, Edge, EdgeChange, NodeChange } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChartImageButton } from '@/components/ChartImageButton';
import { edgeDefaults } from '@/components/edgeStyle';
import { nodeTypes, statusBadge } from '@/components/MonsterNode';
import type { MonsterFlowNode, MonsterNodeStatus } from '@/components/MonsterNode';
import { MonsterPicker } from '@/components/MonsterPicker';
import { FamilyMark, familyColor } from '@/components/MonsterBadges';
import { OrientationToggle, useOrientation } from '@/components/Orientation';
import { useTitleData } from '@/components/TitleProvider';
import { ChartLegend } from '@/components/chart/ChartLegend';
import type { LegendItem } from '@/components/chart/ChartLegend';
import { jaAriaLabelConfig } from '@/components/chart/flowA11y';
import { NODE_H, NODE_W, findFreeSpot, placeBreeding } from '@/components/chart/placeBreeding';
import { newId, readDraft, writeDraft } from '@/components/chart/storage';
import { MOBILE_QUERY, useHydrated, useMediaQuery } from '@/components/chart/useMediaQuery';
import styles from '@/components/chart/chart.module.css';
import { announce } from '@/lib/announce';
import { getRuleset } from '@/lib/engine/registry';
import type { Monster, TitleData } from '@/lib/engine/types';
import {
  getChartsServerSnapshot,
  getChartsSnapshot,
  localChartStore,
  parseCharts,
  subscribeCharts,
} from '@/lib/storage';
import type { SavedChart, SavedChartEdge, SavedChartNode } from '@/lib/storage';

const editorLegend: LegendItem[] = [
  { status: 'ok', label: '配合成立（親2体、または祖父母4体の4体配合）' },
  { status: 'ng', label: 'つないだ親からは作れない' },
  { status: 'warn', label: '親が2体そろっていない' },
  { status: 'wild', label: '親をつながず直接入手する（野生・タマゴ・イベント）' },
  { status: 'none', label: '配合が必要（親を2体つなぐと判定します）' },
];

/** 文字の一覧で判定を示すバッジ（globals.css の5種のバッジに合わせる） */
const statusBadgeClass: Record<MonsterNodeStatus, string> = {
  ok: 'badge-ok',
  ng: 'badge-ng',
  warn: 'badge-warn',
  wild: 'badge-info',
  none: 'badge',
  mid: 'badge',
};

/** 動きを減らす設定のときは、スクロールや図の移動をアニメーションさせない */
function reduceMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 画像保存はReactFlowの状態を参照するため、Providerで包む */
export default function EditorPage() {
  const data = useTitleData();
  // 下書きはこの端末に保存してあるので、読み込めるようになってから（ハイドレーション後に）出す
  const hydrated = useHydrated();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">手動チャートエディタ</h1>
      {hydrated ? (
        // 作品を切り替えたら作り直す（その作品の下書きを読み、前の作品のチャートIDを持ち越さない）
        <ReactFlowProvider key={data.id}>
          <EditorPageContent data={data} />
        </ReactFlowProvider>
      ) : (
        <p className="text-sm text-[var(--muted)]">読み込み中…</p>
      )}
    </div>
  );
}

function toFlowNode(m: Monster, data: TitleData, id: string, x: number, y: number): MonsterFlowNode {
  const fam = data.families.find((f) => f.id === m.familyId)?.name ?? m.familyId;
  return {
    id,
    type: 'monster',
    position: { x, y },
    data: {
      monsterId: m.id,
      label: m.name,
      sub: `${m.rank}ランク・${fam}`,
      familyColor: familyColor(m.familyId),
      status: 'none',
    },
  };
}

function toFlowNodes(saved: SavedChartNode[], data: TitleData): MonsterFlowNode[] {
  return saved.flatMap((sn) => {
    const m = data.monsters.find((x) => x.id === sn.monsterId);
    return m ? [toFlowNode(m, data, sn.id, sn.x, sn.y)] : [];
  });
}

function toFlowEdges(saved: SavedChartEdge[]): Edge[] {
  return saved.map((se) => ({ id: se.id, source: se.source, target: se.target, ...edgeDefaults }));
}

function toSavedNodes(nodes: MonsterFlowNode[]): SavedChartNode[] {
  return nodes.map((n) => ({
    id: n.id,
    monsterId: n.data.monsterId ?? '',
    x: n.position.x,
    y: n.position.y,
  }));
}

function toSavedEdges(edges: Edge[]): SavedChartEdge[] {
  return edges.map((e) => ({ id: e.id, source: e.source, target: e.target }));
}

/** 保存済みと同じ中身かを比べるための文字列 */
function snapshotOf(name: string, nodes: SavedChartNode[], edges: SavedChartEdge[]): string {
  return JSON.stringify({ name, nodes, edges });
}

type SheetKind = 'breed' | 'single';

function EditorPageContent({ data }: { data: TitleData }) {
  const engine = useMemo(() => getRuleset(data.ruleset), [data.ruleset]);
  const { fitView, getViewport, setCenter } = useReactFlow();
  const wide = useMediaQuery('(min-width: 1024px)');
  const mobile = useMediaQuery(MOBILE_QUERY);
  // 図に合わせて縮めるときの下限。これより小さいとノードの文字が読めない（自動チャートの図と同じ値）
  const readableZoom = mobile ? 0.75 : 0.8;
  const nameId = useId();
  const sheetId = useId();

  // 前回の下書き（この作品のもの）から始める。ハイドレーション後にだけ描くので、ここで読んでよい
  const [initial] = useState(() => readDraft(data.id));
  const [nodes, setNodes] = useState<MonsterFlowNode[]>(() =>
    initial ? toFlowNodes(initial.nodes, data) : [],
  );
  const [edges, setEdges] = useState<Edge[]>(() => (initial ? toFlowEdges(initial.edges) : []));
  const [chartId, setChartId] = useState<string | null>(initial?.chartId ?? null);
  const [chartName, setChartName] = useState(initial?.chartName ?? '');
  const [restoredDraft] = useState(() => Boolean(initial && initial.nodes.length > 0));
  const [pickId, setPickId] = useState('');
  const [parentAId, setParentAId] = useState('');
  const [parentBId, setParentBId] = useState('');
  const [orientation, setOrientation] = useOrientation();
  // 「保存しました」は、保存したときの中身のままのあいだだけ出す（何か変えたら消える）
  const [savedNote, setSavedNote] = useState<{ message: string; snapshot: string } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  // 「図をとばす」で移る先（図のすぐ下の操作ボタン）
  const afterCanvasRef = useRef<HTMLDivElement>(null);

  // ---- スマホ・タブレットの下から出すシート ----
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const openers = useRef<Record<SheetKind, HTMLButtonElement | null>>({ breed: null, single: null });
  const focusIntoSheet = useRef(false);
  useEffect(() => {
    if (!sheet || !focusIntoSheet.current) return;
    focusIntoSheet.current = false;
    // シートの中の最初の入力欄へ（シートは画面に固定なので、ページは動かさない）
    sheetRef.current
      ?.querySelector<HTMLElement>(`[data-sheet-body="${sheet}"] :is(input:not([type="hidden"]), select, button)`)
      ?.focus({ preventScroll: true });
  }, [sheet]);

  /** 図がいま画面の中（ヘッダーと下のシートの間）に見えていなければ、見える位置までスクロールする */
  const revealCanvas = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const headerH =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 56;
    const bottom = barRef.current?.getBoundingClientRect().top ?? window.innerHeight;
    if (r.top < headerH || r.bottom > bottom) {
      el.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }, []);

  const toggleSheet = (kind: SheetKind) => {
    if (sheet === kind) {
      setSheet(null);
      return;
    }
    focusIntoSheet.current = true;
    setSheet(kind);
    // シートの上に図が見えるよう、図の頭を画面の上にそろえる
    canvasRef.current?.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
  };
  /** シートを閉じて、開いたボタンへフォーカスを戻す（シートの中身は見えなくなるため） */
  const closeSheet = () => {
    if (!sheet) return;
    const opener = openers.current[sheet];
    setSheet(null);
    opener?.focus({ preventScroll: true });
  };
  const onSheetKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // 選択欄の中の Esc（一覧を閉じる・入力を消す）が先。何も処理されなかったときだけシートを閉じる
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (e.target instanceof HTMLInputElement && e.target.value) return;
    e.preventDefault();
    closeSheet();
  };

  // 配合を置いたあと、親（1体目）の入力欄へフォーカスを移す（パソコンの左のパネル）
  const breedRef = useRef<HTMLDivElement>(null);
  const focusBreedInput = useRef(false);
  useEffect(() => {
    if (!focusBreedInput.current || parentAId) return;
    focusBreedInput.current = false;
    breedRef.current?.querySelector<HTMLElement>('input[type="search"], input')?.focus();
  }, [parentAId]);

  // 「配合を追加」で選んだ親2体から生まれる子の候補
  const childCandidates = useMemo(() => {
    const a = data.monsters.find((m) => m.id === parentAId);
    const b = data.monsters.find((m) => m.id === parentBId);
    if (!a || !b) return null;
    return engine.candidates(a, b, data);
  }, [data, engine, parentAId, parentBId]);

  const chartsSnapshot = useSyncExternalStore(
    subscribeCharts,
    getChartsSnapshot,
    getChartsServerSnapshot,
  );
  const saved = useMemo(() => parseCharts(chartsSnapshot, data.id), [chartsSnapshot, data.id]);

  // ---- 下書きの自動保存（ドラッグ中は書かず、離したときに書く） ----
  const savedNodes = useMemo(() => toSavedNodes(nodes), [nodes]);
  const savedEdges = useMemo(() => toSavedEdges(edges), [edges]);
  const dragging = nodes.some((n) => n.dragging);
  useEffect(() => {
    if (dragging) return;
    writeDraft(data.id, { chartId, chartName, nodes: savedNodes, edges: savedEdges });
  }, [data.id, chartId, chartName, savedNodes, savedEdges, dragging]);

  // 保存済みの中身と違うか（「保存していない変更があります」の表示と、切り替え前の確認に使う）
  const current = saved.find((c) => c.id === chartId);
  const currentSnapshot = snapshotOf(chartName.trim() || '無題のチャート', savedNodes, savedEdges);
  const dirty = current
    ? snapshotOf(current.name, current.nodes, current.edges) !== currentSnapshot
    : nodes.length > 0;
  const savedMessage = savedNote?.snapshot === currentSnapshot ? savedNote.message : '';

  const onNodesChange = useCallback(
    (changes: NodeChange<MonsterFlowNode>[]) => setNodes((ns) => applyNodeChanges(changes, ns)),
    [],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => setEdges((es) => applyEdgeChanges(changes, es)),
    [],
  );
  const onConnect = useCallback((conn: Connection) => {
    if (conn.source === conn.target) return;
    setEdges((es) => addEdge({ ...conn, ...edgeDefaults }, es));
  }, []);

  /**
   * 置いたノードが読める大きさで見えるように寄せる（縮めすぎない）。
   * 新しく足したノードは、この時点ではまだ図に入っておらず大きさも測れていない。
   * すぐ寄せると、使い回した既存のノードだけに合わせてしまい、足したノードが画面の外に出る。
   * そこで、全部の大きさが測れてから（下の effect で）寄せる
   */
  const pendingFit = useRef<string[] | null>(null);
  const savePanelRef = useRef<HTMLElement>(null);
  const saveNameRef = useRef<HTMLInputElement>(null);
  const showNodes = (ids: string[]) => {
    revealCanvas();
    pendingFit.current = ids;
  };
  useEffect(() => {
    const ids = pendingFit.current;
    if (!ids) return;
    if (!ids.every((id) => nodes.some((n) => n.id === id && n.measured?.width && n.measured.height))) return;
    pendingFit.current = null;
    void fitView({
      nodes: ids.map((id) => ({ id })),
      padding: 0.25,
      minZoom: readableZoom,
      maxZoom: 1,
      duration: reduceMotion() ? 0 : 300,
    });
  }, [nodes, fitView, readableZoom]);

  /** 1体だけ置く。今見えている範囲の真ん中あたりの、ほかのノードと重ならない場所に置く */
  const addMonster = () => {
    const m = data.monsters.find((x) => x.id === pickId);
    if (!m) return;
    if (sheet) closeSheet();
    revealCanvas();
    const el = canvasRef.current;
    const w = el?.clientWidth ?? 600;
    const h = el?.clientHeight ?? 400;
    const { x: vx, y: vy, zoom } = getViewport();
    const want = { x: (w / 2 - vx) / zoom - NODE_W / 2, y: (h / 2 - vy) / zoom - NODE_H / 2 };
    const pos = findFreeSpot(
      nodes.map((n) => n.position),
      want,
      orientation,
    );
    const id = newId();
    setNodes((ns) => [...ns, toFlowNode(m, data, id, pos.x, pos.y)]);
    // 読めない大きさまで縮めていたとき・空いている場所が見えている範囲の外になったときだけ寄せる
    const inView =
      pos.x * zoom + vx >= 0 &&
      (pos.x + NODE_W) * zoom + vx <= w &&
      pos.y * zoom + vy >= 0 &&
      (pos.y + NODE_H) * zoom + vy <= h;
    if (zoom < readableZoom || !inView) {
      void setCenter(pos.x + NODE_W / 2, pos.y + NODE_H / 2, {
        zoom: Math.max(zoom, readableZoom),
        duration: reduceMotion() ? 0 : 300,
      });
    }
    announce(`${m.name}をキャンバスに置きました`);
  };

  // 各ノードの検証: 親0体=直接入手 / 親2体=エンジン判定で成立・不成立 / それ以外=親が不足
  // 親2体で成立しない場合でも、祖父母4体が揃っていれば4体配合として判定する
  const statusMap = useMemo(() => {
    const monsterOfNode = (nodeId: string | undefined) => {
      const src = nodes.find((n) => n.id === nodeId);
      return data.monsters.find((x) => x.id === src?.data.monsterId);
    };
    const parentNodeIds = (nodeId: string) =>
      edges.filter((e) => e.target === nodeId).map((e) => e.source);

    const map = new Map<string, MonsterNodeStatus>();
    for (const node of nodes) {
      const m = data.monsters.find((x) => x.id === node.data.monsterId);
      if (!m) {
        map.set(node.id, 'none');
        continue;
      }
      const parentIds = parentNodeIds(node.id);
      if (parentIds.length === 0) {
        map.set(node.id, m.obtainable ? 'wild' : 'none');
        continue;
      }
      if (parentIds.length !== 2) {
        map.set(node.id, 'warn');
        continue;
      }
      const parents = parentIds.map(monsterOfNode);
      if (!parents[0] || !parents[1]) {
        map.set(node.id, 'warn');
        continue;
      }
      if (engine.candidates(parents[0], parents[1], data).some((c) => c.child.id === m.id)) {
        map.set(node.id, 'ok');
        continue;
      }
      const grandparents = parentIds
        .flatMap((pid) => parentNodeIds(pid))
        .map(monsterOfNode)
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
      const quadOk =
        grandparents.length === 4 &&
        engine.quadCandidates(grandparents, data).some((c) => c.child.id === m.id);
      map.set(node.id, quadOk ? 'ok' : 'ng');
    }
    return map;
  }, [nodes, edges, data, engine]);

  const displayNodes = useMemo(
    () =>
      nodes.map((n) => {
        const status = statusMap.get(n.id) ?? ('none' as MonsterNodeStatus);
        return {
          ...n,
          // 判定は色だけでなく文字でも読めるようにする
          ariaLabel: `${n.data.label}：${statusBadge[status]}`,
          domAttributes: { 'aria-roledescription': 'モンスター' },
          data: { ...n.data, status, orientation },
        };
      }),
    [nodes, statusMap, orientation],
  );

  // ノードの名前（ドラッグで位置が変わるたびに作り直さないよう、IDと名前だけで覚える）
  const namesKey = nodes.map((n) => `${n.id}\t${n.data.label}`).join('\n');
  const nameOf = useMemo(
    () =>
      new Map(
        namesKey
          .split('\n')
          .filter(Boolean)
          .map((line) => line.split('\t') as [string, string]),
      ),
    [namesKey],
  );

  // 線の読み上げ名。React Flow の既定（Edge from 〈ID〉 to 〈ID〉）では何の線か分からないので、
  // 「親 × 親 → 子（どの親からの線か）」にする
  const displayEdges = useMemo(
    () =>
      edges.map((e) => {
        const parents = edges.filter((x) => x.target === e.target).map((x) => nameOf.get(x.source) ?? '？');
        const child = nameOf.get(e.target) ?? '？';
        return {
          ...e,
          ariaLabel: `${parents.join(' × ')} → ${child}（${nameOf.get(e.source) ?? '？'}から${child}への線）`,
          domAttributes: { 'aria-roledescription': '配合の線' },
        };
      }),
    [edges, nameOf],
  );

  // 図を見なくても中身が分かるよう、置いた配合を文字で並べる
  const breedRows = useMemo(() => {
    const rows = nodes.flatMap((n) => {
      const parents = edges.filter((e) => e.target === n.id).map((e) => nameOf.get(e.source) ?? '？');
      if (parents.length === 0) return [];
      return [{ id: n.id, parents, child: n.data.label, status: statusMap.get(n.id) ?? 'none' }];
    });
    const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
    const loose = nodes.filter((n) => !linked.has(n.id)).map((n) => n.data.label);
    return { rows, loose };
  }, [nodes, edges, nameOf, statusMap]);

  const confirmDiscard = (action: string) =>
    !dirty ||
    window.confirm(
      `保存していない変更があります。${action}と、今の変更は消えます。よろしいですか？（残したいときは先に「保存する」を押してください）`,
    );

  const saveChart = () => {
    // 開いているチャートがこの作品のものでなければ（削除済みなど）、新しいチャートとして保存する
    const own = chartId !== null && localChartStore.list(data.id).some((c) => c.id === chartId);
    const id = own && chartId ? chartId : newId();
    const name = chartName.trim() || '無題のチャート';
    localChartStore.save({
      id,
      titleId: data.id,
      name,
      nodes: savedNodes,
      edges: savedEdges,
      updatedAt: new Date().toISOString(),
    });
    setChartId(id);
    setChartName(name);
    const message = `「${name}」を保存しました`;
    setSavedNote({ message, snapshot: snapshotOf(name, savedNodes, savedEdges) });
    announce(message);
  };

  const loadChart = (c: SavedChart) => {
    if (c.id !== chartId && !confirmDiscard(`「${c.name}」を開く`)) return;
    setChartId(c.id);
    setChartName(c.name);
    setNodes(toFlowNodes(c.nodes, data));
    setEdges(toFlowEdges(c.edges));
    void fitView({ padding: 0.15, minZoom: readableZoom, maxZoom: 1, duration: reduceMotion() ? 0 : 300 });
    announce(`「${c.name}」を開きました`);
  };

  const newChart = () => {
    if (!confirmDiscard('新しく作る')) return;
    setChartId(null);
    setChartName('');
    setNodes([]);
    setEdges([]);
    announce('新しいチャートにしました');
  };

  const removeChart = (chart: SavedChart) => {
    if (!window.confirm(`「${chart.name}」を削除します。よろしいですか？`)) return;
    localChartStore.remove(chart.id);
    if (chart.id === chartId) setChartId(null);
    announce(`「${chart.name}」を削除しました`);
  };

  /**
   * 親2体から選んだ子を、線でつないだ状態でまとめて置く（ドラッグ操作が不要な導線。キーボードだけでも組める）。
   * 同じモンスターのノードがすでにあれば、新しく作らずにそれにつなぐ
   */
  const addBreeding = (childId: string) => {
    const parentA = data.monsters.find((m) => m.id === parentAId);
    const parentB = data.monsters.find((m) => m.id === parentBId);
    const child = data.monsters.find((m) => m.id === childId);
    if (!parentA || !parentB || !child) return;

    const placed = placeBreeding(
      nodes.map((n) => ({
        id: n.id,
        monsterId: n.data.monsterId ?? '',
        x: n.position.x,
        y: n.position.y,
      })),
      edges.map((e) => ({ source: e.source, target: e.target })),
      { parentA: parentA.id, parentB: parentB.id, child: child.id },
      orientation,
      newId,
    );
    const created = placed.created.flatMap((c) => {
      const m = data.monsters.find((x) => x.id === c.monsterId);
      return m ? [toFlowNode(m, data, c.id, c.x, c.y)] : [];
    });
    setNodes((ns) => [...ns, ...created]);
    setEdges((es) => {
      const next = [...es];
      for (const p of placed.parentIds) {
        if (next.some((e) => e.source === p && e.target === placed.childId)) continue;
        next.push({ id: `e-${p}-${placed.childId}`, source: p, target: placed.childId, ...edgeDefaults });
      }
      return next;
    });
    // 次の配合をすぐ選べるよう、親の選択を空に戻す（たたんだ行の「変える」を毎回押さずに済むように）。
    // スマホではシートを閉じて、置いたところを図いっぱいに見せる（フォーカスはシートを開いたボタンへ）。
    // パソコンでは押した候補が消えるので、親（1体目）の入力欄へフォーカスを移す
    setParentAId('');
    setParentBId('');
    if (sheet) closeSheet();
    else focusBreedInput.current = true;
    showNodes([...placed.parentIds, placed.childId]);
    const reused = placed.reusedIds.map((id) => nameOf.get(id)).filter(Boolean);
    announce(
      `${parentA.name}と${parentB.name}から${child.name}を作る配合を置きました` +
        (reused.length ? `（置いてあった${reused.join('と')}につなぎました）` : ''),
    );
  };

  // スマホにはDeleteキーが無いので、選択したノード・線をボタンで消せるようにする
  const selectedCount =
    nodes.filter((n) => n.selected).length + edges.filter((e) => e.selected).length;

  const deleteSelected = () => {
    const removedNodeIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    setNodes((ns) => ns.filter((n) => !n.selected));
    setEdges((es) =>
      es.filter(
        (e) => !e.selected && !removedNodeIds.has(e.source) && !removedNodeIds.has(e.target),
      ),
    );
    announce(`選んでいた${selectedCount}件を削除しました`);
  };

  const canvasColumn = (
    <div key="canvas" className="flex flex-col gap-2 lg:flex-1">
      {/* 図の中のノードと線は1つずつ Tab で止まるので、キーボードでは図をとばせるようにする（Tab のときだけ見える） */}
      <button
        type="button"
        className="btn btn-outline sr-only self-start text-sm focus:not-sr-only focus:px-4"
        onClick={() => afterCanvasRef.current?.focus()}
      >
        図をとばす
      </button>
      <div
        ref={canvasRef}
        className={`${styles.canvas} relative h-[55vh] min-h-[320px] overflow-hidden rounded-xl border bg-white shadow-[var(--shadow-card)] lg:h-[600px]`}
        style={{ borderColor: 'var(--border)' }}
        role="region"
        aria-label="チャートのキャンバス"
      >
        <ReactFlow
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          deleteKeyCode={['Backspace', 'Delete']}
          fitView={nodes.length > 0}
          // 最初に全体へ合わせるときも、読めない大きさまでは縮めない（はみ出した分は動かして見る）
          fitViewOptions={{ padding: 0.15, minZoom: readableZoom, maxZoom: 1 }}
          minZoom={0.1}
          // ホイールはページのスクロールに使う（拡大・縮小は Ctrl＋ホイールかボタン）
          zoomOnScroll={false}
          preventScrolling={false}
          ariaLabelConfig={jaAriaLabelConfig}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls showInteractive={false} orientation="horizontal" />
        </ReactFlow>

        {/* キャンバスが空のときだけ使い方を重ねて表示する（下の拡大・縮小ボタンは隠さない） */}
        {nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3">
            <div
              className="max-w-md rounded-xl border bg-white/95 p-3 shadow-[var(--shadow-raised)] sm:p-4"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2 className="text-base font-bold">使い方</h2>
              <ol className="mt-2 flex flex-col gap-1.5 text-sm">
                {[
                  `${wide ? '左' : '画面下'}の「配合を追加」で親2体を選ぶと、生まれる子の候補が出ます。候補を押すと、親2体と子が線でつながった状態で置かれます。置いてある同じモンスターがあれば、それにつながります。`,
                  '自分で組むときは「1体だけ追加」で置き、親の下の丸から子の上の丸へドラッグして線をつなぎます。',
                  '子に「✓ 成立」が出れば配合成立、「✕ 作れない」ならその親からは作れません。',
                ].map((text, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="step-badge" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="leading-relaxed text-[var(--muted)]">{text}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>

      <div ref={afterCanvasRef} tabIndex={-1} className="flex flex-wrap items-center gap-2 rounded-lg">
        <OrientationToggle value={orientation} onChange={setOrientation} />
        <ChartImageButton
          fileName={chartName.trim() || '配合チャート'}
          info={{
            title: chartName.trim() || '配合チャート',
            details: [data.name, '手動チャートエディタで作成'],
            legend: editorLegend.map((l) => ({ status: l.status, label: l.label })),
          }}
        />
        <button
          type="button"
          onClick={deleteSelected}
          disabled={selectedCount === 0}
          className="btn btn-danger text-sm"
        >
          選んだものを削除する{selectedCount > 0 && `（${selectedCount}）`}
        </button>
      </div>

      {/* 図を見なくても（読み上げでも）中身が分かるように、置いた配合を文字で並べる */}
      {nodes.length > 0 && (
        <section
          aria-labelledby={`${nameId}-rows`}
          className="rounded-lg border bg-white px-3 py-2.5"
          style={{ borderColor: 'var(--border)' }}
        >
          <h2 id={`${nameId}-rows`} className="text-sm font-bold">
            置いた配合（{breedRows.rows.length}件）
          </h2>
          {breedRows.rows.length === 0 ? (
            <p className="mt-1 text-sm text-[var(--muted)]">まだ線でつないだ配合はありません。</p>
          ) : (
            <ol className="mt-1 flex flex-col gap-1 text-sm">
              {breedRows.rows.map((r, i) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-1.5">
                  <span className="tabular-nums text-[var(--muted)]">{i + 1}.</span>
                  <span>
                    {r.parents.join(' × ')} → <span className="font-semibold">{r.child}</span>
                  </span>
                  <span className={statusBadgeClass[r.status]}>{statusBadge[r.status]}</span>
                </li>
              ))}
            </ol>
          )}
          {breedRows.loose.length > 0 && (
            <p className="mt-1 text-sm text-[var(--muted)]">
              線でつないでいないモンスター：{breedRows.loose.join('、')}
            </p>
          )}
        </section>
      )}

      <p className="text-sm text-[var(--muted)]">
        ノードや線を押して選び、「選んだものを削除する」で消せます（パソコンでは Delete キーでも消せます）。
        モンスターの下の丸から、子にしたいモンスターの上の丸へドラッグすると配合の線がつながります（親2体→子）。
        拡大・縮小は左下のボタンで行います（パソコンでは Ctrl＋ホイール、スマホでは2本指で広げる・つまむ操作でもできます）。
      </p>
      {/* キャンバス側には見出しが無いので、凡例の見出しを h2 にする（スマホではキャンバスが先に来る） */}
      <ChartLegend items={editorLegend} title="判定の見方" headingLevel={2} />
    </div>
  );

  // 「配合を追加」の中身（パソコンは左のパネル、スマホ・タブレットは下のシートに入れる）
  const breedForm = (
    <div ref={breedRef}>
      <p className="mb-2 text-xs leading-relaxed text-[var(--muted)]">
        親2体を選ぶと、生まれる子の候補が出ます。候補を押すと線でつないで置きます。同じモンスターが置いてあれば、それにつなぎます（作った子を次の配合の親にできます）。
      </p>
      {/* 選んだ親は1行にたたむ（シートの中で、生まれる子の候補がすぐ見えるように） */}
      <div className="flex flex-col gap-2">
        <MonsterPicker data={data} value={parentAId} onChange={setParentAId} label="親（1体目）" collapseOnSelect />
        <MonsterPicker data={data} value={parentBId} onChange={setParentBId} label="親（2体目）" collapseOnSelect />
      </div>

      {childCandidates !== null && (
        <div className="mt-3">
          <h3 className="text-sm font-semibold">
            生まれる子{childCandidates.length > 0 && `（${childCandidates.length}件）`}
          </h3>
          {childCandidates.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--muted)]">
              この組み合わせから生まれる子はデータにありません。親を選び直してください。
            </p>
          ) : (
            <ul
              className={`mt-1 flex flex-col gap-1 ${wide ? 'max-h-72 overflow-y-auto' : ''}`}
              aria-label="生まれる子の候補"
            >
              {childCandidates.map((c, i) => (
                <li key={`${c.child.id}-${c.method}-${i}`}>
                  <button
                    type="button"
                    onClick={() => addBreeding(c.child.id)}
                    aria-label={`${c.child.name}（${c.child.rank}ランク${c.method === 'special' ? '・特殊配合' : ''}）を親2体とつないで置く`}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-l-4 bg-white px-2 text-left transition-[box-shadow,background-color] hover:bg-[var(--surface-hover)] hover:shadow-[var(--shadow-raised)]"
                    style={{ borderColor: 'var(--border)', borderLeftColor: familyColor(c.child.familyId) }}
                  >
                    <FamilyMark familyId={c.child.familyId} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.child.name}</span>
                      <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                        {c.child.rank}ランク
                        {c.method === 'special' && <span className="badge-info">特殊配合</span>}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold text-[var(--action)]">置く</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );

  const singleForm = (
    <>
      <MonsterPicker data={data} value={pickId} onChange={setPickId} label="置くモンスター" collapseOnSelect />
      <button type="button" onClick={addMonster} disabled={!pickId} className="btn btn-primary mt-2 w-full">
        キャンバスに置く
      </button>
    </>
  );

  const savePanel = (
    <section key="save" ref={savePanelRef} className="card p-3">
      <h2 className="mb-2 text-base font-bold">チャートの保存</h2>
      <label htmlFor={nameId} className="mb-1 block text-sm font-semibold">
        チャート名
      </label>
      <input
        id={nameId}
        ref={saveNameRef}
        className="field"
        placeholder="例: ダークドレアムへの道"
        value={chartName}
        onChange={(e) => setChartName(e.target.value)}
      />
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={saveChart} className="btn btn-primary flex-1">
          保存する
        </button>
        <button type="button" onClick={newChart} className="btn btn-outline flex-1">
          新しく作る
        </button>
      </div>
      <p className="mt-2 min-h-5 text-sm">
        {savedMessage ? (
          <span className="font-semibold text-[var(--status-ok)]">✓ {savedMessage}</span>
        ) : dirty ? (
          <span className="text-[var(--muted)]">保存していない変更があります（下書きはこのブラウザに自動で残ります）</span>
        ) : chartId ? (
          <span className="text-[var(--muted)]">保存済みです</span>
        ) : null}
      </p>
      {restoredDraft && (
        <p className="mt-1 text-xs text-[var(--muted)]">前回の作業の続きを表示しています。</p>
      )}
      <p className="mt-1 text-xs text-[var(--muted)]">
        保存先はこのブラウザの中です（アカウントでの同期は今後対応する予定です）。
      </p>
    </section>
  );

  const savedList = (
    <section key="saved" className="card p-3">
      <h2 className="mb-2 text-base font-bold">保存済みチャート</h2>
      {saved.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">まだありません</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {saved.map((c) => (
            <li key={c.id} className="flex items-center gap-1 text-sm">
              <button
                type="button"
                onClick={() => loadChart(c)}
                aria-label={`「${c.name}」を開く`}
                aria-current={c.id === chartId ? 'true' : undefined}
                className={`min-h-11 flex-1 truncate rounded-lg px-2 text-left transition-colors hover:bg-[var(--surface-hover)] ${
                  c.id === chartId ? 'bg-[var(--surface-selected)] font-semibold' : ''
                }`}
                title={c.name}
              >
                {c.name}
              </button>
              <button
                type="button"
                onClick={() => removeChart(c)}
                aria-label={`「${c.name}」を削除する`}
                className="btn btn-danger px-3 text-sm"
              >
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  if (wide) {
    // パソコン: 左に操作パネル、右にキャンバス（Tab で移る順も見た目と同じ）
    return (
      <div className="flex flex-row items-start gap-4">
        <aside className="flex w-80 shrink-0 flex-col gap-4">
          <section className="card p-3">
            <h2 className="mb-1 text-base font-bold">配合を追加</h2>
            {breedForm}
          </section>
          <section className="card p-3">
            <h2 className="mb-2 text-base font-bold">モンスターを1体だけ追加</h2>
            {singleForm}
          </section>
          {savePanel}
          {savedList}
        </aside>
        {canvasColumn}
      </div>
    );
  }

  /** 保存の欄へ移る（シートは閉じ、チャート名の入力欄へフォーカス） */
  const goToSave = () => {
    if (sheet) closeSheet();
    requestAnimationFrame(() => {
      savePanelRef.current?.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
      saveNameRef.current?.focus({ preventScroll: true });
    });
  };

  const sheetTitle: Record<SheetKind, string> = {
    breed: '配合を追加',
    single: 'モンスターを1体だけ追加',
  };
  const sheetButton = (kind: SheetKind, label: ReactNode) => (
    <button
      ref={(el) => {
        openers.current[kind] = el;
      }}
      type="button"
      aria-expanded={sheet === kind}
      aria-controls={sheetId}
      onClick={() => toggleSheet(kind)}
      className={`btn flex-1 px-2 text-sm ${
        kind === 'breed' && sheet !== 'breed' ? 'btn-primary' : 'btn-outline'
      } ${sheet === kind ? 'border-[var(--action)] bg-[var(--surface-selected)] font-bold' : ''}`}
    >
      {label}
    </button>
  );

  // スマホ・タブレット: キャンバス → 下のシート（固定）→ 保存。シートは下のタブバーの上に出す
  return (
    <div className="flex flex-col gap-4">
      {/* キーボードで移ったものが下に固定したボタンの裏に隠れないよう、その分だけ余白を取ってスクロールさせる。
          タップのときは付けない（フォーカスでシートやページが動くと、押した場所と違う要素が押されてしまう） */}
      <div className="contents [&_:focus-visible]:scroll-mb-24">{canvasColumn}</div>

      <div
        className="fixed inset-x-0 z-30"
        style={{ bottom: 'var(--bottom-nav-h)' }}
        // Tab などでシートと下のバーの外へフォーカスが出たら、シートを閉じる。
        // 開いたままだと、移った先（チャート名・保存など）がシートの裏に隠れる（WCAG 2.4.11）。
        // フォーカスは移った先のままにする（開いたボタンへ戻すと Tab で進めなくなる）
        onBlur={(e) => {
          const to = e.relatedTarget as Node | null;
          if (sheet && to && !e.currentTarget.contains(to)) setSheet(null);
        }}
      >
        <div
          id={sheetId}
          ref={sheetRef}
          hidden={!sheet}
          role="region"
          aria-label={sheet ? sheetTitle[sheet] : undefined}
          onKeyDown={onSheetKeyDown}
          className="mx-auto max-w-3xl overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 bg-white px-3 pb-3 shadow-[var(--shadow-overlay)]"
          // シートの上に図が 240px ほど見えるように高さを抑える（中は縦にスクロールする）。
          // 横向きなど背の低い画面ではそれだと高さが 0 になるので、使える高さのうち 220px までは必ず取る
          style={{
            borderColor: 'var(--border)',
            maxHeight:
              'max(calc(100dvh - var(--header-h) - var(--bottom-nav-h) - 64px - 240px), min(calc(100dvh - var(--header-h) - var(--bottom-nav-h) - 64px), 220px))',
          }}
        >
          <div className="sticky top-0 z-10 -mx-3 mb-1 flex items-center justify-between gap-2 border-b bg-white px-3 py-1" style={{ borderColor: 'var(--border)' }}>
            <h2 className="text-base font-bold">{sheet ? sheetTitle[sheet] : ''}</h2>
            <button type="button" className="btn btn-ghost px-3 text-sm" onClick={closeSheet}>
              閉じる
            </button>
          </div>
          <div data-sheet-body="breed" hidden={sheet !== 'breed'}>
            {breedForm}
          </div>
          <div data-sheet-body="single" hidden={sheet !== 'single'}>
            {singleForm}
          </div>
        </div>
        <div
          ref={barRef}
          className="border-t bg-white px-3 pb-2 pt-2 shadow-[var(--shadow-raised)] sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="mx-auto flex max-w-3xl gap-2">
            {sheetButton('breed', '配合を追加')}
            {sheetButton('single', '1体だけ追加')}
            {/* 保存の欄は図の下（スマホでは約 900px 下）にあるので、下のバーから1回で行けるようにする */}
            <button type="button" className="btn btn-outline flex-1 px-2 text-sm" onClick={goToSave}>
              保存
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 [&_:focus-visible]:scroll-mb-24">
        {savePanel}
        {savedList}
      </div>
      {/* 下に固定したボタンの裏に最後の項目が隠れないよう、その高さだけ空ける */}
      <div aria-hidden className="h-16" />
    </div>
  );
}
