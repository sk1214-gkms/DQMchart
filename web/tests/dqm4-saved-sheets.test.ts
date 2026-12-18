// 保存した構築シートの一覧: 足す・消す・元に戻す、壊れた値の読み飛ばし、開き直したときに同じシートだと分かること
import { describe, expect, it } from 'vitest';
import { parseBuild } from '@/lib/dqm4/build';
import type { BuildMember } from '@/lib/dqm4/build';
import { loadDictionary } from '@/lib/dqm4/load';
import { SAVED_SHEETS_MAX, addSaved, parseSaved, removeSaved, restoreSaved } from '@/lib/dqm4/saved-sheets';
import type { SavedSheet } from '@/lib/dqm4/saved-sheets';
import { decodeShare, encodeShare } from '@/lib/dqm4/share';

const one = (code: string, title = code): SavedSheet => ({ code, title, monsters: ['ミリエラ'], savedAt: '2026-12-18T10:00:00.000Z' });

describe('保存した構築シートの一覧', () => {
  it('新しいものを先頭に足す', () => {
    expect(addSaved([one('a')], one('b'))?.map((s) => s.code)).toEqual(['b', 'a']);
  });

  it('同じ中身は増やさず、先頭へ移して題名を新しくする', () => {
    const next = addSaved([one('a'), one('b', '古い題名')], one('b', '新しい題名'));
    expect(next?.map((s) => [s.code, s.title])).toEqual([
      ['b', '新しい題名'],
      ['a', 'a'],
    ]);
  });

  it(`${SAVED_SHEETS_MAX}件を超えるときは足さずに null を返す（古いものを黙って消さない）`, () => {
    const full = Array.from({ length: SAVED_SHEETS_MAX }, (_, i) => one(`c${i}`));
    expect(addSaved(full, one('new'))).toBeNull();
    // いっぱいでも、もうあるものの保存し直しはできる
    expect(addSaved(full, one('c9'))?.[0].code).toBe('c9');
  });

  it('消したものを、元の位置に戻せる', () => {
    const list = [one('a'), one('b'), one('c')];
    const after = removeSaved(list, 'b');
    expect(after.map((s) => s.code)).toEqual(['a', 'c']);
    expect(restoreSaved(after, list[1], 1).map((s) => s.code)).toEqual(['a', 'b', 'c']);
    // そのあいだに保存し直していれば、二重にしない
    expect(restoreSaved(list, list[1], 0).map((s) => s.code)).toEqual(['a', 'b', 'c']);
  });

  it('壊れた値は読み飛ばす', () => {
    expect(parseSaved(null)).toEqual([]);
    expect(parseSaved('壊れた')).toEqual([]);
    expect(parseSaved('{"code":"a"}')).toEqual([]);
    expect(parseSaved(JSON.stringify([one('a'), { code: '', title: 'x', monsters: [], savedAt: '' }, { code: 'b' }, one('c')])).map((s) => s.code)).toEqual(['a', 'c']);
  });
});

describe('開き直したシートが、保存したものと同じだと分かる', () => {
  it('共有リンクの文字列から読んで作り直しても、同じ文字列になる', async () => {
    const dict = await loadDictionary();
    const member: BuildMember = {
      monster: 'フェアリードラゴン',
      size: 'L',
      skills: ['ワイルド', 'すばやさアップ4', 'じげんりゅう'],
      raise: { main: 'speed', sub: 'hp', nature: 'ちょとつもうしん' },
      acc: { kind: 'ring', stats: ['speed'], traits: ['消費MPせつやく', 'プレッシャー'] },
      role: '止め役',
    };
    const state = parseBuild(JSON.stringify({ members: [member], sheet: { title: '害悪型', aim: '止める', rivals: [{ name: 'ドレアム', speed: 776 }], plans: [] } }), dict);
    const code = await encodeShare({ members: state.members, sheet: state.sheet });
    const reopened = await decodeShare(code, dict);
    expect(reopened).not.toBeNull();
    expect(await encodeShare({ members: reopened!.members, sheet: reopened!.sheet })).toBe(code);
  });
});
