// AI（Claude など）から呼べる、検索と計算の窓口（MCP サーバー）の中身。
// AI の料金は使う人の契約で払われる。ここは読み取りと計算だけで、何も保存せず、ほかのサービスも呼ばない。
// AI に数字を作らせないため、能力・耐性・確率は必ずこのアプリの関数で計算して返す。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAX_SKILLS, PARTY_SLOTS, STAT_KEYS, STAT_LABEL, skillSource, slotsOf } from './build';
import type { BuildLineage, BuildMember, BuildSheet } from './build';
import { RULES } from './consult';
import { FAMILY_LABEL, FAMILY_ORDER, KIND_LABEL, RANK_ORDER, search, skillsByMoves, traitWhen, unpackResist } from './dictionary';
import type { Dq4Dictionary } from './dictionary';
import { NATURES, PLUS_MAX, planLines, recipeLines } from './lineage';
import { accessoryName, accessoryTakesTraits, bestLineage, lineageProblems, memberResist, memberStats, skillBonus, slotLabel } from './member';
import { encodeShare } from './share';
import { PIORA_RATE, RANGE_PRESETS, firstChance } from './turn-order';
import { RESIST_KEYS } from './types';
import type { Dq4Kind, Dq4Monster } from './types';

const RANGE = RANGE_PRESETS[0].range;
const STAT = z.enum(STAT_KEYS);
const natures = NATURES.map((n) => n.name) as [string, ...string[]];
const name = z.string().min(1).max(40);

const raiseShape = {
  raise_main: STAT.nullish().describe('系統ボーナスでいちばん上げる能力'),
  raise_sub: STAT.nullish().describe('その次に上げる能力'),
  nature: z.enum(natures).default('まじめ').describe('性格'),
  skills: z.array(name).max(MAX_SKILLS).default([]).describe('スキル（3つまで）'),
  accessory: z
    .object({
      kind: z.enum(['ring', 'neck', 'crown']).describe('ゆびわ・首かざり・かんむり'),
      stats: z.array(STAT).min(1).max(6).describe('上がる能力。1つ・2つ・6つ（全部）のどれか'),
      level: z.number().int().min(0).max(2).nullish().describe('強化の回数（0〜2）。省くと付けた特性の数'),
      traits: z.array(name).max(2).default([]).describe('付ける特性（かんむりだけ。強化の回数まで）'),
    })
    .nullish(),
};
const slot = z.string().max(40).nullable().describe('モンスターの名前か系統（「スライム系」「？？？系」など）。分からない・空きは null');
const lineageShape = z
  .strictObject({
    parents: z.array(slot).length(2).describe('両親2体'),
    grands: z.array(slot).length(4).describe('祖父母4体。親1の親2体、親2の親2体の順'),
  })
  .nullish()
  .describe('実際に使った（使う予定の）親と祖父母。指定すると、raise_main・raise_sub の提案ではなく、この系図で系統ボーナスを計算する');
const memberShape = z.strictObject({
  monster: name,
  size: z.enum(['S', 'L']),
  ...raiseShape,
  lineage: lineageShape,
  role: z.string().max(200).optional().describe('構築シートに書く役割'),
});
const rivalShape = z.strictObject({ name: z.string().max(30), speed: z.number().int().min(1).max(9999) });

/** 名前が間違っていたときに返す。近い名前を添えて、AI が自分で直せるようにする */
class NameError extends Error {}

function must<T>(map: Map<string, T>, kind: Dq4Kind, value: string, dict: Dq4Dictionary): T {
  const hit = map.get(value);
  if (hit) return hit;
  const near = search(dict, value, kind, 5).hits.map((h) => h.name);
  throw new NameError(`${KIND_LABEL[kind]}「${value}」はデータにありません。${near.length > 0 ? `近い名前: ${near.join('、')}` : 'search で正しい名前を探してください。'}`);
}

type RaiseInput = z.infer<z.ZodObject<typeof raiseShape>>;
type LineageInput = z.infer<typeof lineageShape>;

/** 系統の書き方のゆれ（「スライム系」「スライム」「slime」「???」）を系統 ID にする */
const FAMILY_ALIASES = new Map<string, string>(
  FAMILY_ORDER.flatMap((id) => {
    const l = FAMILY_LABEL[id];
    return [l, l.replace(/系$/, ''), id, ...(id === 'unknown' ? ['???系', '???', '？？？'] : [])].map((k) => [k, id] as [string, string]);
  }),
);

