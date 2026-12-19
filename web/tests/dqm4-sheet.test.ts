// 構築シートの計算（スキル・アクセサリーの分、耐性）と、共有リンクの往復
import { describe, expect, it } from 'vitest';
import { parseBuild } from '@/lib/dqm4/build';
import type { BuildMember } from '@/lib/dqm4/build';
import { consultText } from '@/lib/dqm4/consult';
import { loadDictionary } from '@/lib/dqm4/load';
import { accessoryBonus, accessoryName, memberResist, memberStats, skillBonus } from '@/lib/dqm4/member';
import { decodeShare, encodeShare } from '@/lib/dqm4/share';

const dict = await loadDictionary();
const keiron: BuildMember = {
  monster: 'ケイローン',
  size: 'L',
  skills: ['剣聖', '攻撃力アップ4', '攻撃力アップ3'],
  raise: { main: 'attack', sub: 'hp', nature: 'らくてんか' },
  acc: { kind: 'crown', stats: ['attack'], traits: ['消費MPせつやく', '休みガード小'], level: 2 },
  role: '最後に殴る',
};

describe('仕上がりの能力', () => {
  it('スキルの段の「すばやさ+48」などを合計する', () => {
    expect(skillBonus(dict, ['すばやさアップ4'])).toEqual([0, 0, 0, 0, 200, 0]);
    expect(skillBonus(dict, ['攻撃力アップ3', '剣聖'])).toEqual([32, 0, 96, 0, 0, 0]);
    expect(skillBonus(dict, ['ないスキル'])).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('アクセサリーは、種類・能力の数・強化の回数で上がる量が決まる', () => {
    expect(accessoryBonus(keiron.acc)).toEqual([0, 0, 100, 0, 0, 0]);
    expect(accessoryBonus({ kind: 'crown', stats: ['attack', 'speed'], traits: ['くじけぬ心', '休みガード小'] })).toEqual([0, 0, 60, 0, 60, 0]);
    expect(accessoryBonus({ kind: 'ring', stats: ['hp', 'mp', 'attack', 'defense', 'speed', 'wisdom'], traits: [] })).toEqual([5, 5, 5, 5, 5, 5]);
    expect(accessoryBonus(undefined)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('アクセサリーの名前を、ゲームの呼び名にする', () => {
    expect(accessoryName(keiron.acc!)).toBe('力のかんむり＋＋');
    expect(accessoryName({ kind: 'neck', stats: ['hp', 'speed'], traits: ['くじけぬ心'] })).toBe('命と素早さの首かざり＋');
    expect(accessoryName({ kind: 'ring', stats: ['hp', 'mp', 'attack', 'defense', 'speed', 'wisdom'], traits: [] })).toBe('万能のゆびわ');
  });

  it('上限にスキルとアクセサリーの分を足す', () => {
    expect(memberStats(dict, keiron)).toEqual([1613, 370, 1152, 508, 364, 595]);
  });

  it('ガード大は＋25、ガード小は＋10', () => {
    const at = (m: BuildMember, key: string) => memberResist(dict, m).find((r) => r.key === key)?.value;
    expect(at(keiron, '休み')).toBe(110);
    expect(at(keiron, '弱体化')).toBe(50);
    const ryu: BuildMember = { monster: 'しんりゅう', size: 'S', skills: ['爆風ガードSP', '休みガード'], raise: { main: 'hp', sub: null, nature: 'まじめ' } };
    expect(at(ryu, '休み')).toBe(100);
    expect(at(ryu, '混乱')).toBe(25);
  });
});

describe('共有リンク', () => {
  const sheet = { title: '起きて殴る', aim: '一番遅い', rivals: [{ name: 'ドレアム', speed: 776 }], plans: [{ foe: 'A型', plan: '身代わり\nザオリク' }] };

  it('PT と文章が、そのまま戻る', async () => {
    const back = await decodeShare(await encodeShare({ members: [keiron], sheet }), dict);
    expect(back?.members).toEqual([keiron]);
    expect(back?.sheet).toEqual(sheet);
  });

  it('URL にそのまま入れられる文字だけを使う', async () => {
    expect(await encodeShare({ members: [keiron], sheet })).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('壊れたリンク・中身の無いリンクは null', async () => {
    expect(await decodeShare('こわれた', dict)).toBeNull();
    expect(await decodeShare('AAAA', dict)).toBeNull();
    expect(await decodeShare(await encodeShare({ members: [], sheet }), dict)).toBeNull();
  });
});

describe('シートの読み込み', () => {
  it('知らない特性・おかしな能力の数・長すぎる文を受け付けない', () => {
    const read = (m: object, s?: object) => parseBuild(JSON.stringify({ members: [{ monster: 'スライム', size: 'S', ...m }], sheet: s }), dict);
    expect(read({ acc: { kind: 'crown', stats: ['hp', 'mp', 'speed'], traits: [] } }).members[0].acc).toBeUndefined();
    expect(read({ acc: { kind: 'sword', stats: ['hp'], traits: [] } }).members[0].acc).toBeUndefined();
    expect(read({ acc: { kind: 'ring', stats: ['hp'], traits: ['心眼', 'くじけぬ心', 'くじけぬ心'] } }).members[0].acc?.traits).toEqual(['くじけぬ心']);
    // 強化の回数が無い前の形式は、特性の数だけ強化した扱い。特性より少ない回数は特性の数まで上げる
    expect(read({ acc: { kind: 'crown', stats: ['hp'], traits: ['くじけぬ心'] } }).members[0].acc?.level).toBe(1);
    expect(read({ acc: { kind: 'crown', stats: ['hp'], traits: ['くじけぬ心'], level: 0 } }).members[0].acc?.level).toBe(1);
    expect(read({ acc: { kind: 'ring', stats: ['hp'], traits: [], level: 9 } }).members[0].acc?.level).toBe(2);
    expect(read({}, { title: 'あ'.repeat(200), rivals: [{ name: 1, speed: -5 }], plans: 'x' }).sheet).toEqual({ title: 'あ'.repeat(60), aim: '', rivals: [{ name: '', speed: 0 }], plans: [] });
    expect(read({}).sheet).toBeUndefined();
  });
});

describe('AI への相談文', () => {
  const wata: BuildMember = { monster: 'わたぼう', size: 'S', skills: ['守護神', 'すばやさアップ4'], raise: { main: 'speed', sub: 'hp', nature: 'ちょとつもうしん' } };
  const sheet = { title: '起きて殴る', aim: '', rivals: [{ name: '標準', speed: 576 }], plans: [{ foe: 'A型', plan: '身代わり' }] };
  const text = consultText(dict, [wata, keiron], sheet, '休みに弱い。どこを直す？');

  it('相談・PTの数字・特技の効果・行動順・仕様が入る', () => {
    for (const part of ['休みに弱い。どこを直す？', '攻撃1152', '素早さ1015', '力のかんむり＋＋（消費MPせつやく、休みガード小）', '休み110', 'みがわり（50pt・MP5・自分）', '大剣豪（200pt）', 'わたぼう 1015 ＞ ケイローン 364', 'わたぼうが相手「標準」（素早さ576）より先に動ける: 100%', '- A型: 身代わり', 'まだ確かめられていないこと']) {
      expect(text).toContain(part);
    }
    expect(text).not.toMatch(/undefined|null|NaN/);
  });

  it('聞きたいことが空でも、相談として成り立つ', () => {
    expect(consultText(dict, [wata], { title: '', aim: '', rivals: [], plans: [] }, ' ')).toContain('このPTの弱点と、直すならどこから');
  });

  it('貼り付けられる長さに収まる', () => {
    expect(text.length).toBeLessThan(12_000);
  });
});
