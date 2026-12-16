// DQM4 じてんのデータを読み込む。
// データは数百 KB あるので、ほかの画面の読み込みを重くしないよう、じてんを開いたときにだけ読む（dynamic import）。
// 一度読んだら、画面を行き来しても読み直さない。
import { buildDictionary } from './dictionary';
import type { Dq4Dictionary } from './dictionary';
import type { Dq4Data } from './types';

let pending: Promise<Dq4Dictionary> | null = null;

export function loadDictionary(): Promise<Dq4Dictionary> {
  pending ??= Promise.all([
    import('@/data/dqm4/monsters.json'),
    import('@/data/dqm4/skills.json'),
    import('@/data/dqm4/moves.json'),
    import('@/data/dqm4/traits.json'),
    import('@/data/dqm4/expeditions.json'),
  ])
    .then(([m, s, mv, t, e]) => {
      const data = {
        source: m.default.source,
        fetched: m.default.fetched,
        monsters: m.default.monsters,
        skills: s.default.skills,
        moves: mv.default.moves,
        traits: t.default.traits,
        expeditions: e.default.expeditions,
      } as unknown as Dq4Data;
      return buildDictionary(data);
    })
    .catch((e: unknown) => {
      // 読み込みに失敗したら、次に開いたときにやり直せるようにする
      pending = null;
      throw e;
    });
  return pending;
}
