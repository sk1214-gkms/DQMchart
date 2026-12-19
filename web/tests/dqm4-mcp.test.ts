// AI から呼ぶ窓口（MCP）を、本物のクライアントとつないで確かめる
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { loadDictionary } from '@/lib/dqm4/load';
import { createDqm4Mcp } from '@/lib/dqm4/mcp';
import { decodeShare } from '@/lib/dqm4/share';

const dict = await loadDictionary();
const [a, b] = InMemoryTransport.createLinkedPair();
await createDqm4Mcp(dict, 'https://example.com').connect(a);
const client = new Client({ name: 'test', version: '1' });
await client.connect(b);

async function call(name: string, args: object): Promise<{ text: string; error: boolean }> {
  const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
  return { text: (r.content as { text: string }[])[0].text, error: Boolean(r.isError) };
}

const keiron = {
  monster: 'ケイローン',
  size: 'L',
  raise_main: 'attack',
  raise_sub: 'hp',
  nature: 'らくてんか',
  skills: ['剣聖', '攻撃力アップ4', '攻撃力アップ3'],
  accessory: { kind: 'crown', stats: ['attack'], traits: ['消費MPせつやく', '休みガード小'] },
};
const wata = { monster: 'わたぼう', size: 'S', raise_main: 'speed', raise_sub: 'hp', nature: 'ちょとつもうしん', skills: ['すばやさアップ4'] };

