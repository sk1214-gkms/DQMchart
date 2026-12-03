// 自動チャートの「配合ツリー → フロー図」の変換。
//
// 重い計算（どのモンスターをどう作るか・どこに並べるか）と、図の向きに応じた座標への変換を分ける。
// 向きを切り替えただけで全部を計算し直すと、スマホでは数秒固まるため。
import type { Edge } from '@xyflow/react';
import type { MonsterFlowNode, MonsterNodeData } from '@/components/MonsterNode';
import type { Orientation } from '@/components/Orientation';
import { edgeDefaults } from '@/components/edgeStyle';
import { acquisitionLabel, familyColor, familyName } from '@/components/MonsterBadges';
import type {
  BreedingMethod,
  BreedingPlan,
  BreedingRuleset,
  Monster,
  TitleData,
} from '@/lib/engine/types';

/** 配合手順の1ステップ。表示時に相方の代替候補を出せるよう構造で持つ */
export type BreedStep = {
  childId: string;
  childName: string;
  parents: Array<{ id: string; name: string }>;
  method: BreedingMethod;
};

// 縦向きは葉が横に並び深さが縦方向、横向きはその逆になる。
// ノードの中に「配合で作る手順を開く」ボタンがあるぶん背が高いので、横向きの間隔を広めに取る
const GAPS: Record<Orientation, { across: number; depth: number }> = {
  vertical: { across: 216, depth: 170 },
  horizontal: { across: 132, depth: 260 },
};

/** 並び位置と深さを、向きに応じた実際の座標に変換する */
function toPosition(across: number, depth: number, orientation: Orientation) {
  const gap = GAPS[orientation];
  return orientation === 'vertical'
    ? { x: across * gap.across, y: -depth * gap.depth }
    : { x: -depth * gap.depth, y: across * gap.across };
}

/** 図のノードに入れる説明。長すぎるとノードが横に伸びて隣と重なるので短く切る */
function shortHow(text: string): string {
  const head = text.split(/[／/。]/)[0].trim() || text.trim();
  return head.length > 24 ? `${head.slice(0, 24)}…` : head;
}

export function methodLabel(method: BreedingMethod): string {
  if (method === 'special') return '特殊配合';
  if (method === 'quad') return '4体配合';
  return '通常配合';
}

/**
 * 「直接入手できるモンスターを配合で作る場合」の計画。
 * エンジンは呼ぶたびに全レシピを調べ直すので、同じ作品・同じモンスターの結果は使い回す
 * （結果は作品のデータだけで決まるので、使い回しても中身は変わらない）。
 */
const breedingPlanCache = new WeakMap<TitleData, Map<string, BreedingPlan | null>>();

export function cachedPlanByBreeding(
  engine: BreedingRuleset,
  data: TitleData,
  monsterId: string,
): BreedingPlan | null {
  let cache = breedingPlanCache.get(data);
  if (!cache) {
    cache = new Map();
    breedingPlanCache.set(data, cache);
  }
  if (!cache.has(monsterId)) cache.set(monsterId, engine.planByBreeding(monsterId, data));
  return cache.get(monsterId) ?? null;
}

/**
 * 配合の延べ回数（同じモンスターを2体作るなら2回と数える。4体配合は3回）。
 * エンジンの cost と同じ数え方だが、図や素材の一覧で「配合で作る」に切り替えた素材の分も足す
 * （cost は切り替える前の計画のままなので、そのまま出すと手順の数と合わなくなる）。
 * resolve はツリー表示と同じもの（直接入手の素材を配合の計画に差し替える）。
 */
export function countBreedings(
  plan: BreedingPlan,
  resolve?: (p: BreedingPlan, ancestorIds: Set<string>) => BreedingPlan,
): number {
  const walk = (raw: BreedingPlan, ancestors: Set<string>): number => {
    const p = resolve ? resolve(raw, ancestors) : raw;
    if (p.kind !== 'breed') return 0;
    const next = new Set(ancestors).add(p.monster.id);
    return (p.method === 'quad' ? 3 : 1) + p.parents.reduce((s, x) => s + walk(x, next), 0);
  };
  return walk(plan, new Set());
}

