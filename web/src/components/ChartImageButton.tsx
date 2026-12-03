'use client';
// チャートをPNG画像として保存するボタン。
//
// DOMをそのまま画像化するライブラリ（html-to-image など）は、React Flowが配合線を描いている
// SVGを取り込めず線が消えてしまう。そのため、ノードと線の情報から自前でSVGを組み立て、
// それをcanvasでPNGに変換している。表示中の位置や拡大率に関係なく全体が収まる。
//
// 共有した先で「何の図か」が分かるよう、上に見出し（目標・作品・配合回数）、下に凡例を入れる。
// 画面を操作するための文言（「押すと…」やボタン）は画像に入れない。
import { useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { statusBadge, statusColors } from '@/components/MonsterNode';
import type { MonsterFlowNode, MonsterNodeStatus } from '@/components/MonsterNode';
import { EDGE_COLOR } from '@/components/edgeStyle';
import { announce } from '@/lib/announce';

const PADDING = 40;
const SCALE = 2; // 文字がぼやけないように2倍で描く
const MAX_SIDE = 8000;
/**
 * canvasの面積の上限。
 * iOSのSafariには「1辺」ではなく「面積」の上限（およそ1677万px）があり、
 * 超えると中身が空の画像になる。辺だけを見ていると引っかかるので面積でも抑える。
 */
const MAX_AREA = 16_000_000;

const FONT_STACK =
  '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",Meiryo,sans-serif';

// 画像の中の文字色（CSS変数は SVG の中で解決されないため値で持つ。globals.css の --foreground / --muted / --border と同じ）
const INK = '#1b2233';
const MUTED = '#5b6478';
const LINE = '#dfe3ee';

/** ファイル名に使えない文字を置き換える */
function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'chart';
}

/** SVGに埋め込めるようにXMLの特殊文字を退避する */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** ノードの説明のうち、画面を操作するための文言（「押すと…」など）は画像に入れない */
function isOperationLine(line: string): boolean {
  return /^[▶▼]|押すと/.test(line.trim());
}

/** 文字の幅のおおよそ（全角は1文字分、半角は半分）。canvas で測れないときだけ使う */
function textWidth(text: string, size: number): number {
  return [...text].reduce((s, c) => s + (c.charCodeAt(0) < 0x100 ? size * 0.6 : size), 0);
}

/** 文字の幅を測る関数。画像と同じ字体で canvas に測らせる（見積もりだと実際の字体より狭く出て、枠からはみ出す） */
type Measure = (text: string, size: number, bold?: boolean) => number;

