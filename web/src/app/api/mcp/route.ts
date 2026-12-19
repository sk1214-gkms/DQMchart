// MCP の窓口（https://…/api/mcp）。Claude などに、コネクタとしてこの URL を登録して使う。
// 1回の呼び出しごとに作って捨てる（覚えておくことが何も無いので、セッションは持たない）。
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { loadDictionary } from '@/lib/dqm4/load';
import { createDqm4Mcp } from '@/lib/dqm4/mcp';

/** 大きすぎる要求は、計算する前に断る（PT と文章だけなら数 KB に収まる） */
const MAX_BYTES = 64_000;

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  if (body.length > MAX_BYTES) return new Response('要求が大きすぎます', { status: 413 });
  const server = createDqm4Mcp(await loadDictionary(), new URL(request.url).origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(new Request(request.url, { method: 'POST', headers: request.headers, body }));
}
