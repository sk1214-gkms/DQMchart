'use client';
// データの書き出し・読み込みと、登録したモンスターの系統・サイズの修正。
//
// 記録はこのブラウザにしか無いので、機種変更やデータ消去に備えて書き出せるようにする。
import { useState } from 'react';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { mergeNotes, parseNote, registerMonster } from '@/lib/battle/store';
import type { BattleNote, MonsterSize } from '@/lib/battle/types';
import { FAMILY_IDS, FAMILY_NAMES } from '@/lib/battle/types';

function download(note: BattleNote) {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const blob = new Blob([JSON.stringify(note, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dqm4-battle-note-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function DataPanel({
  note,
  commit,
}: {
  note: BattleNote;
  commit: (next: BattleNote) => boolean;
}) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState('');

  const importFile = async (file: File) => {
    const incoming = parseNote(await file.text());
    if (!incoming) {
      setMessage({ ok: false, text: `「${file.name}」は対戦ノートの書き出しファイルとして読めませんでした。` });
      return;
    }
    const ok = window.confirm(
      `試合 ${incoming.matches.length}件・構築 ${incoming.parties.length}件・モンスター ${
        Object.keys(incoming.monsters).length
      }件を今の記録に足します。\n同じ記録は読み込んだ内容で上書きします。よろしいですか？`,
    );
    if (!ok) return;
    if (commit(mergeNotes(note, incoming))) {
      setMessage({ ok: true, text: `「${file.name}」を読み込みました。` });
    }
  };

  const names = Object.keys(note.monsters)
    .filter((n) => !filter.trim() || n.includes(filter.trim()))
    .sort((a, b) => a.localeCompare(b, 'ja'));

  return (
    <div className="flex flex-col gap-4">
      <section className="card flex flex-col gap-3">
        <h2 className="text-sm font-bold">書き出し・読み込み</h2>
        <p className="text-sm text-[var(--muted)]">
          記録はこのブラウザの中にだけ保存され、サーバーには送りません。機種変更やブラウザのデータ削除で消えるので、ときどき書き出してください。
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={() => download(note)}>
            書き出す（JSON）
          </button>
          <label className="btn btn-outline">
            読み込む
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void importFile(file);
              }}
            />
          </label>
        </div>
        {message && (
          <p role="status" className="text-sm" style={{ color: message.ok ? 'var(--status-ok)' : 'var(--status-ng)' }}>
            {message.text}
          </p>
        )}
      </section>

      <section className="card flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-bold">登録したモンスター（{Object.keys(note.monsters).length}体）</h2>
          <p className="text-xs text-[var(--muted)]">
            候補の系統は DQM3 のデータを仮に使っています。DQM4 で系統が違うときや、L サイズのモンスターはここで直してください。
          </p>
        </div>
        {Object.keys(note.monsters).length > 8 && (
          <input
            className="field"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="名前で絞り込む"
            aria-label="登録したモンスターを名前で絞り込む"
          />
        )}
        {names.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">記録や構築でモンスターを選ぶと、ここに登録されます。</p>
        ) : (
          <ul className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
            {names.map((n) => {
              const e = note.monsters[n];
              return (
                <li key={n} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 sm:flex-1">
                    <MonsterChip info={{ name: n, ...e, registered: true }} name={n} compact />
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex">
                    <select
                      className="field text-sm sm:w-auto"
                      aria-label={`${n} の系統`}
                      value={e.familyId}
                      onChange={(ev) => commit(registerMonster(note, n, { ...e, familyId: ev.target.value }))}
                    >
                      {FAMILY_IDS.map((f) => (
                        <option key={f} value={f}>
                          {FAMILY_NAMES[f]}
                        </option>
                      ))}
                    </select>
                    <select
                      className="field text-sm sm:w-auto"
                      aria-label={`${n} のサイズ`}
                      value={e.size}
                      onChange={(ev) =>
                        commit(registerMonster(note, n, { ...e, size: ev.target.value as MonsterSize }))
                      }
                    >
                      <option value="S">S（1枠）</option>
                      <option value="L">L（2枠）</option>
                    </select>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
