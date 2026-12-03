// 配合チャートの「番号順」の並びを確かめる。
// 上から順に作業できるよう、どの手順も「その親を作る手順」より後に来て、最後が目標になること。
// （以前は積んだ順を逆にしていて、1番が目標の配合・最後が素材からの配合になっていた）
import { describe, expect, it } from 'vitest';
import { buildGraph } from '@/app/auto/flow';
import { getRuleset } from '@/lib/engine/registry';
import { listTitles } from '@/lib/titles';

function stepsFor(titleId: string, targetId: string, expandAll = false) {
  const data = listTitles().find((t) => t.id === titleId);
  if (!data) throw new Error(`作品が無い: ${titleId}`);
  const engine = getRuleset(data.ruleset);
  const plan = engine.plan(targetId, data);
  if (!plan) throw new Error(`作れない: ${targetId}`);
  return buildGraph(plan, data, { engine, expanded: new Set(), expandAll, onToggle: () => {} }).steps;
}

function expectWorkableOrder(steps: ReturnType<typeof stepsFor>, targetId: string) {
  const made = new Set(steps.map((s) => s.childId));
  const parentsOf = new Map(steps.map((s) => [s.childId, s.parents.map((p) => p.id)]));
  /** from を作る手順を親へたどって、to に行き着くか（＝循環して先祖に戻る線か） */
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean => {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (parentsOf.get(from) ?? []).some((x) => reaches(x, to, seen));
  };
  const done = new Set<string>();
  steps.forEach((s, i) => {
    // 配合で作る親は、この手順より前に作り終えている。
    // ただし素材もさかのぼると、作る途中で自分の先祖に戻ることがある（その親は野生で捕まえる扱い）
    const missing = s.parents
      .filter((p) => made.has(p.id) && !done.has(p.id) && !reaches(p.id, s.childId))
      .map((p) => p.name);
    expect(missing, `手順${i + 1}（${s.childName}）の親がまだ作られていない`).toEqual([]);
    done.add(s.childId);
  });
  // 1番は素材だけで作れる配合、最後は目標
  expect(steps[0].parents.every((p) => !made.has(p.id))).toBe(true);
  expect(steps[steps.length - 1].childId).toBe(targetId);
}

describe('配合手順の番号順', () => {
  it('DQM3 ダークドレアム：素材に近い配合から始まり、目標で終わる', () => {
    const steps = stepsFor('dqm3', 'ダークドレアム');
    expect(steps.length).toBeGreaterThan(10);
    expectWorkableOrder(steps, 'ダークドレアム');
  });

  it('DQM3 暗黒神ラプソーン（素材も配合でさかのぼる）でも同じ', () => {
    const steps = stepsFor('dqm3', '暗黒神ラプソーン', true);
    expectWorkableOrder(steps, '暗黒神ラプソーン');
  });

  for (const data of listTitles()) {
    it(`${data.name}: 最後のモンスターまでの手順が上から順に作業できる`, () => {
      const engine = getRuleset(data.ruleset);
      const target = [...data.monsters].reverse().find((m) => engine.plan(m.id, data)?.kind === 'breed');
      if (!target) return;
      expectWorkableOrder(stepsFor(data.id, target.id), target.id);
    });
  }
});
