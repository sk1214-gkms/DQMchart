// 手動エディタの「配合を追加」で、親2体と子をどこに置き、どのノードを使い回すかを決める（画面に依存しない計算だけ）。
//
// 同じモンスターのノードがすでにあれば、新しく作らずにそれを使ってつなぐ
// （1つ目の配合で作った子を、2つ目の配合の親にする、などが1本につながるように）。
// - 親: まだどの子の親にもなっていないノードを使う（1体のモンスターは1回の配合にしか使えないため）
// - 子: まだ親がつながっていないノードを使う（目標を先に置いて、あとから親を足す作り方もできる）
// - 線が輪にならないよう、選んだ親の先祖にあたるノードは子に使わない
// 新しく置くノードは、使い回したノードの近くの、ほかのノードと重ならない場所に置く。
import type { Orientation } from '@/components/Orientation';

export type PlacedNode = { id: string; monsterId: string; x: number; y: number };
export type PlacedEdge = { source: string; target: string };

export type BreedingPlacement = {
  /** 親（1体目・2体目）に使うノード */
  parentIds: [string, string];
  /** 子に使うノード */
  childId: string;
  /** 新しく作るノード（位置つき） */
  created: PlacedNode[];
  /** 使い回したノード */
  reusedIds: string[];
};

/** ノードの大きさのめやす（MonsterNode は幅 w-48 = 192px。高さは中身で変わるので多めに見る） */
export const NODE_W = 192;
export const NODE_H = 90;

/** 向きごとの間隔。across＝親どうしを並べる向き、depth＝親から子へ進む向き */
const STEP: Record<Orientation, { across: number; depth: number }> = {
  vertical: { across: 230, depth: 170 },
  horizontal: { across: 140, depth: 300 },
};

type Point = { across: number; depth: number };

function toPoint(n: { x: number; y: number }, o: Orientation): Point {
  return o === 'vertical' ? { across: n.x, depth: n.y } : { across: n.y, depth: n.x };
}

function toXY(p: Point, o: Orientation): { x: number; y: number } {
  return o === 'vertical' ? { x: p.across, y: p.depth } : { x: p.depth, y: p.across };
}

function overlaps(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return Math.abs(a.x - b.x) < NODE_W + 12 && Math.abs(a.y - b.y) < NODE_H + 8;
}

/**
 * 置きたい位置がほかのノードと重なるなら、親どうしを並べる向きに1つずつずらして空いている場所を探す
 * （右→左→2つ右→2つ左…の順。近いところから探す）
 */
export function findFreeSpot(
  taken: Array<{ x: number; y: number }>,
  want: { x: number; y: number },
  orientation: Orientation,
): { x: number; y: number } {
  const step = STEP[orientation].across;
  const base = toPoint(want, orientation);
  for (let i = 0; i < 200; i++) {
    const k = i === 0 ? 0 : i % 2 === 1 ? (i + 1) / 2 : -i / 2;
    const p = toXY({ across: base.across + k * step, depth: base.depth }, orientation);
    if (!taken.some((t) => overlaps(t, p))) return p;
  }
  return want;
}

export function placeBreeding(
  nodes: PlacedNode[],
  edges: PlacedEdge[],
  pick: { parentA: string; parentB: string; child: string },
  orientation: Orientation,
  newId: () => string,
): BreedingPlacement {
  const hasChild = new Set(edges.map((e) => e.source));
  const hasParent = new Set(edges.map((e) => e.target));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const step = STEP[orientation];

  // ---- どのノードを使い回すか（同じモンスターのうち、いちばん後に置いたもの） ----
  const used = new Set<string>();
  const reuseParent = (monsterId: string): PlacedNode | undefined => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.monsterId === monsterId && !hasChild.has(n.id) && !used.has(n.id)) {
        used.add(n.id);
        return n;
      }
    }
    return undefined;
  };
  const reusedA = reuseParent(pick.parentA);
  const reusedB = reuseParent(pick.parentB);

  // 選んだ親の先祖（親の親…）。子に使うと線が輪になる
  const ancestors = new Set<string>();
  const stack = [reusedA?.id, reusedB?.id].filter((x): x is string => Boolean(x));
  while (stack.length) {
    const id = stack.pop() as string;
    for (const e of edges) {
      if (e.target === id && !ancestors.has(e.source)) {
        ancestors.add(e.source);
        stack.push(e.source);
      }
    }
  }
  let reusedChild: PlacedNode | undefined;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (
      n.monsterId === pick.child &&
      !hasParent.has(n.id) &&
      !used.has(n.id) &&
      !ancestors.has(n.id)
    ) {
      reusedChild = n;
      break;
    }
  }

  // ---- 新しく作るノードの位置 ----
  const taken: Array<{ x: number; y: number }> = nodes.map((n) => ({ x: n.x, y: n.y }));
  const created: PlacedNode[] = [];
  const make = (monsterId: string, want: { x: number; y: number }): PlacedNode => {
    const pos = findFreeSpot(taken, want, orientation);
    const n = { id: newId(), monsterId, ...pos };
    taken.push(pos);
    created.push(n);
    return n;
  };

  let parentA = reusedA;
  let parentB = reusedB;
  let child = reusedChild;

  if (!parentA && !parentB && !child) {
    // 何も使い回さないとき: 今ある図の下（横向きなら右）に新しく並べる
    const depth = nodes.length
      ? Math.max(...nodes.map((n) => toPoint(n, orientation).depth)) + step.depth + 30
      : 40;
    const across = nodes.length ? Math.min(...nodes.map((n) => toPoint(n, orientation).across)) : 40;
    parentA = make(pick.parentA, toXY({ across, depth }, orientation));
    parentB = make(pick.parentB, toXY({ across: across + step.across, depth }, orientation));
  } else if (child && !parentA && !parentB) {
    // 子だけあるとき: その上（横向きなら左）に親2体を並べる
    const c = toPoint(child, orientation);
    const depth = c.depth - step.depth;
    parentA = make(pick.parentA, toXY({ across: c.across - step.across / 2, depth }, orientation));
    parentB = make(pick.parentB, toXY({ across: c.across + step.across / 2, depth }, orientation));
  } else {
    // 親の片方（か両方）があるとき: ないほうの親を、あるほうの隣に置く
    const known = (parentA ?? parentB) as PlacedNode;
    const k = toPoint(known, orientation);
    const beside = toXY({ across: k.across + step.across, depth: k.depth }, orientation);
    if (!parentA) parentA = make(pick.parentA, beside);
    if (!parentB) parentB = make(pick.parentB, beside);
  }

  if (!child) {
    const a = toPoint(parentA, orientation);
    const b = toPoint(parentB, orientation);
    child = make(
      pick.child,
      toXY(
        { across: (a.across + b.across) / 2, depth: Math.max(a.depth, b.depth) + step.depth },
        orientation,
      ),
    );
  }

  const reusedIds = [reusedA, reusedB, reusedChild]
    .filter((n): n is PlacedNode => Boolean(n && byId.has(n.id)))
    .map((n) => n.id);
  return { parentIds: [parentA.id, parentB.id], childId: child.id, created, reusedIds };
}