function createMeasure(): Measure {
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  return (text, size, bold = false) => {
    if (!ctx) return textWidth(text, size);
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT_STACK}`;
    return ctx.measureText(text).width;
  };
}

/** 幅に収まるように1文字ずつ詰めて折り返す（日本語は単語の区切りが無いので文字単位で切る） */
function wrapText(text: string, maxW: number, size: number, measure: Measure, bold = false): string[] {
  const lines: string[] = [];
  let line = '';
  for (const c of text) {
    if (line && measure(line + c, size, bold) > maxW) {
      lines.push(line);
      line = c;
    } else {
      line += c;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 書き出すノード。大きさ・位置は React Flow が測った値（見るだけの図では元のノードに入らない） */
type ExportNode = { node: MonsterFlowNode; x: number; y: number; w: number; h: number };

// ノードの中の配置（MonsterNode の余白・行の高さと同じ。py-2 / pl-4 / pr-2.5、名前 14px、説明 12px）
const PAD_TOP = 8;
const PAD_LEFT = 16;
const PAD_RIGHT = 10;
const LABEL_LINE = 19.25;
const SUB_LINE = 16.5;
const BADGE_H = 20;

/** ノード1つ分のSVG。画面上の見た目（枠＝状態＋文字のバッジ、左帯＝系統）と、折り返し方も合わせる */
function nodeToSvg({ node, x, y, w, h }: ExportNode, measure: Measure): string {
  const status = (node.data.status ?? 'none') as MonsterNodeStatus;
  const color = statusColors[status] ?? statusColors.none;
  const clipId = `clip-${node.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const innerW = w - PAD_LEFT - PAD_RIGHT;

  const sub = String(node.data.sub ?? '')
    .split('\n')
    .filter((line) => line && !isOperationLine(line));
  const badge = node.data.badge ?? statusBadge[status];
  const badgeW = Math.ceil(measure(badge, 12, true) + 8);
  const [firstSub, ...restSub] = sub;
  // 開閉ボタンの代わりに、配合でも作れることだけを情報として残す
  if (node.data.expandable && !node.data.expanded) restSub.push('（配合でも作れます）');

  const count = node.data.count !== undefined && node.data.count > 1 ? ` ×${node.data.count}` : '';
  const parts: string[] = [];

  // 名前（長ければ折り返す）
  let top = PAD_TOP;
  for (const line of wrapText(String(node.data.label ?? '') + count, innerW, 14, measure, true)) {
    parts.push(
      `<text x="${PAD_LEFT}" y="${top + 15}" font-size="14" font-weight="bold" fill="${INK}">${escapeXml(line)}</text>`,
    );
    top += LABEL_LINE;
  }

  // 状態のバッジ。最初の説明は、横に入るならバッジの横、入らなければ次の行（画面と同じ折り返し方）
  top += 4;
  parts.push(
    `<rect x="${PAD_LEFT}" y="${top}" width="${badgeW}" height="${BADGE_H}" rx="4" fill="${color.badgeBg}"/>`,
    `<text x="${PAD_LEFT + badgeW / 2}" y="${top + 14.5}" font-size="12" font-weight="bold" text-anchor="middle" fill="${color.text}">${escapeXml(badge)}</text>`,
  );
  const besideX = PAD_LEFT + badgeW + 6;
  const rows = [...restSub];
  if (firstSub && besideX + measure(firstSub, 12) <= w - PAD_RIGHT) {
    parts.push(
      `<text x="${besideX}" y="${top + 14.5}" font-size="12" fill="${MUTED}">${escapeXml(firstSub)}</text>`,
    );
  } else if (firstSub) {
    rows.unshift(firstSub);
  }
  top += BADGE_H;

  for (const row of rows) {
    top += 2;
    for (const line of wrapText(row, innerW, 12, measure)) {
      parts.push(
        `<text x="${PAD_LEFT}" y="${top + 12.5}" font-size="12" fill="${MUTED}">${escapeXml(line)}</text>`,
      );
      top += SUB_LINE;
    }
  }

  const familyBar = node.data.familyColor
    ? `<rect x="0" y="0" width="6" height="${h}" fill="${node.data.familyColor}"/>`
    : '';

  // 文字も枠の中で切る（万一入りきらなくても、隣のノードに重ならないように）
  return `<g transform="translate(${x} ${y})">
    <clipPath id="${clipId}"><rect x="0" y="0" width="${w}" height="${h}" rx="8"/></clipPath>
    <rect x="0" y="0" width="${w}" height="${h}" rx="8" fill="${color.bg}"/>
    <g clip-path="url(#${clipId})">${familyBar}${parts.join('')}</g>
    <rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="7" fill="none" stroke="${color.border}" stroke-width="2"${color.dashed ? ' stroke-dasharray="6 4"' : ''}/>
  </g>`;
}

type Bounds = { x: number; y: number; width: number; height: number };

/** 画像の上に入れる見出し（何の図か）と、下に入れる凡例 */
export type ChartImageInfo = {
  /** 例:「ダークドレアムの配合チャート」 */
  title: string;
  /** 例: ['ドラゴンクエストモンスターズ3', '配合 38回'] */
  details?: string[];
  /** 凡例に出す状態 */
  legend?: Array<{ status: MonsterNodeStatus; label: string; badge?: string }>;
};

const HEADER_H = 84;
const LEGEND_ROW_H = 30;

/** チャート全体をSVG文字列にする */
function buildSvg(
  nodes: ExportNode[],
  edgePaths: string[],
  bounds: Bounds,
  info: ChartImageInfo | undefined,
): { svg: string; width: number; height: number } {
  const measure = createMeasure();
  const legend = info?.legend ?? [];
  const headerH = info ? HEADER_H : 0;
  const legendH = legend.length ? LEGEND_ROW_H * legend.length + 8 : 0;
  // 見出しが切れないよう、図が細いときも最低限の幅を取る
  const titleW = info ? measure(info.title, 22, true) + PADDING * 2 : 0;
  const w = Math.max(bounds.width + PADDING * 2, 560, titleW);
  const h = bounds.height + PADDING * 2 + headerH + legendH;
  const left = bounds.x + bounds.width / 2 - w / 2;
  const top = bounds.y - PADDING - headerH;

  const edges = edgePaths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${EDGE_COLOR}" stroke-width="2.5" stroke-linecap="round" marker-end="url(#chart-arrow)"/>`,
    )
    .join('');

  const header = info
    ? `<text x="${left + PADDING}" y="${top + 40}" font-size="22" font-weight="bold" fill="${INK}">${escapeXml(info.title)}</text>
       <text x="${left + PADDING}" y="${top + 66}" font-size="14" fill="${MUTED}">${escapeXml((info.details ?? []).join('　／　'))}</text>
       <line x1="${left + PADDING}" y1="${top + headerH - 6}" x2="${left + w - PADDING}" y2="${top + headerH - 6}" stroke="${LINE}" stroke-width="1"/>`
    : '';

  const legendTop = bounds.y + bounds.height + PADDING;
  const legendSvg = legend
    .map((item, i) => {
      const c = statusColors[item.status];
      const badge = item.badge ?? statusBadge[item.status];
      const bw = Math.max(56, Math.ceil(measure(badge, 12, true) + 16));
      const ly = legendTop + i * LEGEND_ROW_H;
      return `<rect x="${left + PADDING}" y="${ly}" width="${bw}" height="22" rx="5" fill="${c.bg}" stroke="${c.border}" stroke-width="2"${c.dashed ? ' stroke-dasharray="6 4"' : ''}/>
        <text x="${left + PADDING + bw / 2}" y="${ly + 15.5}" font-size="12" font-weight="bold" text-anchor="middle" fill="${c.text}">${escapeXml(badge)}</text>
        <text x="${left + PADDING + bw + 10}" y="${ly + 15.5}" font-size="13" fill="${INK}">${escapeXml(item.label)}</text>`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left} ${top} ${w} ${h}" font-family='${FONT_STACK}'>
    <defs>
      <marker id="chart-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="${EDGE_COLOR}"/>
      </marker>
    </defs>
    <rect x="${left}" y="${top}" width="${w}" height="${h}" fill="#ffffff"/>
    ${header}
    ${edges}
    ${nodes.map((n) => nodeToSvg(n, measure)).join('')}
    ${legendSvg}
  </svg>`;
  return { svg, width: w, height: h };
}

/**
 * SVG文字列をPNGのBlobに変換する。
 * data URLで受け取ると巨大な文字列（大きいチャートだと100MB超）になり、
 * スマホではタブごと落ちて画面が初期状態に戻ってしまうのでBlobで扱う。
 */
async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('SVGの読み込みに失敗しました'));
    image.src = url;
  });

  // 上限に当たっても縦横比が崩れないよう、倍率を一括で決める
  const scale = Math.min(
    SCALE,
    MAX_SIDE / width,
    MAX_SIDE / height,
    Math.sqrt(MAX_AREA / (width * height)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvasを準備できませんでした');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) throw new Error('画像を作れませんでした');
  return blob;
}

/**
 * 画像を端末に渡す。
 * スマホでは `<a download>` が効かず、data URLやblob URLへ画面遷移してしまうことがある。
 * そうなると選択状態が消えて初期画面に戻るので、まず共有シート（写真に保存できる）を使う。
 */
async function deliver(blob: Blob, fileName: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[] }) => Promise<void>;
  };
  // パソコンでは download が確実に動くので、共有シートはスマホ・タブレットだけで使う
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  if (mobile && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return 'shared';
    } catch (e) {
      // 利用者が共有をやめた場合はそのまま終わる（失敗扱いにしない）
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // 共有できなかったときはダウンロードに切り替える
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = fileName;
  link.href = url;
  link.rel = 'noopener';
  // 一部のブラウザは画面に無いリンクのclickを無視するので、いったん挿す
  document.body.appendChild(link);
  link.click();
  link.remove();
  // すぐ消すと保存が始まらない端末があるため、少し待ってから解放する
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

export function ChartImageButton({
  fileName,
  info,
}: {
  fileName: string;
  /** 画像の上に入れる見出しと凡例。共有した先で「何の図か」が分かるようにする */
  info?: ChartImageInfo;
}) {
  // フックのgetNodesBoundsを使う（描画後の実寸を反映した範囲が得られる）
  const { getNodes, getNodesBounds, getInternalNode } = useReactFlow<MonsterFlowNode>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const nodes = getNodes();
    if (nodes.length === 0) return;

    setBusy(true);
    setError('');
    try {
      // 線の形はReact Flowが計算済みなので、描かれているパスをそのまま使う
      const edgePaths = Array.from(
        document.querySelectorAll<SVGPathElement>('.react-flow__edge-path'),
      )
        .map((p) => p.getAttribute('d') ?? '')
        .filter(Boolean);

      const bounds = getNodesBounds(nodes);
      const exportNodes: ExportNode[] = nodes.map((node) => {
        const internal = getInternalNode(node.id);
        return {
          node,
          x: internal?.internals.positionAbsolute.x ?? node.position.x,
          y: internal?.internals.positionAbsolute.y ?? node.position.y,
          w: internal?.measured.width ?? node.measured?.width ?? 192,
          h: internal?.measured.height ?? node.measured?.height ?? 72,
        };
      });
      const { svg, width, height } = buildSvg(exportNodes, edgePaths, bounds, info);
      const blob = await svgToPng(svg, width, height);
      const result = await deliver(blob, `${safeFileName(fileName)}.png`);
      if (result === 'downloaded') announce('画像を保存しました');
    } catch {
      const message = '画像を保存できませんでした。もう一度「画像として保存」を押してください。';
      setError(message);
      announce(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={save} disabled={busy} className="btn btn-outline text-sm">
        {busy ? '書き出し中…' : '画像として保存'}
      </button>
      {error && <span className="text-xs text-[var(--status-ng)]">{error}</span>}
    </div>
  );
}
