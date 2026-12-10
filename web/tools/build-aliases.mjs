// 作品をまたいだ「同じモンスターの別表記」をまとめる対応表を作る。
//
// 使い方:  node tools/build-aliases.mjs
// 入力:    src/data/titles/*.json, src/data/dqm4-monsters.json
//          tools/sources/aliases/readings.json（漢字の読み。python tools/make-name-readings.py で作る）
//          tools/sources/aliases/judgments.csv（人の判定。このスクリプトが候補を足し、人が「判定」列を埋める）
// 出力:    src/data/monster-aliases.json（まとめた結果）
//          tools/sources/aliases/judgments.csv（判定・見立て・メモは残したまま、候補と履歴の列を更新）
//          docs/名前の対応表レポート.md
//
// まとめ方:
// - 自動: 「・」の有無・ひらがなカタカナ・全角半角だけが違う名前は、同じ作品に並んで出ていなければまとめる
// - 候補: 読みが同じ（漢字とかな）か、名前がよく似ている組を judgments.csv に出す。
//         「判定」が「同じ」の組だけまとめる。「別」は候補に二度と出さない。空欄は未判定
// - 同じ作品に両方出ている名前は別のモンスター（ゲームの中で並んでいる）なので、候補にもしない
// - まとめた組の代表名は、いちばん新しい作品での書き方
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '..', 'src', 'data');
const SRC = join(here, 'sources', 'aliases');
const READINGS = join(SRC, 'readings.json');
const JUDGMENTS = join(SRC, 'judgments.csv');
const OUT_JSON = join(DATA, 'monster-aliases.json');
const OUT_REPORT = join(here, '..', 'docs', '名前の対応表レポート.md');

const log = (s) => process.stderr.write(`${s}\n`);

// 発売順（日本語版 Wikipedia「ドラゴンクエストモンスターズ」で確認）。履歴はこの順に並べる
const TITLES = [
  ['dqmj1', 'J1'],
  ['dqmj2', 'J2'],
  ['dqmj2p', 'J2P'],
  ['terry3d', 'テリ3D'],
  ['iruruka3ds', 'イル3DS'],
  ['dqmj3', 'J3'],
  ['dqmj3p', 'J3P'],
  ['terrysp', 'テリSP'],
  ['iruruka', 'イルSP'],
  ['dqm3', 'M3'],
  ['dqm4', 'M4'],
];
const TITLE_INDEX = new Map(TITLES.map(([id], i) => [id, i]));
const FAMILY_LABEL = {
  slime: 'スライム',
  dragon: 'ドラゴン',
  nature: '自然',
  beast: '魔獣',
  material: '物質',
  demon: '悪魔',
  zombie: 'ゾンビ',
  unknown: '？？？',
  break: '凶', // ジョーカー3系の凶モンスター
};
const SIMILAR_MIN = 0.6; // 似ている候補にする下限（共通する連続文字数 ÷ 長いほうの文字数）
const JUDGE = new Set(['同じ', '別', '']);
const COLUMNS = ['判定', '名前A', '名前B', '種類', 'Aの履歴', 'Bの履歴', 'Claudeの見立て', 'メモ'];

// ---------- 入力 ----------

/** 名前 → { titles: Set<作品id>, byTitle: Map<作品id, {family, rank}> } */
function loadNames() {
  const names = new Map();
  const add = (titleId, m) => {
    if (!names.has(m.name)) names.set(m.name, { titles: new Set(), byTitle: new Map() });
    const e = names.get(m.name);
    e.titles.add(titleId);
    e.byTitle.set(titleId, { family: m.familyId, rank: m.rank });
  };
  for (const f of readdirSync(join(DATA, 'titles'))) {
    const t = JSON.parse(readFileSync(join(DATA, 'titles', f), 'utf8'));
    if (!TITLE_INDEX.has(t.id)) throw new Error(`発売順に無い作品: ${t.id}（TITLES に足す）`);
    t.monsters.forEach((m) => add(t.id, m));
  }
  JSON.parse(readFileSync(join(DATA, 'dqm4-monsters.json'), 'utf8')).monsters.forEach((m) => add('dqm4', m));
  return names;
}