function toLineage(dict: Dq4Dictionary, l: LineageInput): BuildLineage | undefined {
  if (!l) return undefined;
  const one = (x: string | null) => {
    const v = x?.trim() ?? '';
    if (!v) return '';
    return FAMILY_ALIASES.get(v) ?? (must(dict.monsters, 'monster', v, dict), v);
  };
  const lineage = { parents: l.parents.map(one), grands: l.grands.map(one) } as BuildLineage;
  return [...lineage.parents, ...lineage.grands].some(Boolean) ? lineage : undefined;
}

function toMember(dict: Dq4Dictionary, monster: string, size: 'S' | 'L', r: RaiseInput, role?: string, given?: LineageInput): BuildMember {
  must(dict.monsters, 'monster', monster, dict);
  for (const s of r.skills) must(dict.skills, 'skill', s, dict);
  const lineage = toLineage(dict, given);
  const acc = r.accessory;
  if (acc) {
    const n = new Set(acc.stats).size;
    if (![1, 2, 6].includes(n)) throw new NameError('アクセサリーの stats は、1つ・2つ・6つのどれかにしてください。');
    if (acc.traits.length > 0 && !accessoryTakesTraits(acc.kind)) throw new NameError('特性を付けられるのは、かんむりだけです。ゆびわ・首かざりは traits を空にして、強化は level で指定してください。');
    if (acc.level != null && acc.traits.length > acc.level) throw new NameError(`特性は強化の回数（level ${acc.level}）までしか付けられません。`);
    for (const t of acc.traits) if (!must(dict.traits, 'trait', t, dict).acc) throw new NameError(`特性「${t}」はアクセサリーに付けられません。`);
  }
  return {
    monster,
    size,
    skills: [...new Set(r.skills)],
    raise: { main: r.raise_main ?? null, sub: r.raise_sub && r.raise_sub !== r.raise_main ? r.raise_sub : null, nature: r.nature, ...(lineage ? { lineage } : {}) },
    ...(acc ? { acc: { kind: acc.kind, stats: STAT_KEYS.filter((k) => acc.stats.includes(k)), traits: [...new Set(acc.traits)], level: acc.level ?? new Set(acc.traits).size } } : {}),
    ...(role ? { role } : {}),
  };
}

const statsText = (v: number[]) => STAT_KEYS.map((k, i) => `${STAT_LABEL[k]}${v[i]}`).join(' ');
const resistText = (list: { key: string; value: number }[]) => list.filter((r) => r.value !== 0).map((r) => `${r.key}${r.value}`).join(' ') || 'すべて0';
const actionsOf = (m: Dq4Monster, size: 'S' | 'L') => (m.traits ?? []).filter((t) => (size === 'L' || !t.l) && /回行動$/.test(t.name)).map((t) => t.name)[0] ?? '1回行動';
/** いつも保証される行動回数 */
const sureActions = (label: string) => (label.startsWith('2') ? 2 : 1);

/** 系統ボーナスの行: 指定した系図があればそれを、無ければ両親・祖父母の4枠と作る順を出す */
function lineageLines(dict: Dq4Dictionary, m: BuildMember): string[] {
  const monster = dict.monsters.get(m.monster)!;
  const { main, sub, lineage } = m.raise;
  if (lineage) {
    const p = lineage.parents.map((x) => slotLabel(dict, x));
    const g = lineage.grands.map((x) => slotLabel(dict, x));
    return [
      `系統（指定した系図）: 両親 = ${p[0]} × ${p[1]}`,
      `  祖父母: ${p[0]}側 = ${g[0]}・${g[1]}／${p[1]}側 = ${g[2]}・${g[3]}`,
      ...lineageProblems(dict, m.monster, lineage).map((x) => `  注意: ${x}`),
    ];
  }
  const best = bestLineage(dict, m.monster, main, sub);
  if (!best) return ['系統: ボーナスなし'];
  const goal = `${STAT_LABEL[main!]}${sub ? `→${STAT_LABEL[sub]}` : ''}`;
  const remake = planLines(m.monster, monster.fam, best.plan).map((x) => `  ${x}`);
  if (best.kind === 'recipe') {
    return [
      `系統（${goal}がいちばん上がる組み方。この${m.monster}は、レシピから直接作った1体目のほうが上がる）:`,
      ...recipeLines(m.monster, best.recipe).map((x) => `  ${x}`),
      `  作り直す形（${m.monster} × もう1体）だと → 能力: ${statsText(memberStats(dict, m, best.plan.points))}`,
      ...remake.map((x) => `  ${x}`),
    ];
  }
  return [
    `系統（${goal}がいちばん上がる組み方）:`,
    ...remake,
    ...(best.recipe ? [`  補足: レシピ（${best.recipe.recipe}）から直接作った1体目なら → 能力: ${statsText(memberStats(dict, m, best.recipe.points))}`] : []),
  ];
}

