// DQM4 のモンスター一覧を、出典ごとに書き写したファイルから組み立てる。
//
// 使い方:  node tools/build-dqm4-monsters.mjs
// 入力:    tools/sources/dqm4/*.txt（1行1体・空白区切り。出典 URL と取得日は各ファイルの先頭）
// 出力:    src/data/dqm4-monsters.json（対戦ノートの名前候補）
//          docs/DQM4モンスター一覧の収集レポート.md（食い違いと調べ残し）
//
// 1つのサイトだけでは全体が揃わない（取得が途中で切れる・図鑑No 未掲載の行がある）ので、
// 複数の出典を名前で突き合わせる。食い違いは次の決まりで解き、解けないものはエラーで止める。
// - 図鑑No: 出典で違うときは、その系統の番号の範囲に収まるほうを採る
//   （図鑑は系統ごとにまとまり、系統の中はランク順に並んでいる）
// - 系統・ランク: 出典で違えばエラー（どちらが正しいか機械では決められない）
// - サイズ: 配合で生まれるときの初期サイズ。分かっているものだけ持つ（個体ごとにタネで変えられる）
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = join(here, 'sources', 'dqm4');
const OUT_JSON = join(here, '..', 'src', 'data', 'dqm4-monsters.json');
const OUT_REPORT = join(here, '..', 'docs', 'DQM4モンスター一覧の収集レポート.md');

const log = (s) => process.stderr.write(`${s}\n`);

const FAMILIES = [
  ['スライム系', 'slime'],
  ['ドラゴン系', 'dragon'],
  ['自然系', 'nature'],
  ['魔獣系', 'beast'],
  ['物質系', 'material'],
  ['悪魔系', 'demon'],
  ['ゾンビ系', 'zombie'],
  ['？？？系', 'unknown'],
];
const FAMILY_ID = new Map(FAMILIES);
const FAMILY_ORDER = FAMILIES.map(([, id]) => id);
const FAMILY_LABEL = new Map(FAMILIES.map(([label, id]) => [id, label]));
const RANKS = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X'];
const UNKNOWN = new Set(['?', '―', '未確認']);

/** 出典ファイル1つを読む */
function readSource(file) {
  const lines = readFileSync(join(SRC_DIR, file), 'utf8').split(/\r?\n/);
  // 先頭のコメント行に書いた URL をすべて出典とする（系統別・ランク別は複数ページから成る）
  const url = lines
    .filter((l) => l.startsWith('#'))
    .flatMap((l) => l.match(/https?:\/\/\S+/g) ?? [])
    .join(' ');
  const rows = [];
  lines.forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const [no, name, family, rank, size] = line.trim().split(/\s+/);
    const where = `${file}:${i + 1}`;
    if (!name) throw new Error(`${where}: 列が足りません: ${line}`);
    if (!UNKNOWN.has(family) && !FAMILY_ID.has(family)) throw new Error(`${where}: 知らない系統: ${family}`);
    if (!UNKNOWN.has(rank) && !RANKS.includes(rank)) throw new Error(`${where}: 知らないランク: ${rank}`);
    rows.push({
      where,
      no: UNKNOWN.has(no) ? null : Number(no),
      name,
      familyId: UNKNOWN.has(family) ? null : FAMILY_ID.get(family),
      rank: UNKNOWN.has(rank) ? null : rank,
      size: size === 'S' || size === 'L' ? size : null,
    });
  });
  return { file, url, rows };
}

log('▶ [1/4] 出典を読む');
const sources = readdirSync(SRC_DIR)
  .filter((f) => f.endsWith('.txt'))
  .sort()
  .map(readSource);
for (const s of sources) log(`  ${s.file}: ${s.rows.length}行`);

log('▶ [2/4] 名前で突き合わせる');
const byName = new Map();
for (const s of sources) {
  for (const r of s.rows) {
    const list = byName.get(r.name) ?? [];
    list.push(r);
    byName.set(r.name, list);
  }
}

const errors = [];
const resolved = []; // 食い違いを決まりで解いたもの（レポートに残す）

function agree(name, rows, key) {
  const values = Array.from(new Set(rows.map((r) => r[key]).filter((v) => v !== null)));
  if (values.length > 1) {
    errors.push(`${name}: ${key} が出典で食い違う（${rows.map((r) => `${r.where}=${r[key]}`).join(', ')}）`);
  }
  return values[0] ?? null;
}

const merged = [];
for (const [name, rows] of byName) {
  merged.push({
    name,
    familyId: agree(name, rows, 'familyId'),
    rank: agree(name, rows, 'rank'),
    size: agree(name, rows, 'size'),
    numbers: Array.from(new Set(rows.map((r) => r.no).filter((n) => n !== null))),
    rows,
  });
}

// 系統ごとの図鑑No の範囲（出典が一致している番号だけで決める）
const range = new Map();
for (const m of merged) {
  if (m.numbers.length !== 1 || !m.familyId) continue;
  const [n] = m.numbers;
  const cur = range.get(m.familyId) ?? [Infinity, -Infinity];
  range.set(m.familyId, [Math.min(cur[0], n), Math.max(cur[1], n)]);
}
const inRange = (familyId, n) => {
  const r = range.get(familyId);
  return r !== undefined && n >= r[0] && n <= r[1];
};

