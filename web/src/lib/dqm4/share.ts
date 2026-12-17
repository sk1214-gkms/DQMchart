// 構築シートの共有リンク: PT とシートの文章を縮めて、URL の # のうしろに入れる。
// # のうしろはサーバーに送られないので、どこにも保存されない。読むときは parseBuild を通し、知らない名前や壊れた値は捨てる。
import { parseBuild } from './build';
import type { BuildState } from './build';
import type { Dq4Dictionary } from './dictionary';

const toUrl = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromUrl = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array, BufferSource>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeShare({ members, sheet }: Pick<BuildState, 'members' | 'sheet'>): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ members, sheet }));
  return toUrl(await pipe(json, new CompressionStream('deflate-raw')));
}

/** 読めない文字列なら null */
export async function decodeShare(text: string, dict: Dq4Dictionary): Promise<BuildState | null> {
  try {
    const bytes = await pipe(fromUrl(text), new DecompressionStream('deflate-raw'));
    const state = parseBuild(new TextDecoder().decode(bytes), dict);
    return state.members.length > 0 ? state : null;
  } catch {
    return null;
  }
}
