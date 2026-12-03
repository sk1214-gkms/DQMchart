// 手動エディタの「配合を追加」: 同じモンスターのノードがあれば新しく作らずにつなぐこと。
// （以前は置くたびに親を新しく作っていたので、2つ目の配合が1つ目とつながらなかった）
import { describe, expect, it } from 'vitest';
import { NODE_H, NODE_W, placeBreeding } from '@/components/chart/placeBreeding';
import type { PlacedEdge, PlacedNode } from '@/components/chart/placeBreeding';

/** 置いた結果を図に足す（ページでしていることと同じ） */
function apply(
  nodes: PlacedNode[],
  edges: PlacedEdge[],
  pick: { parentA: string; parentB: string; child: string },
  orientation: 'vertical' | 'horizontal' = 'vertical',
) {
  let n = nodes.length;
  const r = placeBreeding(nodes, edges, pick, orientation, () => `n${++n}`);
  const nextNodes = [...nodes, ...r.created];
  const nextEdges = [...edges, ...r.parentIds.map((p) => ({ source: p, target: r.childId }))];
  return { r, nodes: nextNodes, edges: nextEdges };
}

function noOverlap(nodes: PlacedNode[]) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const apart = Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H;
      expect(apart, `${a.monsterId}(${a.x},${a.y}) と ${b.monsterId}(${b.x},${b.y}) が重なる`).toBe(true);
    }
  }
}

describe('エディタの配合の置き方', () => {
  it('1つ目の配合で作った子を、2つ目の配合の親として使い回す', () => {
    const s1 = apply([], [], { parentA: 'スライム', parentB: 'ドラキー', child: 'ピクシー' });
    expect(s1.r.created).toHaveLength(3);
    const pixie = s1.r.childId;
    const s2 = apply(s1.nodes, s1.edges, { parentA: 'ピクシー', parentB: 'おおめだま', child: 'X' });
    expect(s2.r.parentIds[0]).toBe(pixie);
    expect(s2.r.reusedIds).toEqual([pixie]);
    expect(s2.r.created.map((n) => n.monsterId).sort()).toEqual(['X', 'おおめだま']);
    // 子は親より下に来る
    const child = s2.nodes.find((n) => n.id === s2.r.childId);
    const parent = s2.nodes.find((n) => n.id === pixie);
    expect(child && parent && child.y > parent.y).toBe(true);
    noOverlap(s2.nodes);
  });

  it('親2体目の側を使い回しても、子は両方の親の間・下に来る', () => {
    const s1 = apply([], [], { parentA: 'A', parentB: 'B', child: 'C' });
    const s2 = apply(s1.nodes, s1.edges, { parentA: 'D', parentB: 'C', child: 'E' });
    expect(s2.r.parentIds[1]).toBe(s1.r.childId);
    noOverlap(s2.nodes);
  });

  it('すでに親になっているノードは使わない（同じ配合をもう一度置くと、別のノードになる）', () => {
    const s1 = apply([], [], { parentA: 'A', parentB: 'B', child: 'C' });
    const s2 = apply(s1.nodes, s1.edges, { parentA: 'A', parentB: 'B', child: 'C' });
    expect(s2.r.reusedIds).toEqual([]);
    expect(s2.r.created).toHaveLength(3);
    noOverlap(s2.nodes);
  });

  it('目標を先に置いてから親を足すと、その目標につながる', () => {
    const target: PlacedNode = { id: 't', monsterId: 'E', x: 300, y: 400 };
    const s = apply([target], [], { parentA: 'C', parentB: 'D', child: 'E' });
    expect(s.r.childId).toBe('t');
    for (const id of s.r.parentIds) {
      const p = s.nodes.find((n) => n.id === id);
      expect(p && p.y < target.y).toBe(true);
    }
    noOverlap(s.nodes);
  });

  it('同じモンスター2体を親にするときは、別々のノードにする', () => {
    const s1 = apply([], [], { parentA: 'A', parentB: 'B', child: 'P' });
    const s2 = apply(s1.nodes, s1.edges, { parentA: 'P', parentB: 'P', child: 'Q' });
    expect(new Set(s2.r.parentIds).size).toBe(2);
    expect(s2.r.parentIds).toContain(s1.r.childId);
  });

  it('線が輪になる使い回しはしない（親の先祖を子にしない）', () => {
    const s1 = apply([], [], { parentA: 'A', parentB: 'B', child: 'C' });
    const s2 = apply(s1.nodes, s1.edges, { parentA: 'C', parentB: 'D', child: 'A' });
    const a = s1.nodes.find((n) => n.monsterId === 'A');
    expect(s2.r.childId).not.toBe(a?.id);
  });

  it('横向きでも重ならずに並ぶ', () => {
    let st = { nodes: [] as PlacedNode[], edges: [] as PlacedEdge[] };
    const picks = [
      { parentA: 'A', parentB: 'B', child: 'C' },
      { parentA: 'C', parentB: 'D', child: 'E' },
      { parentA: 'F', parentB: 'G', child: 'H' },
      { parentA: 'E', parentB: 'H', child: 'I' },
    ];
    for (const p of picks) {
      const s = apply(st.nodes, st.edges, p, 'horizontal');
      st = { nodes: s.nodes, edges: s.edges };
    }
    noOverlap(st.nodes);
    // 4回目は E と H を使い回して I だけ足す
    expect(st.nodes.filter((n) => n.monsterId === 'I')).toHaveLength(1);
    expect(st.nodes).toHaveLength(9);
  });
});