function memberLines(dict: Dq4Dictionary, m: BuildMember): string[] {
  const monster = dict.monsters.get(m.monster)!;
  return [
    `【${m.monster}】${m.size}・${FAMILY_LABEL[monster.fam]}・${monster.rank}ランク・＋${PLUS_MAX[monster.rank] ?? 0}・${actionsOf(monster, m.size)}`,
    `能力: ${statsText(memberStats(dict, m))}（種で上限まで上げた値）`,
    `耐性: ${resistText(memberResist(dict, m))}`,
    `性格: ${m.raise.nature}`,
    ...lineageLines(dict, m),
    ...(m.acc ? [`アクセサリー: ${accessoryName(m.acc)}（${m.acc.traits.join('、') || '特性なし'}）`] : []),
  ];
}

function orderLines(rows: { name: string; speed: number }[], rivals: { name: string; speed: number }[]): string[] {
  const pct = (a: number, b: number) => `${(firstChance(a, b, RANGE) * 100).toFixed(1)}%`;
  const own = [...rows].sort((a, b) => b.speed - a.speed);
  return [
    `速い順: ${own.map((r) => `${r.name} ${r.speed}`).join(' ＞ ')}`,
    ...own.slice(0, -1).map((r, i) => `${r.name}が${own[i + 1].name}より先: ${pct(r.speed, own[i + 1].speed)}`),
    ...rivals.flatMap((v) => own.map((r) => `${r.name}が相手「${v.name}」(${v.speed})より先: ${pct(r.speed, v.speed)}（ピオラがかかれば${pct(r.speed * PIORA_RATE, v.speed)}）`)),
  ];
}