for (const m of merged) {
  if (m.numbers.length <= 1) {
    m.no = m.numbers[0] ?? null;
    continue;
  }
  const fits = m.numbers.filter((n) => inRange(m.familyId, n));
  if (fits.length === 1) {
    m.no = fits[0];
    resolved.push(
      `${m.name}: 図鑑No ${m.numbers.join(' / ')} → ${m.no}（${FAMILY_LABEL.get(m.familyId)}の番号の範囲に入るほう。` +
        `${m.rows.map((r) => `${r.where}=${r.no ?? '?'}`).join(', ')}）`,
    );
  } else {
    errors.push(`${m.name}: 図鑑No が決まらない（${m.numbers.join(' / ')}）`);
    m.no = null;
  }
}

log('▶ [3/4] 並びを検証する');
const numbered = merged.filter((m) => m.no !== null).sort((a, b) => a.no - b.no);
for (let i = 1; i < numbered.length; i++) {
  const a = numbered[i - 1];
  const b = numbered[i];
  if (a.no === b.no) errors.push(`図鑑No ${a.no} が重複: ${a.name} / ${b.name}`);
  const fa = FAMILY_ORDER.indexOf(a.familyId);
  const fb = FAMILY_ORDER.indexOf(b.familyId);
  if (fb < fa) errors.push(`系統の並びが逆転: No.${a.no} ${a.name}(${a.familyId}) → No.${b.no} ${b.name}(${b.familyId})`);
  if (fa === fb && a.rank && b.rank && RANKS.indexOf(b.rank) < RANKS.indexOf(a.rank)) {
    errors.push(`系統内でランクが逆転: No.${a.no} ${a.name}(${a.rank}) → No.${b.no} ${b.name}(${b.rank})`);
  }
}
for (const m of merged) {
  if (!m.familyId) errors.push(`${m.name}: 系統が分からない（${m.rows.map((r) => r.where).join(', ')}）`);
}
const noRank = merged.filter((m) => !m.rank).map((m) => m.name);

// 番号の抜け（図鑑No 未掲載の行や、まだ名前の分からないモンスターが入るはずの所）
const maxNo = numbered.at(-1)?.no ?? 0;
const used = new Set(numbered.map((m) => m.no));
const gaps = [];
for (let n = 1; n <= maxNo; n++) if (!used.has(n)) gaps.push(n);

if (errors.length) {
  log('✗ 食い違いがあるため書き出しません:');
  for (const e of errors) log(`  - ${e}`);
  process.exit(1);
}

log('▶ [4/4] 書き出す');
const sortKey = (m) => [
  m.no ?? Infinity,
  FAMILY_ORDER.indexOf(m.familyId),
  m.rank ? RANKS.indexOf(m.rank) : 99,
];
const out = merged
  .sort((a, b) => {
    const ka = sortKey(a);
    const kb = sortKey(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || a.name.localeCompare(b.name, 'ja');
  })
  .map((m) => {
    const o = { no: m.no, name: m.name, familyId: m.familyId, rank: m.rank };
    if (m.size) o.initialSize = m.size;
    return o;
  });

const json = {
  note:
    '攻略サイトから集めた事実（名前・系統・ランク・初期サイズ）だけを持つ。' +
    '再生成は node tools/build-dqm4-monsters.mjs。直すときは tools/sources/dqm4/ を直す',
  collectedAt: '2026-12-03',
  sources: sources.flatMap((s) => s.url.split(' ')).filter(Boolean),
  monsters: out,
};
writeFileSync(OUT_JSON, `${JSON.stringify(json, null, 2)}\n`);

const countBy = (key) => {
  const c = new Map();
  for (const m of out) c.set(m[key], (c.get(m[key]) ?? 0) + 1);
  return c;
};
const fam = countBy('familyId');
const sizes = out.filter((m) => m.initialSize);
const report = [
  '# DQM4 モンスター一覧の収集レポート',
  '',
  '`node tools/build-dqm4-monsters.mjs` が自動で書き出す。手で直さない。',
  '',
  '## 出典',
  '',
  ...sources.map((s) => `- ${s.file}（${s.rows.length}行）: ${s.url}`),
  '',
  '## 件数',
  '',
  `- 収録 ${out.length}体（図鑑No あり ${numbered.length}体・図鑑No 不明 ${out.length - numbered.length}体）`,
  `- 図鑑No の最大は ${maxNo}。1〜${maxNo} のうち抜けている番号は ${gaps.length}件`,
  `- 系統別: ${FAMILY_ORDER.map((f) => `${FAMILY_LABEL.get(f)} ${fam.get(f) ?? 0}`).join('／')}`,
  `- 初期サイズが分かっている ${sizes.length}体（うち L ${sizes.filter((m) => m.initialSize === 'L').length}体: ${sizes
    .filter((m) => m.initialSize === 'L')
    .map((m) => m.name)
    .join('、')}）`,
  '',
  '## 出典の食い違いを決まりで解いたもの',
  '',
  ...(resolved.length ? resolved.map((r) => `- ${r}`) : ['- なし']),
  '',
  '## ランクが分からないもの',
  '',
  noRank.length ? `- ${noRank.join('、')}` : '- なし',
  '',
  '## 抜けている図鑑No',
  '',
  '図鑑No 不明のモンスターや、名前がまだ分からないモンスターが入るはずの番号。',
  '対戦ノートでは一覧に無い名前も自分で登録して使える。',
  '',
  `${gaps.join(', ')}`,
  '',
].join('\n');
writeFileSync(OUT_REPORT, report);

log(`  ${out.length}体（図鑑No あり ${numbered.length}・不明 ${out.length - numbered.length}）／抜け番号 ${gaps.length}件／食い違い解決 ${resolved.length}件`);
log('✓ 完了');