// 最小限の CSV（Excel で開けるよう BOM 付き。値にカンマ・改行・引用符があれば引用符で囲む）
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim()));
}
const csvCell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

function loadJudgments() {
  if (!existsSync(JUDGMENTS)) return [];
  const [header, ...rows] = parseCsv(readFileSync(JUDGMENTS, 'utf8'));
  const col = Object.fromEntries(COLUMNS.map((c) => [c, header.indexOf(c)]));
  for (const c of ['判定', '名前A', '名前B']) if (col[c] < 0) throw new Error(`judgments.csv に「${c}」列がありません`);
  return rows.map((r, i) => {
    const get = (c) => (col[c] >= 0 ? (r[col[c]] ?? '').trim() : '');
    const j = {
      judge: get('判定'),
      a: get('名前A'),
      b: get('名前B'),
      kind: get('種類'),
      hint: get('Claudeの見立て'),
      memo: get('メモ'),
    };
    if (!JUDGE.has(j.judge)) throw new Error(`judgments.csv ${i + 2}行目: 判定は「同じ」「別」か空欄: ${j.judge}`);
    return j;
  });
}

// ---------- 正規化 ----------

const toKatakana = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
/** 全角英数記号だけを半角にする（NFKC はローマ数字Ⅲを III にして「プチットⅠ・Ⅱ」と衝突させるので使わない） */
const halfWidth = (s) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ');
/** 長音の代わりに入りがちな横線（ムド―） */
const DASHES = /[―‐－—–]/g;
/** 表記だけの違い（全角半角・ひらがなカタカナ・中黒・空白・長音の横線）を消す */
const notationKey = (name) => toKatakana(halfWidth(name)).replace(DASHES, 'ー').replace(/[・･&＆\s]/g, '');
/** 誤記らしい書き方。代表名に選ばない
 *  - カタカナ語の中にひらがなが1字だけ混じる（魔導鬼べドラー）
 *  - 長音「ー」の代わりに横線（ムド―） */
const looksMistyped = (name) =>
  new RegExp(DASHES.source).test(name) ||
  [...name].some((c, i, a) => {
    if (!/[ぁ-ゖ]/.test(c) || c === 'の') return false; // 「ランプの魔王」の「の」は正しい
    const around = [a[i - 1] ?? '', a[i + 1] ?? ''];
    return around.every((x) => !/[ぁ-ゖ]/.test(x)) && around.some((x) => /[ァ-ヺ]/.test(x));
  });

/** 共通する最長の連続文字数 */
function longestCommon(a, b) {
  let best = 0;
  const dp = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : 0;
      if (dp[j] > best) best = dp[j];
      prev = tmp;
    }
  }
  return best;
}

// ---------- 組み立て ----------

class Groups {
  constructor(names) {
    this.parent = new Map([...names.keys()].map((n) => [n, n]));
  }
  find(n) {
    let p = this.parent.get(n);
    if (p === undefined) return undefined;
    while (p !== this.parent.get(p)) p = this.parent.get(p);
    this.parent.set(n, p);
    return p;
  }
  union(a, b) {
    this.parent.set(this.find(a), this.find(b));
  }
  members() {
    const m = new Map();
    for (const n of this.parent.keys()) {
      const r = this.find(n);
      if (!m.has(r)) m.set(r, []);
      m.get(r).push(n);
    }
    return [...m.values()];
  }
}

