// 画面の一部を、幅を決めた1枚の PNG にして保存する。
// 写した要素とページの CSS を SVG の foreignObject に入れて描くので、画像だけ別に作り込まなくてよい。
// スマホで保存しても PC と同じ並びになるよう、幅 1200px の紙面として描く（CSS の幅の条件もこの幅で判定される）。
const WIDTH = 1200;
const PAD = 32;
/** iOS の Safari は、canvas の面積がおよそ 1677万px を超えると空の画像になる */
const MAX_AREA = 16_000_000;

function pageCss(): string {
  return [...document.styleSheets]
    .flatMap((s) => {
      try {
        return [...s.cssRules].map((r) => r.cssText);
      } catch {
        return []; // ほかのサイトの CSS は読めない（このアプリでは使っていない）
      }
    })
    .join('\n');
}

/** 幅 WIDTH で組んだときの高さを、見えない iframe で測る */
function measure(html: string, css: string): number {
  const frame = document.createElement('iframe');
  frame.style.cssText = `position:fixed;left:-99999px;top:0;width:${WIDTH}px;height:10px;border:0`;
  document.body.append(frame);
  const doc = frame.contentDocument!;
  doc.head.append(Object.assign(doc.createElement('style'), { textContent: css }));
  doc.body.style.margin = '0';
  doc.body.innerHTML = html;
  const height = Math.ceil(doc.body.firstElementChild!.getBoundingClientRect().height);
  frame.remove();
  return height;
}

export async function saveImage(node: HTMLElement, fileName: string): Promise<void> {
  const css = pageCss();
  const body = getComputedStyle(document.body);
  const paper = document.createElement('div');
  paper.setAttribute(
    'style',
    `box-sizing:border-box;width:${WIDTH}px;padding:${PAD}px;background:#fff;color:${body.color};font-family:${body.fontFamily.replace(/"/g, "'")};font-size:16px;line-height:1.5`,
  );
  paper.append(node.cloneNode(true));
  const html = new XMLSerializer().serializeToString(paper);
  const height = measure(paper.outerHTML, css);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}"><style><![CDATA[${css}]]></style><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const scale = Math.min(2, Math.sqrt(MAX_AREA / (WIDTH * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(WIDTH * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('画像を作れませんでした');
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `${fileName.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}.png` });
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
