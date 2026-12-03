// 配合チャートのまとめに出す「配合○回（手順○種）」の数が、エンジンの数え方と食い違わないこと。
import { describe, expect, it } from 'vitest';
import { buildGraph, countBreedings } from '@/app/auto/flow';
import { getRuleset } from '@/lib/engine/registry';
import { listTitles } from '@/lib/titles';

describe('配合の延べ回数', () => {
  for (const data of listTitles()) {
    it(`${data.name}: 切り替えなしなら計画の cost と同じ・手順の種類数以上`, () => {
      const engine = getRuleset(data.ruleset);
      const targets = data.monsters.filter((m) => engine.plan(m.id, data)?.kind === 'breed').slice(-5);
      for (const m of targets) {
        const plan = engine.plan(m.id, data);
        if (!plan || plan.kind !== 'breed') continue;
        const total = countBreedings(plan);
        expect(total, m.name).toBe(plan.cost);
        const steps = buildGraph(plan, data, {
          engine,
          expanded: new Set(),
          expandAll: false,
          onToggle: () => {},
        }).steps;
        expect(total, m.name).toBeGreaterThanOrEqual(steps.length);
      }
    });
  }
});