function main() {
  const names = loadNames();
  const readings = existsSync(READINGS) ? JSON.parse(readFileSync(READINGS, 'utf8')) : {};
  const missingReadings = [...names.keys()].filter((n) => /[一-鿿々]/.test(n) && !readings[n]);
  if (missingReadings.length) log(`読みの無い漢字名 ${missingReadings.length} 件（make-name-readings.py を再実行）: ${missingReadings.slice(0, 5).join(' ')}`);
  const readingKey = (name) => notationKey(readings[name] ?? name);
  const titlesOf = (members) => new Set(members.flatMap((n) => [...names.get(n).titles]));
  const disjoint = (A, B) => ![...A].some((t) => B.has(t));

  const groups = new Groups(names);
  const problems = [];

  // 1. 表記だけ違う名前を自動でまとめる
  const byNotation = new Map();
  for (const n of names.keys()) {
    const k = notationKey(n);
    if (!byNotation.has(k)) byNotation.set(k, []);
    byNotation.get(k).push(n);
  }
  let autoPairs = 0;
  for (const list of byNotation.values()) {
    for (let i = 1; i < list.length; i++) {
      const A = titlesOf(groups.members().find((g) => g.includes(list[0])));
      if (!disjoint(A, names.get(list[i]).titles)) {
        problems.push(`表記だけ違う「${list[0]}」と「${list[i]}」が同じ作品に並んで出ている（データの重複かもしれない）`);
        continue;
      }
      groups.union(list[i], list[0]);
      autoPairs++;
    }
  }

  // 2. 人の判定を当てる
  const judgments = loadJudgments();
  const decided = new Map(); // "A\tB"（グループの代表で並べ替え） → 判定
  for (const j of judgments) {
    for (const n of [j.a, j.b]) if (!names.has(n)) problems.push(`judgments.csv の「${n}」がどの作品のデータにも無い（名前が変わった？）`);
    if (!names.has(j.a) || !names.has(j.b) || !j.judge) continue;
    if (j.judge === '同じ') {
      const ga = groups.members().find((g) => g.includes(j.a));
      const gb = groups.members().find((g) => g.includes(j.b));
      if (ga === gb) continue;
      if (!disjoint(titlesOf(ga), titlesOf(gb))) {
        problems.push(`「${j.a}」と「${j.b}」は「同じ」と判定されたが、同じ作品に並んで出ている。まとめなかった`);
        continue;
      }
      groups.union(j.a, j.b);
    }
  }
  for (const n of names.keys()) if (looksMistyped(n)) problems.push(`「${n}」は誤記らしい書き方（ひらがな混じり・長音の代わりの横線）。元データを直すか確認`);
  const pairKey = (a, b) => [groups.find(a), groups.find(b)].sort().join('\t');
  for (const j of judgments) if (j.judge === '別' && names.has(j.a) && names.has(j.b)) decided.set(pairKey(j.a, j.b), '別');

  // 3. まとまったグループごとに代表名・履歴を作る
  const latestTitle = (n) => Math.max(...[...names.get(n).titles].map((t) => TITLE_INDEX.get(t)));
  const unit = (members) => {
    const sorted = [...members].sort(
      (a, b) => looksMistyped(a) - looksMistyped(b) || latestTitle(b) - latestTitle(a) || a.localeCompare(b, 'ja'),
    );
    return { name: sorted[0], variants: sorted.slice(1), members, titles: titlesOf(members) };
  };
  const units = groups.members().map(unit);
  const unitOf = new Map(units.flatMap((u) => u.members.map((n) => [n, u])));

  /** 「J1〜J2P 自然A／テリ3D〜M3 ドラゴンC」の形。範囲は続けて登場した作品だけ（間に出ていない作品があれば切る） */
  const history = (u) => {
    const seq = [];
    TITLES.forEach(([tid, label], i) => {
      const n = u.members.find((m) => names.get(m).titles.has(tid));
      if (!n) return;
      const v = names.get(n).byTitle.get(tid);
      const value = `${FAMILY_LABEL[v.family] ?? v.family}${v.rank ?? '?'}`;
      const last = seq.at(-1);
      if (last && last.value === value && last.toIndex === i - 1) {
        last.to = label;
        last.toIndex = i;
      } else seq.push({ from: label, to: label, toIndex: i, value });
    });
    return seq.map((s) => `${s.from === s.to ? s.from : `${s.from}〜${s.to}`} ${s.value}`).join('／');
  };

  // 4. 候補を探す（同じ作品に並んでいない・まだまとまっていない・「別」と判定されていない組）
  const candidates = [];
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const A = units[i];
      const B = units[j];
      if (!disjoint(A.titles, B.titles)) continue;
      const ka = A.members.map(readingKey);
      const kb = B.members.map(readingKey);
      let kind = null;
      let score = 0;
      if (ka.some((k) => kb.includes(k))) {
        kind = '読みが同じ';
        score = 2;
      } else {
        for (const x of ka)
          for (const y of kb) {
            const s = longestCommon(x, y) / Math.max(x.length, y.length);
            if (s > score) score = s;
          }
        if (score >= SIMILAR_MIN) kind = '似ている';
      }
      if (!kind) continue;
      if (decided.get(pairKey(A.name, B.name)) === '別') continue;
      candidates.push({ A, B, kind, score });
    }
  }
  candidates.sort((x, y) => y.score - x.score || x.A.name.localeCompare(y.A.name, 'ja'));

  // 5. judgments.csv を書き直す（判定済みの行は残し、未判定の候補を足す。見立て・メモは引き継ぐ）
  const prior = new Map(judgments.filter((j) => names.has(j.a) && names.has(j.b)).map((j) => [pairKey(j.a, j.b), j]));
  const rows = [];
  // 判定済みの行は名前の組そのもので重複を見る（まとめた後の組で見ると、同じ組に入る「同じ」判定が消える）。
  // データから消えた名前の行も、人の判断なので捨てずに残す（要確認に出る）
  const judgedPairs = new Set();
  const historyOf = (n) => (names.has(n) ? history(unitOf.get(n)) : '（どの作品のデータにも無い名前）');
  for (const j of judgments) {
    if (!j.judge) continue;
    const raw = [j.a, j.b].sort().join('\t');
    if (judgedPairs.has(raw)) continue;
    judgedPairs.add(raw);
    rows.push([j.judge, j.a, j.b, j.kind || '手で追加', historyOf(j.a), historyOf(j.b), j.hint, j.memo]); // 人が足した行は種類が空
  }
  for (const c of candidates) {
    const p = prior.get(pairKey(c.A.name, c.B.name));
    rows.push(['', c.A.name, c.B.name, c.kind, history(c.A), history(c.B), p?.hint ?? '', p?.memo ?? '']);
  }
  // 判定が空でもう候補でない行（別経路でまとまった・「別」と判定された）は捨てる
  writeFileSync(JUDGMENTS, toCsv([COLUMNS, ...rows]));

  // 6. 対応表
  const merged = units.filter((u) => u.variants.length).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  writeFileSync(
    OUT_JSON,
    JSON.stringify(
      {
        note: '作品によって書き方が違う同じモンスターの対応表。name はいちばん新しい作品での書き方。再生成は node tools/build-aliases.mjs、判定は tools/sources/aliases/judgments.csv',
        groups: merged.map((u) => ({ name: u.name, variants: u.variants })),
      },
      null,
      1,
    ) + '\n',
  );

  // 7. レポート
  const undecided = rows.filter((r) => !r[0]);
  const report = [
    '# 名前の対応表レポート',
    '',
    '`node tools/build-aliases.mjs` が自動で書き出す。手で直さない。判定は `tools/sources/aliases/judgments.csv` の「判定」列に「同じ」か「別」を書く。',
    '',
    '## 件数',
    '',
    `- 元の名前: ${names.size} 個（${TITLES.length} 作品）`,
    `- 表記だけの違いで自動でまとめた: ${autoPairs} 組`,
    `- 判定で「同じ」: ${judgments.filter((j) => j.judge === '同じ').length} 組／「別」: ${judgments.filter((j) => j.judge === '別').length} 組`,
    `- まとめた結果のモンスター数: ${units.length} 体（まとめた組 ${merged.length}）`,
    `- 未判定の候補: ${undecided.length} 組（読みが同じ ${undecided.filter((r) => r[3] === '読みが同じ').length}／似ている ${undecided.filter((r) => r[3] === '似ている').length}）`,
    '',
    '## 要確認',
    '',
    ...(problems.length ? problems.map((p) => `- ${p}`) : ['- なし']),
    '',
    '## 自動でまとめたもの',
    '',
    ...merged
      .filter((u) => u.members.every((n, _, a) => notationKey(n) === notationKey(a[0])))
      .map((u) => `- ${u.name} ← ${u.variants.join('、')}`),
    '',
  ].join('\n');
  writeFileSync(OUT_REPORT, report);

  log(`元の名前 ${names.size} → ${units.length} 体（自動 ${autoPairs} 組）。未判定の候補 ${undecided.length} 組。要確認 ${problems.length} 件`);
}

main();