/** 向きを決める前の図。並び位置（across）と深さ（depth）だけを持つ */
export type FlowGraph = {
  nodes: Array<{ node: Omit<MonsterFlowNode, 'position'>; across: number; depth: number }>;
  edges: Edge[];
  /** 実際に集める必要のあるモンスター（必要数だけ重複して入れる） */
  leaves: Monster[];
  steps: BreedStep[];
  /** 最初に見せる範囲（目標とその親・祖父母）のノードID */
  focusIds: string[];
  rootNodeId: string;
  /** 素材のうち、配合でも作れる（押すと配合の手順を開ける）モンスターのID */
  expandableIds: Set<string>;
  /** 配合の手順を開いている（直接入手に戻せる）モンスターのID */
  expandedHereIds: Set<string>;
};

/**
 * 配合ツリーをフロー図の形にする。
 *
 * 同じモンスターは1つのノードにまとめる。手順の中で何度も出てくるモンスターを
 * そのたびに描くと、図が実際の倍以上に横に広がって1つ1つが読めなくなる
 * （マジェスドレアムは285個のノードになるが、実際のモンスターは133種しかない）。
 * まとめたぶん「何体必要か」は数で示す。
 */
export function buildGraph(
  plan: BreedingPlan,
  data: TitleData,
  opts: {
    engine: BreedingRuleset;
    expanded: Set<string>;
    expandAll: boolean;
    onToggle: (monsterId: string) => void;
  },
): FlowGraph {
  /** モンスターごとの置き場所。depthは根からの最長距離（親が必ず手前に来るように） */
  type Slot = {
    plan: BreedingPlan;
    depth: number;
    uses: number;
    order: number;
  };
  const slots = new Map<string, Slot>();
  const leaves: Monster[] = [];
  const steps: BreedStep[] = [];
  let order = 0;

  // まず「どのモンスターを、どの親から作るか」だけを集める。深さはあとで決める。
  // モンスターをまとめると、別のルート経由で行き先が戻ってくる（循環する）ことがあり、
  // 見つけながら深さを押し下げていくと再帰が止まらなくなるため。
  const visit = (p: BreedingPlan, ancestors: Set<string>) => {
    // 直接入手できるモンスターでも、配合で作る手順を開いていればそちらを展開する
    let target = p;
    const openHere = opts.expandAll || opts.expanded.has(p.monster.id);
    if (p.kind === 'wild' && !ancestors.has(p.monster.id) && openHere) {
      const sub = cachedPlanByBreeding(opts.engine, data, p.monster.id);
      if (sub) target = sub;
    }

    const id = target.monster.id;
    const found = slots.get(id);
    if (found) {
      found.uses += 1;
      if (target.kind !== 'breed') leaves.push(target.monster);
      return;
    }

    slots.set(id, { plan: target, depth: 0, uses: 1, order: order++ });
    if (target.kind !== 'breed') {
      leaves.push(target.monster);
      return;
    }
    const next = new Set([...ancestors, id]);
    target.parents.forEach((x) => visit(x, next));
    steps.push({
      childId: target.monster.id,
      childName: target.monster.name,
      parents: target.parents.map((x) => ({ id: x.monster.id, name: x.monster.name })),
      method: target.method,
    });
  };
  visit(plan, new Set());

  // 深さは「根からの最長距離」。親は必ず子より奥に置く。
  //
  // モンスターをまとめると、別ルート経由で先祖に戻る辺（逆流）ができることがある。
  // それを含めて最長距離を出すと深さがいくらでも伸びてしまうので、
  // まず根からたどって逆流する辺を外し、残った並び順で一度だけ押し下げる。
  const childrenOf = (slot: Slot): string[] =>
    slot.plan.kind === 'breed' ? slot.plan.parents.map((x) => x.monster.id) : [];
  const stepOf = (slot: Slot) =>
    slot.plan.kind === 'breed' && slot.plan.method === 'quad' ? 2 : 1;

  const rootId = plan.monster.id;
  const onStack = new Set<string>();
  const done = new Set<string>();
  const orderedIds: string[] = []; // 帰りがけ順。逆にすると親が後に来る並びになる
  const backEdges = new Set<string>();
  const sortStack: Array<{ id: string; next: number }> = [{ id: rootId, next: 0 }];
  onStack.add(rootId);
  while (sortStack.length) {
    const top = sortStack[sortStack.length - 1];
    const slot = slots.get(top.id);
    const kids = slot ? childrenOf(slot) : [];
    if (top.next < kids.length) {
      const kid = kids[top.next++];
      if (onStack.has(kid)) {
        backEdges.add(`${top.id}>${kid}`); // 先祖に戻る辺。深さの計算には使わない
      } else if (!done.has(kid) && slots.has(kid)) {
        onStack.add(kid);
        sortStack.push({ id: kid, next: 0 });
      }
      continue;
    }
    sortStack.pop();
    onStack.delete(top.id);
    done.add(top.id);
    orderedIds.push(top.id);
  }
  for (const id of orderedIds.reverse()) {
    const slot = slots.get(id);
    if (!slot) continue;
    const step = stepOf(slot);
    for (const kid of childrenOf(slot)) {
      if (backEdges.has(`${id}>${kid}`)) continue;
      const p = slots.get(kid);
      if (p && p.depth < slot.depth + step) p.depth = slot.depth + step;
    }
  }

  // 4体配合は祖父母4体と子の間に「この2体の子」を2つ挟む。
  // これも場所を取るので、モンスターと一緒に並べないと重なってしまう。
  type Item = { key: string; depth: number; order: number };
  const items: Item[] = [...slots.values()].map((s) => ({
    key: s.plan.monster.id,
    depth: s.depth,
    order: s.order,
  }));
  const midKeys = new Map<string, [string, string]>(); // 子のID → 中間ノード2つのキー
  for (const slot of slots.values()) {
    if (slot.plan.kind !== 'breed' || slot.plan.method !== 'quad') continue;
    if (slot.plan.parents.length !== 4) continue;
    const pairs: Array<[string, string]> = [
      [slot.plan.parents[0].monster.id, slot.plan.parents[1].monster.id],
      [slot.plan.parents[2].monster.id, slot.plan.parents[3].monster.id],
    ];
    const keys = pairs.map(([a, b], i) => {
      const key = `mid-${slot.plan.monster.id}-${i}`;
      // 祖父母2体の間に来るように並び順を決める
      const oa = slots.get(a)?.order ?? slot.order;
      const ob = slots.get(b)?.order ?? slot.order;
      items.push({ key, depth: slot.depth + 1, order: (oa + ob) / 2 });
      return key;
    });
    midKeys.set(slot.plan.monster.id, [keys[0], keys[1]]);
  }

  // 深さごとに横一列に並べる。並び順は最初に出てきた順にして、近い関係が隣に来るようにする
  const byDepth = new Map<number, Item[]>();
  for (const item of items) {
    const list = byDepth.get(item.depth);
    if (list) list.push(item);
    else byDepth.set(item.depth, [item]);
  }
  const widest = Math.max(...[...byDepth.values()].map((v) => v.length));
  const across = new Map<string, number>();
  for (const list of byDepth.values()) {
    list.sort((a, b) => a.order - b.order);
    const offset = (widest - list.length) / 2; // 各段を中央そろえにする
    list.forEach((item, i) => across.set(item.key, offset + i));
  }

  const nodes: FlowGraph['nodes'] = [];
  const edges: Edge[] = [];
  const nodeIdOf = new Map<string, string>();
  const nameOf = new Map<string, string>();
  const expandableIds = new Set<string>();
  const expandedHereIds = new Set<string>();
  for (const slot of slots.values()) {
    const m = slot.plan.monster;
    const id = `m-${m.id}`;
    nodeIdOf.set(m.id, id);
    nameOf.set(id, m.name);
    const bred = slot.plan.kind === 'breed' ? slot.plan : null;
    const canExpand =
      !bred &&
      !opts.expandAll &&
      !opts.expanded.has(m.id) &&
      cachedPlanByBreeding(opts.engine, data, m.id) !== null;
    const isExpandedHere =
      bred !== null && !opts.expandAll && m.obtainable === true && opts.expanded.has(m.id);
    if (canExpand) expandableIds.add(m.id);
    if (isExpandedHere) expandedHereIds.add(m.id);
    const how = bred
      ? `${methodLabel(bred.method)}で作る`
      : shortHow(m.acquisitionDetail ?? `${acquisitionLabel(m.acquisition)}で入手`);
    const family = familyName(data, m.familyId);
    const badge = bred ? '配合で作る' : '直接入手';
    const data_: MonsterNodeData = {
      monsterId: m.id,
      label: m.name,
      count: slot.uses,
      badge,
      sub: `${m.rank}ランク・${family}\n${how}`,
      familyColor: familyColor(m.familyId),
      expandable: canExpand || isExpandedHere,
      expanded: isExpandedHere,
      onToggle: opts.onToggle,
      readOnly: true,
      status: bred ? 'ok' : 'wild',
    };
    nodes.push({
      node: {
        id,
        type: 'monster',
        data: data_,
        ariaRole: 'group',
        ariaLabel: `${m.name}${slot.uses > 1 ? `（${slot.uses}体）` : ''}：${badge}・${m.rank}ランク・${family}・${how}`,
        domAttributes: { 'aria-roledescription': 'モンスター' },
      },
      across: across.get(m.id) ?? 0,
      depth: slot.depth,
    });
  }

  const edge = (source: string, target: string): Edge => ({
    id: `e-${source}-${target}`,
    source,
    target,
    ...edgeDefaults,
    ariaLabel: `${nameOf.get(source) ?? ''}から${nameOf.get(target) ?? ''}へ`,
    domAttributes: { 'aria-roledescription': '配合の線' },
  });

  // 親 → 子 の線を張る。4体配合だけは「この2体の子」を挟む
  for (const slot of slots.values()) {
    if (slot.plan.kind !== 'breed') continue;
    const childId = nodeIdOf.get(slot.plan.monster.id) as string;
    const parents = slot.plan.parents.map((x) => nodeIdOf.get(x.monster.id) as string);
    let incoming = parents;
    const mids = midKeys.get(slot.plan.monster.id);
    if (mids && parents.length === 4) {
      incoming = [
        [parents[0], parents[1]],
        [parents[2], parents[3]],
      ].map((pair, i) => {
        const midId = mids[i];
        const pairNames = pair.map((p) => nameOf.get(p) ?? '').join('と');
        nameOf.set(midId, `${pairNames}の子`);
        nodes.push({
          node: {
            id: midId,
            type: 'monster',
            data: {
              label: 'この2体の子',
              sub: '種族は自由\n4体配合の途中で作る',
              readOnly: true,
              status: 'mid',
            },
            ariaRole: 'group',
            ariaLabel: `${pairNames}の子：中間・種族は自由（${slot.plan.monster.name}の4体配合の途中で作る）`,
            domAttributes: { 'aria-roledescription': 'モンスター' },
          },
          across: across.get(midId) ?? 0,
          depth: slot.depth + 1,
        });
        for (const gp of new Set(pair)) edges.push(edge(gp, midId));
        return midId;
      });
    }
    // 同じモンスターを2体使う配合（ピサロナイト×ピサロナイトなど）はノードをまとめた結果
    // 同じ線が2本になるので1本にする。必要な数はノードの「×N」で分かる
    for (const parent of new Set(incoming)) edges.push(edge(parent, childId));
  }

  // 最初に見せる範囲: 目標とその親・祖父母
  const rootNodeId = `m-${rootId}`;
  const parentsOf = (ids: string[]) =>
    edges.filter((e) => ids.includes(e.target)).map((e) => e.source);
  const level1 = parentsOf([rootNodeId]);
  const level2 = parentsOf(level1);
  const focusIds = [...new Set([rootNodeId, ...level1, ...level2])];

  // 手順は visit で親を先にたどってから積んでいるので、すでに素材に近いほうから並んでいる
  // （どの手順も、その親を作る手順より後に来る）。逆にすると目標が1番になってしまう
  return { nodes, edges, leaves, steps, focusIds, rootNodeId, expandableIds, expandedHereIds };
}

/** 向きに応じて座標を決める（軽い処理。向きの切り替えではここだけやり直す） */
export function layoutGraph(graph: FlowGraph, orientation: Orientation): MonsterFlowNode[] {
  return graph.nodes.map(({ node, across, depth }) => ({
    ...node,
    position: toPosition(across, depth, orientation),
    data: { ...node.data, orientation },
  }));
}