export function createDqm4Mcp(dict: Dq4Dictionary, origin: string): McpServer {
  const server = new McpServer(
    { name: 'dqm4', title: 'DQM4 構築相談', version: '1.0.0' },
    {
      instructions: `ドラゴンクエストモンスターズ4（DQM4）の対戦PTを、データと計算にもとづいて相談に乗るための道具です。
- モンスター・スキル・特技・特性の名前と数字は、必ず道具で確かめてから答える。覚えている知識で数字や効果を作らない
- 能力・耐性・行動順は自分で計算せず、evaluate_party か find_monsters に計算させる
- 利用者が言った条件は、すべて引数に入れる。結果の1行目の「使った条件」と見比べて、漏れていたら入れて呼び直す。条件を変えて探したときは、そのことを答えに書く
- 計算で言えることと、推測を分けて書く。下の「まだ確かめられていないこと」は断定しない
- PTが決まったら make_sheet_link で構築シートのリンクを渡す

${RULES}`,
    },
  );

  const tool = <S extends z.ZodRawShape>(id: string, title: string, description: string, inputSchema: S, run: (a: z.infer<z.ZodObject<S>>) => string | Promise<string>) =>
    server.registerTool(
      id,
      // 知らない引数はエラーにする。黙って捨てると、条件が抜けたまま答えてしまう
      { title, description, inputSchema: z.strictObject(inputSchema) as z.ZodObject, annotations: { readOnlyHint: true, openWorldHint: false } },
      async (args: unknown) => {
        try {
          return { content: [{ type: 'text' as const, text: await run(args as z.infer<z.ZodObject<S>>) }] };
        } catch (e) {
          if (e instanceof NameError) return { isError: true, content: [{ type: 'text' as const, text: e.message }] };
          throw e;
        }
      },
    );

  tool(
    'search',
    '名前・効果で探す',
    'モンスター・スキル・特技・特性を、名前（ひらがな可）か効果の言葉で探す。正しい名前を知りたいときに最初に使う。',
    { query: z.string().min(1).max(40), kind: z.enum(['monster', 'skill', 'move', 'trait']).nullish() },
    ({ query, kind }) => {
      const { hits } = search(dict, query, kind, 30);
      if (hits.length === 0) return `「${query}」は見つかりません。`;
      return hits
        .map((h) => {
          const sum = h.kind === 'move' ? dict.moves.get(h.name)?.sum : h.kind === 'trait' ? dict.traits.get(h.name)?.sum : h.kind === 'monster' ? `${dict.monsters.get(h.name)?.rank}ランク・${FAMILY_LABEL[dict.monsters.get(h.name)?.fam ?? ''] ?? ''}` : '';
          return `${KIND_LABEL[h.kind]}「${h.name}」${sum ? ` ${sum}` : ''}`;
        })
        .join('\n');
    },
  );

  tool(
    'get_details',
    '1件の詳しい中身',
    'モンスター（特性・耐性・基礎値・スキル・配合）、スキル（何ptで何を覚えるか・手に入れ方）、特技、特性を1件くわしく見る。',
    { kind: z.enum(['monster', 'skill', 'move', 'trait']), name },
    ({ kind, name: n }) => {
      if (kind === 'monster') {
        const m = must(dict.monsters, 'monster', n, dict);
        const breed = (m.get ?? []).flatMap((g) => (g.how === 'breed' ? g.recipes : []));
        return [
          `${m.name}（${FAMILY_LABEL[m.fam]}・${m.rank}ランク・ふだん${m.size}）`,
          `基礎値: ${statsText(STAT_KEYS.map((k) => m.cap[k]))}`,
          `はじめから持つスキル: ${m.skill ?? '不明'}`,
          '特性（Lは、Lサイズのときだけ）:',
          ...(m.traits ?? []).map((t) => `- ${t.name}［${traitWhen(t.lv, Boolean(t.l))}］${dict.traits.get(t.name)?.sum ?? ''}`),
          ...(m.res ? (['S', 'L'] as const).map((s) => `耐性${s}: ${resistText(unpackResist(m.res!, s))}`) : []),
          ...breed.slice(0, 4).map((r) => `配合（${r.kind}）: ${r.grand ? r.grand.map((p) => p.join('×')).join(' と ') : (r.parents ?? []).map((p) => ('m' in p ? p.m : 'fam' in p ? FAMILY_LABEL[p.fam] : p.text)).join(' × ')}`),
        ].join('\n');
      }
      if (kind === 'skill') {
        const s = must(dict.skills, 'skill', n, dict);
        const src = skillSource(dict, n);
        const up = skillBonus(dict, [n]).flatMap((v, i) => (v > 0 ? [`${STAT_LABEL[STAT_KEYS[i]]}＋${v}`] : []));
        return [
          `スキル「${s.name}」（最大${s.max ?? '？'}pt）`,
          up.length > 0 ? `全部振ると: ${up.join(' ')}` : '',
          ...(s.stages ?? [])
            .filter((x) => !/\+\d+$/.test(x.name))
            .map((x) => {
              const v = x.type === 'move' ? dict.moves.get(x.name) : undefined;
              return `- ${x.pt}pt ${x.name}（${[v && `MP${v.mp}`, v?.target, v?.el, x.power].filter(Boolean).join('・')}）${v?.sum ?? dict.traits.get(x.name)?.sum ?? ''}`;
            }),
          src.holders.length > 0 ? `はじめから持つ: ${src.holders.slice(0, 10).map((m) => m.name).join('、')}` : '',
          ...src.ways.map((w) => `入手: ${w.how}${w.at ? ` ${w.at}` : ''}${w.note ? ` ${w.note}` : ''}`),
          ...src.recipes.map((r) => `進化で作る: ${r.from.map((f) => f.skill).join(' と ')}`),
        ]
          .filter(Boolean)
          .join('\n');
      }
      if (kind === 'move') {
        const v = must(dict.moves, 'move', n, dict);
        return [
          `特技「${v.name}」（${v.cat}・MP${v.mp}・${v.target ?? ''}${v.el ? `・${v.el}` : ''}）${v.sum ?? ''}`,
          ...(dict.moveSkills.get(n) ?? []).map((u) => `- ${u.skill.name} ${u.pt}pt ${u.power ?? ''}`),
        ].join('\n');
      }
      const t = must(dict.traits, 'trait', n, dict);
      const of = (l: boolean) => dict.data.monsters.filter((m) => m.traits?.some((x) => x.name === n && Boolean(x.l) === l)).map((m) => m.name);
      const list = (x: string[]) => (x.length > 40 ? `${x.slice(0, 40).join('、')} ほか${x.length - 40}体` : x.join('、') || 'いない');
      return [
        `特性「${t.name}」${t.sum ?? ''}`,
        `S でも L でも使える: ${list(of(false))}`,
        `L のときだけ使える: ${list(of(true))}`,
        t.acc ? `アクセサリーに付けられる（${t.acc.gold}G、${t.acc.mats.map(([a, b]) => `${a}×${b}`).join('、')}）` : 'アクセサリーには付けられない',
      ].join('\n');
    },
  );

  tool(
    'find_monsters',
    '条件でモンスターを探して比べる',
    '全573体から、特性・行動回数・耐性・能力の条件で絞り、同じ育て方（性格・系統・スキル・アクセサリー）をしたときの仕上がりの能力で並べる。アタッカーや支援役の候補を選ぶときに使う。',
    {
      size: z.enum(['S', 'L']),
      traits: z.array(name).max(4).default([]).describe('全部持っていること'),
      min_actions: z.number().int().min(1).max(2).default(1).describe('毎ターン必ず動ける回数。2なら「2回行動」「2〜3回行動」だけ'),
      min_resist: z.partialRecord(z.enum(RESIST_KEYS), z.number().int().min(-25).max(150)).default({}).describe('耐性の下限。例 {"休み":100}'),
      min_stats: z.partialRecord(STAT, z.number().int().min(0)).default({}).describe('仕上がりの能力の下限'),
      family: z.enum(FAMILY_ORDER as [string, ...string[]]).nullish(),
      rank: z.enum(RANK_ORDER as [string, ...string[]]).nullish(),
      ...raiseShape,
      sort: STAT.default('attack'),
      order: z.enum(['desc', 'asc']).default('desc').describe('遅いモンスターを探すなら asc'),
      limit: z.number().int().min(1).max(30).default(12),
    },
    (a) => {
      for (const t of a.traits) must(dict.traits, 'trait', t, dict);
      const at = STAT_KEYS.indexOf(a.sort);
      const rows = dict.data.monsters
        .filter(
          (m) =>
            (!a.family || m.fam === a.family) &&
            (!a.rank || m.rank === a.rank) &&
            a.traits.every((t) => m.traits?.some((x) => x.name === t && (a.size === 'L' || !x.l))) &&
            sureActions(actionsOf(m, a.size)) >= a.min_actions,
        )
        .map((m) => {
          const member = toMember(dict, m.name, a.size, a);
          return { m, stats: memberStats(dict, member), resist: memberResist(dict, member) };
        })
        .filter(
          (r) =>
            Object.entries(a.min_resist).every(([k, v]) => (r.resist.find((x) => x.key === k)?.value ?? 0) >= (v ?? 0)) &&
            STAT_KEYS.every((k, i) => r.stats[i] >= (a.min_stats[k] ?? 0)),
        )
        .sort((x, y) => (a.order === 'asc' ? x.stats[at] - y.stats[at] : y.stats[at] - x.stats[at]));
      const used = [
        a.size,
        a.min_actions > 1 ? `必ず${a.min_actions}回以上行動` : '行動回数の指定なし',
        ...a.traits.map((t) => `特性 ${t}`),
        Object.keys(a.min_resist).length > 0 ? Object.entries(a.min_resist).map(([k, v]) => `${k}耐性${v}以上`).join('・') : '耐性の指定なし',
        ...STAT_KEYS.filter((k) => a.min_stats[k] !== undefined).map((k) => `${STAT_LABEL[k]}${a.min_stats[k]}以上`),
        ...(a.family ? [FAMILY_LABEL[a.family as keyof typeof FAMILY_LABEL]] : []),
        ...(a.rank ? [`${a.rank}ランク`] : []),
      ].join(' / ');
      const raised = [
        `性格 ${a.nature}`,
        a.raise_main ? `系統 ${STAT_LABEL[a.raise_main]}${a.raise_sub ? `→${STAT_LABEL[a.raise_sub]}` : ''}` : '系統ボーナスなし',
        a.skills.length > 0 ? `スキル ${a.skills.join('・')}` : 'スキルなし',
        a.accessory
          ? `アクセサリー ${accessoryName({ kind: a.accessory.kind, stats: STAT_KEYS.filter((k) => a.accessory!.stats.includes(k)), traits: a.accessory.traits, level: a.accessory.level ?? a.accessory.traits.length })}`
          : 'アクセサリーなし',
      ].join(' / ');
      const head = `使った条件: ${used}\n育て方: ${raised}`;
      if (rows.length === 0) return `${head}\n条件に合うモンスターはいません。条件をゆるめてください。`;
      const shown = [...new Set([...['混乱', '眠り', 'マヒ', '休み', '即死'], ...Object.keys(a.min_resist)])];
      return [
        head,
        `${rows.length}体（${STAT_LABEL[a.sort]}の${a.order === 'asc' ? '低い' : '高い'}順に${Math.min(a.limit, rows.length)}体）。能力は同じ育て方をしたときの仕上がり`,
        ...rows.slice(0, a.limit).map(({ m, stats, resist }) => {
          const status = shown.map((k) => `${k}${resist.find((x) => x.key === k)?.value ?? 0}`).join(' ');
          const traits = (m.traits ?? []).filter((t) => a.size === 'L' || !t.l).map((t) => t.name).join('/');
          return `${m.name}（${m.rank}・${FAMILY_LABEL[m.fam]}・${actionsOf(m, a.size)}）${statsText(stats)} | ${status} | ${traits}`;
        }),
      ].join('\n');
    },
  );

  tool(
    'find_skills',
    '特技を覚えるスキルを探す',
    '欲しい特技を、1つのスキルで全部覚えるもの（all）か、どれかを覚えるもの（any）を探す。',
    { moves: z.array(name).min(1).max(6), mode: z.enum(['all', 'any']).default('all') },
    ({ moves, mode }) => {
      for (const m of moves) must(dict.moves, 'move', m, dict);
      const rows = skillsByMoves(dict, moves, mode === 'all' ? 'and' : 'or');
      if (rows.length === 0) return '全部を覚えるスキルはありません。mode を any にしてください。';
      return rows.slice(0, 30).map(({ skill, hits }) => `${skill.name}（最大${skill.max ?? '？'}pt）${hits.map((h) => `${h.name} ${h.pt}pt`).join('、')}`).join('\n');
    },
  );

  const partyShape = { members: z.array(memberShape).min(1).max(PARTY_SLOTS), rivals: z.array(rivalShape).max(6).default([]).describe('行動順を比べる相手') };
  const party = (members: z.infer<typeof memberShape>[]) => {
    const out = members.map((m) => toMember(dict, m.monster, m.size, m, m.role, m.lineage));
    if (new Set(out.map((m) => m.monster)).size !== out.length) throw new NameError('同じモンスターは1体までにしてください。');
    if (slotsOf(out) > PARTY_SLOTS) throw new NameError(`枠が足りません（S は1枠、L は2枠で、全部で${PARTY_SLOTS}枠）。`);
    return out;
  };

  tool(
    'evaluate_party',
    'PTの能力・耐性・行動順を計算する',
    'PTの1体ずつの仕上がりの能力・耐性・最適な系統と、味方どうし・相手との行動順の確率を計算する。1体だけの計算にも使える。',
    partyShape,
    ({ members, rivals }) => {
      const list = party(members);
      const rows = list.map((m) => ({ name: m.monster, speed: memberStats(dict, m)[4] }));
      return [...list.flatMap((m) => [...memberLines(dict, m), '']), `行動順（素早さ×${RANGE.min}〜${RANGE.max}。この幅は未確定）`, ...orderLines(rows, rivals)].join('\n');
    },
  );

  tool(
    'make_sheet_link',
    '構築シートのリンクを作る',
    '決まったPTを、構築シート（能力・系統・スキル・行動順をまとめた1枚）として開けるリンクにする。使う人はそこから画像で保存したり、自分のPTとして取り込んだりできる。',
    {
      ...partyShape,
      title: z.string().max(60).default('').describe('構築の名前'),
      aim: z.string().max(300).default('').describe('狙い'),
      plans: z.array(z.strictObject({ foe: z.string().max(40), plan: z.string().max(400) })).max(12).default([]).describe('相手別の動き'),
    },
    async ({ members, rivals, title, aim, plans }) => {
      const sheet: BuildSheet = { title, aim, rivals, plans };
      return `${origin}/dqm4/sheet#s=${await encodeShare({ members: party(members), sheet })}`;
    },
  );

  return server;
}
