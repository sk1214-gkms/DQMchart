// 名前の対応表（src/data/monster-aliases.json）が作品データと食い違っていないかを確かめる。
// 対応表は node tools/build-aliases.mjs で作る。判定は tools/sources/aliases/judgments.csv。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data');

type Named = { name: string };
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** 名前 → 登場する作品 id の一覧 */
function titlesByName(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (titleId: string, monsters: Named[]) =>
    monsters.forEach((m) => map.set(m.name, [...(map.get(m.name) ?? []), titleId]));
  for (const f of readdirSync(join(DATA, 'titles'))) {
    const t = readJson<{ id: string; monsters: Named[] }>(join(DATA, 'titles', f));
    add(t.id, t.monsters);
  }
  add('dqm4', readJson<{ monsters: Named[] }>(join(DATA, 'dqm4-monsters.json')).monsters);
  return map;
}

const aliases = readJson<{ groups: { name: string; variants: string[] }[] }>(join(DATA, 'monster-aliases.json'));
const titles = titlesByName();

describe('名前の対応表', () => {
  it('まとめた名前はすべて、どれかの作品のデータにある', () => {
    const missing = aliases.groups.flatMap((g) => [g.name, ...g.variants]).filter((n) => !titles.has(n));
    expect(missing).toEqual([]);
  });

  it('1つの組の名前どうしは、同じ作品に並んで出ていない（並んでいれば別のモンスター）', () => {
    const clashes = aliases.groups.flatMap((g) => {
      const seen = new Map<string, string>();
      return [g.name, ...g.variants].flatMap((n) =>
        (titles.get(n) ?? []).flatMap((t) => {
          const other = seen.get(t);
          seen.set(t, n);
          return other ? [`${t}: ${other} と ${n}`] : [];
        }),
      );
    });
    expect(clashes).toEqual([]);
  });

  it('1つの名前は1つの組にしか入っていない', () => {
    const all = aliases.groups.flatMap((g) => [g.name, ...g.variants]);
    expect(all.length).toBe(new Set(all).size);
  });

  it('作品間の表記ゆれ（大王イカ／だいおうイカ）はまとまっている', () => {
    const group = aliases.groups.find((g) => [g.name, ...g.variants].includes('大王イカ'));
    expect(group && [group.name, ...group.variants]).toContain('だいおうイカ');
  });
});
