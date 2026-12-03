// アプリを実際のブラウザで開いて、各タイトルでチャートが出るかを確認する。
//
// 使い方:
//   npm run dev        （別のターミナルで起動しておく）
//   npm run verify
//   node tools/verify-app.mjs http://localhost:3100   （調べる先を引数で変える。環境変数 BASE でもよい）
//
// Playwrightのブラウザは社内プロキシの証明書で落とせないので、
// Windowsに入っているEdgeを channel: 'msedge' で使う。
import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

// 作品は表示名ではなく id で選ぶ（ヘッダーの切替は「DQM3」のような短い名前を出すため）
const TITLES_DIR = new URL('../src/data/titles/', import.meta.url);
const TITLE_IDS = Object.fromEntries(
  readdirSync(TITLES_DIR).map((f) => [JSON.parse(readFileSync(new URL(f, TITLES_DIR), 'utf8')).name, f.replace('.json', '')]),
);

const BASE = process.argv[2] ?? process.env.BASE ?? 'http://localhost:3000';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

/** タイトルと目標を選び、結果が出るまでの時間と表示内容を返す */
async function chart(title, monster) {
  await page.goto(`${BASE}/auto`, { waitUntil: 'networkidle' });
  const selects = page.locator('select');
  await page.locator('select[aria-label="対象タイトル"]').selectOption(TITLE_IDS[title]);
  await page.waitForTimeout(250);

  let target = null;
  const n = await selects.count();
  for (let i = 0; i < n; i++) {
    // 目標の選択欄（空の選択肢「一覧から選ぶ」を持つ select）
    if ((await selects.nth(i).innerHTML()).includes('一覧から選ぶ')) {
      target = selects.nth(i);
      break;
    }
  }
  if (!target) return { why: '目標モンスターの選択欄が見つからない' };
  // 一覧の select は、入力欄の横の「一覧」ボタン（aria-controls で一覧の欄を指す）を押すと出る
  if (!(await target.isVisible())) {
    const panelId = await target.evaluate((el) => el.closest('[id$="-panel"]')?.id ?? '');
    if (panelId) await page.locator(`[aria-controls="${panelId}"]`).click();
  }

  const options = await target.locator('option').allTextContents();
  const hit = options.find((o) => o.startsWith(`${monster}（`));
  if (!hit) return { why: `${monster} が選択肢に無い` };

  const started = Date.now();
  await target.selectOption({ label: hit });
  // 結果の見出しか、手順を出せなかったときの文が出るまで待つ
  // （以前は本文の長さで見ていたが、一覧の select がたたまれて本文が短くなり、毎回時間切れまで待っていた）
  const done = await page
    .waitForFunction(
      () =>
        Boolean(document.getElementById('result-heading')) ||
        /見つかりませんでした|入手することができません|たどり着けない/.test(document.body.innerText),
      null,
      { timeout: 60000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!done) return { why: '60秒待っても結果が出ない' };
  await page.waitForTimeout(300);
  const text = await page.evaluate(() => {
    const el = document.querySelector('.card + div, p.rounded-lg');
    return (el?.innerText ?? document.body.innerText).slice(0, 160).replace(/\n/g, ' ');
  });
  return { ms: Date.now() - started, text };
}

// 各タイトルで、そのタイトルに実在する終着点あたりのモンスターを1体
const cases = [
  ['ジョーカー1', 'ラプソーン'],
  ['ジョーカー2', '竜神王'],
  ['ジョーカー2プロ', '神鳥レティス'],
  ['テリワン3D', 'ダークドレアム'],
  ['イルルカ3DS', 'メタルゴッデス'],
  ['ジョーカー3', 'エスターク'],
  ['ジョーカー3プロ', 'マスタードラゴン'],
  ['テリワンSP', '大魔王マデュラージャ'],
  ['イルルカSP', 'マジェスドレアム'],
  ['ドラゴンクエストモンスターズ3', 'ダークドレアム'],
];

let failed = 0;
for (const [title, monster] of cases) {
  const r = await chart(title, monster);
  if (r.why) {
    console.log(`✗ ${title} / ${monster}: ${r.why}`);
    failed += 1;
    continue;
  }
  console.log(`✓ ${title.padEnd(22)} ${monster.padEnd(20)} ${String(r.ms).padStart(5)}ms  ${r.text}`);
}

console.log(`\nコンソールエラー: ${errors.length ? errors.slice(0, 5).join(' | ') : 'なし'}`);
await browser.close();
if (failed || errors.length) process.exit(1);