describe('MCP の窓口', () => {
  it('道具は読み取りだけで、使い方と仕様を最初に渡す', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['evaluate_party', 'find_monsters', 'find_skills', 'get_details', 'make_sheet_link', 'search']);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    expect(client.getInstructions()).toContain('まだ確かめられていないこと');
  });

  it('ひらがなでも探せて、1件の中身が見られる', async () => {
    expect((await call('search', { query: 'しんがんたぬき' })).text).toContain('モンスター「心眼たぬき」');
    const m = (await call('get_details', { kind: 'monster', name: 'ケイローン' })).text;
    for (const part of ['全体攻撃［Lv.60（L）］', '耐性L: ', '休み100', '配合（']) expect(m).toContain(part);
    expect((await call('get_details', { kind: 'skill', name: '剣聖' })).text).toContain('150pt グランドネビュラ（MP40');
    expect((await call('get_details', { kind: 'trait', name: '心眼' })).text).toContain('L のときだけ使える: 心眼たぬき');
    expect((await call('get_details', { kind: 'move', name: '必中拳' })).text).toContain('護身術 30pt');
  });

  it('名前が違うときは、近い名前を返す', async () => {
    const r = await call('get_details', { kind: 'monster', name: 'ダークドレ' });
    expect(r.error).toBe(true);
    expect(r.text).toContain('ダークドレアム');
  });

  it('条件で絞り、同じ育て方の能力で並べる', async () => {
    const r = await call('find_monsters', { size: 'L', traits: ['全体攻撃'], min_actions: 2, min_resist: { 休み: 100 }, raise_main: 'attack', nature: 'ちょとつもうしん', skills: ['攻撃力アップ4'], sort: 'attack', limit: 3 });
    expect(r.text.split('\n')[3]).toMatch(/^ケイローン（X・物質系・2～3回行動）/);
    expect((await call('find_monsters', { size: 'S', min_resist: { 休み: 150 } })).text).toContain('条件に合うモンスターはいません');
  });

  it('使った条件を先頭に書き、抜けた条件が見て分かる', async () => {
    const base = { size: 'L', min_actions: 2, raise_main: 'attack', raise_sub: 'speed', skills: ['攻撃力アップ4', 'すばやさアップ4'], limit: 1 };
    const all = (await call('find_monsters', { ...base, min_resist: { 休み: 100 } })).text.split('\n');
    expect(all[0]).toBe('使った条件: L / 必ず2回以上行動 / 休み耐性100以上');
    expect(all[1]).toBe('育て方: 性格 まじめ / 系統 攻撃→素早さ / スキル 攻撃力アップ4・すばやさアップ4 / アクセサリーなし');
    expect(all[3]).toMatch(/^竜神王/);
    const loose = (await call('find_monsters', base)).text.split('\n');
    expect(loose[0]).toContain('耐性の指定なし');
    expect(loose[3]).toMatch(/^大魔王ウルノーガ/);
  });

  it('知らない引数は、黙って捨てずにエラーにする', async () => {
    const r = await call('find_monsters', { size: 'L', resist: { 休み: 100 } });
    expect(r.error).toBe(true);
    expect(r.text).toContain('resist');
  });

  it('能力・耐性・行動順を、アプリと同じ値で返す', async () => {
    const r = await call('evaluate_party', { members: [keiron, wata], rivals: [{ name: 'ドレアム', speed: 776 }] });
    for (const part of ['攻撃1152', '休み110', '速い順: わたぼう 1015 ＞ ケイローン 364', 'わたぼうが相手「ドレアム」(776)より先: 100.0%']) expect(r.text).toContain(part);
  });

  it('アクセサリーの強化は特性の数と別に決められ、上がる量はコナモノのステータス計算と同じ', async () => {
    const speedOf = async (accessory: object) => {
      const r = await call('evaluate_party', { members: [{ ...wata, accessory }] });
      return Number(/素早さ(\d+)/.exec(r.text)![1]);
    };
    const bare = Number(/素早さ(\d+)/.exec((await call('evaluate_party', { members: [wata] })).text)![1]);
    // 素早さ1つ: ゆびわ 10・25・40、かんむり 50・75・100。2つ: ゆびわ 5・15・25。万能のゆびわ: 5・10・15
    expect(await speedOf({ kind: 'ring', stats: ['speed'] })).toBe(bare + 10);
    expect(await speedOf({ kind: 'ring', stats: ['speed'], level: 2 })).toBe(bare + 40);
    expect(await speedOf({ kind: 'ring', stats: ['hp', 'speed'], level: 1 })).toBe(bare + 15);
    expect(await speedOf({ kind: 'ring', stats: ['hp', 'mp', 'attack', 'defense', 'speed', 'wisdom'], level: 2 })).toBe(bare + 15);
    expect(await speedOf({ kind: 'crown', stats: ['speed'], level: 2 })).toBe(bare + 100);
    expect(await speedOf({ kind: 'crown', stats: ['speed'], traits: ['休みガード小'] })).toBe(bare + 75);
    const r = await call('evaluate_party', { members: [{ ...wata, accessory: { kind: 'neck', stats: ['speed'], level: 2 } }] });
    expect(r.text).toContain('アクセサリー: 素早さの首かざり＋＋（特性なし）');
  });

  it('魔犬レオパルドの素早さ特化は、実測どおりかんむり2段階で1280になる', async () => {
    const leopard = { monster: '魔犬レオパルド', size: 'S', raise_main: 'speed', nature: 'ちょとつもうしん', skills: ['天舞', 'すばやさアップ4', 'すばやさアップ3'] };
    const speed = async (accessory: object) => Number(/素早さ(\d+)/.exec((await call('evaluate_party', { members: [{ ...leopard, accessory }] })).text)![1]);
    expect(await speed({ kind: 'crown', stats: ['speed'], level: 2 })).toBe(1280);
    expect(await speed({ kind: 'ring', stats: ['speed'] })).toBe(1190);
  });

  it('枠あふれ・重なり・付けられない特性は、理由を返す', async () => {
    expect((await call('evaluate_party', { members: [{ ...wata, accessory: { kind: 'ring', stats: ['speed'], traits: ['休みガード小'] } }] })).text).toContain('かんむりだけ');
    expect((await call('evaluate_party', { members: [{ ...wata, accessory: { kind: 'crown', stats: ['speed'], level: 1, traits: ['休みガード小', '消費MPせつやく'] } }] })).text).toContain('強化の回数');
    expect((await call('evaluate_party', { members: [keiron, { monster: 'ダークドレアム', size: 'L' }, wata] })).text).toContain('枠が足りません');
    expect((await call('evaluate_party', { members: [wata, wata] })).text).toContain('同じモンスターは1体まで');
    expect((await call('evaluate_party', { members: [{ ...wata, accessory: { kind: 'crown', stats: ['hp'], traits: ['心眼'] } }] })).text).toContain('アクセサリーに付けられません');
    expect((await call('evaluate_party', { members: [{ ...wata, accessory: { kind: 'crown', stats: ['hp', 'mp', 'speed'], traits: [] } }] })).text).toContain('1つ・2つ・6つ');
  });

  it('作ったリンクは、構築シートで同じPTとして開ける', async () => {
    const r = await call('make_sheet_link', { members: [keiron, { ...wata, role: '身代わり' }], title: '起きて殴る', plans: [{ foe: 'A型', plan: '身代わり' }] });
    expect(r.text).toMatch(/^https:\/\/example\.com\/dqm4\/sheet#s=/);
    const back = await decodeShare(r.text.split('#s=')[1], dict);
    expect(back?.members.map((m) => m.monster)).toEqual(['ケイローン', 'わたぼう']);
    expect(back?.members[0].acc?.traits).toEqual(['消費MPせつやく', '休みガード小']);
    expect(back?.sheet?.title).toBe('起きて殴る');
  });

  it('系統の提案は、両親と祖父母の4枠ごとに、作れる組み方で出す', async () => {
    const r = (await call('evaluate_party', { members: [{ monster: 'しんりゅう', size: 'S', raise_main: 'hp' }] })).text;
    // 親のスライム系は「スライム系 × 何か」で作る。祖父母の空きは、本人側と相手側に1つずつ
    expect(r).toContain('両親: しんりゅう（ドラゴン系） × スライム系のモンスター');
    expect(r).toContain('祖父母: しんりゅう側 = しんりゅう・ゾンビ系／スライム系側 = スライム系・？？？系');
    expect(r).toContain('HP1728');
    // 4体配合のレシピのまま作った1体目は、補足として別の数字を出す
    expect(r).toMatch(/補足: レシピ（スノードラゴン × グレイナル と 竜神王 × ほうおう）から直接作った1体目なら → 能力: HP1641/);
  });

  it('レシピから直接作るほうが上がるモンスターは、そちらを出す', async () => {
    const r = (await call('evaluate_party', { members: [{ monster: '聖鳥エルロ', size: 'S', raise_main: 'speed' }] })).text;
    expect(r).toContain('両親: 神獣カシャル（自然系） × にじくじゃく（自然系）（レシピのとおり）');
    expect(r).toContain('祖父母: 神獣カシャル側 = 神獣カシャル・スライム系／にじくじゃく側 = にじくじゃく・スライム系');
    expect(r).toMatch(/作り直す形（聖鳥エルロ × もう1体）だと → 能力: .*素早さ671/);
  });

  it('実際の親・祖父母を指定して計算でき、作れないつながりは注意を出す', async () => {
    const skuldon = { monster: 'スカルドン', size: 'L', nature: 'がんばりや', skills: ['HPアップ3', 'HPアップ4'] };
    const mine = await call('evaluate_party', {
      members: [{ ...skuldon, lineage: { parents: ['スカルドン', 'はくりゅうおう'], grands: ['スカルドン', 'メタルキング', 'はくりゅうおう', 'ぴぴぼう'] } }],
    });
    expect(mine.text).toContain('HP2140');
    expect(mine.text).toContain('系統（指定した系図）: 両親 = スカルドン（ゾンビ系） × はくりゅうおう（ドラゴン系）');
    expect(mine.text).not.toContain('注意');
    const bad = await call('evaluate_party', {
      members: [{ monster: 'しんりゅう', size: 'S', lineage: { parents: ['しんりゅう', 'スライム系'], grands: ['しんりゅう', 'スライム', '？？？系', 'ゾンビ'] } }],
    });
    expect(bad.text).toContain('注意: 親2「スライム系」は、「？？？系 × ゾンビ系」からは作れない');
    expect((await call('evaluate_party', { members: [{ ...skuldon, lineage: { parents: ['スカルドソ', null], grands: [null, null, null, null] } }] })).error).toBe(true);
    // 指定した系図は、構築シートのリンクにも残る
    const link = (await call('make_sheet_link', { members: [{ ...skuldon, lineage: { parents: ['スカルドン', 'ドラゴン系'], grands: [null, null, null, null] } }] })).text;
    const back = await decodeShare(link.split('#s=')[1], dict);
    expect(back?.members[0].raise.lineage).toEqual({ parents: ['スカルドン', 'dragon'], grands: ['', '', '', ''] });
  });

  it('長すぎる入力は受け付けない', async () => {
    expect((await call('search', { query: 'あ'.repeat(500) })).error).toBe(true);
  });
});
