'use client';
// データの書き出し・読み込みと、登録したモンスターの系統・サイズの修正。
//
// 記録はこのブラウザにしか無いので、機種変更やデータ消去に備えて書き出せるようにする。
import { useState } from 'react';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { announce } from '@/lib/announce';
import type { SeedMonster } from '@/lib/battle/monsters';
import { countSince, daysAgo } from '@/lib/battle/stats';
import { EXPORT_KEY, mergeNotes, parseNote, registerMonster, unregisterMonster } from '@/lib/battle/store';
import type { BattleNote, MonsterSize } from '@/lib/battle/types';
import { FAMILY_IDS, FAMILY_NAMES } from '@/lib/battle/types';
import { useStoredValue } from '@/lib/useStoredValue';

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
  seeds,
  seedInfo,
  commit,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  /** 同梱の一覧の件数と、集めた日 */
  seedInfo: { count: number; collectedAt: string };
  commit: (next: BattleNote) => boolean;
}) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState('');
  // 最後に書き出した日時。控えが古くなっていないかを見せる
  const [lastExport, setLastExport] = useStoredValue(EXPORT_KEY, (v) => !Number.isNaN(Date.parse(v)));
  const now = new Date().toISOString();

  const exportNote = () => {
    download(note);
    try {
      setLastExport(new Date().toISOString());
    } catch {
      // 日時を覚えておけないだけで、書き出しはできている
    }
    const text = `書き出しました（試合 ${note.matches.length}件）。ダウンロードしたファイルを控えとして残してください。`;
    setMessage({ ok: true, text });
    announce(text);
  };

  const importFile = async (file: File) => {
    const incoming = parseNote(await file.text());
    if (!incoming) {
      const text = `「${file.name}」は対戦ノートの書き出しファイルとして読めませんでした。このページの「書き出す」で作った .json ファイルを選んでください。`;
      setMessage({ ok: false, text });
      announce(text);
      return;
    }
    const ok = window.confirm(
      `試合 ${incoming.matches.length}件・構築 ${incoming.parties.length}件・モンスター ${
        Object.keys(incoming.monsters).length
      }件を今の記録に足します。\n同じ記録は読み込んだ内容で上書きします。よろしいですか？`,
    );
    if (!ok) return;
    if (commit(mergeNotes(note, incoming))) {
      const text = `「${file.name}」を読み込みました。`;
      setMessage({ ok: true, text });
      announce(text);
    }
  };

  const names = Object.keys(note.monsters)
    .filter((n) => !filter.trim() || n.includes(filter.trim()))
    .sort((a, b) => a.localeCompare(b, 'ja'));

  return (
    <div className="flex flex-col gap-4">
      <section className="card flex flex-col gap-3">
        <h2 className="text-base font-bold">書き出し・読み込み</h2>
        <p className="text-sm text-[var(--muted)]">
          記録はこのブラウザの中にだけ保存され、サーバーには送りません。機種変更やブラウザのデータ削除で消えるので、ときどき書き出してください。
        </p>
        <p className="text-sm">
          {lastExport ? (
            <>
              最後の書き出し：
              <span className="font-bold tabular-nums">
                {daysAgo(lastExport, now) === 0 ? '今日' : `${daysAgo(lastExport, now)}日前`}
              </span>
              ／その後 <span className="font-bold tabular-nums">{countSince(note.matches, lastExport)}試合</span>
            </>
          ) : (
            <>
              まだ書き出していません（記録 <span className="font-bold tabular-nums">{note.matches.length}試合</span>）
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={exportNote}>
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
          // 読み上げは announce() で行う（role="status" も付けると同じ文が2回読まれる）
          <p className="text-sm" style={{ color: message.ok ? 'var(--status-ok)' : 'var(--status-ng)' }}>
            {message.text}
          </p>
        )}
      </section>

      <section className="card flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-bold">登録したモンスター（{Object.keys(note.monsters).length}体）</h2>
          <p className="text-xs text-[var(--muted)]">
            {`名前の候補は、攻略サイトから集めた DQM4 の一覧（${seedInfo.count}体・${seedInfo.collectedAt.replaceAll('-', '/')} 時点）です。`}
            {'一覧に無い名前を入れたときや、一覧と違う系統・サイズを選んだときだけ、ここに登録されます。'}
          </p>
          <p className="text-xs text-[var(--muted)]">
            サイズは「追加したときに最初に入るサイズ」です。タネで L にした個体などは、記録・構築の画面でモンスターごとに切り替えられます。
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
          <p className="text-sm text-[var(--muted)]">
            {Object.keys(note.monsters).length === 0
              ? '登録はまだありません。'
              : '絞り込みに合う名前がありません。'}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {names.map((n) => {
              const e = note.monsters[n];
              const seed = seeds.find((s) => s.name === n);
              return (
                <li key={n} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-col gap-0.5 sm:flex-1">
                    <MonsterChip
                      info={{ name: n, ...e, rank: seed?.rank ?? null, registered: true }}
                      name={n}
                      compact
                    />
                    <span className="text-xs text-[var(--muted)]">
                      {seed
                        ? `一覧では ${FAMILY_NAMES[seed.familyId]}・${seed.initialSize ?? '初期サイズ不明'}`
                        : '一覧に無い名前'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                    <select
                      className="field sm:w-auto"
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
                      className="field sm:w-auto"
                      aria-label={`${n} のサイズ`}
                      value={e.size}
                      onChange={(ev) =>
                        commit(registerMonster(note, n, { ...e, size: ev.target.value as MonsterSize }))
                      }
                    >
                      <option value="S">S（1枠）</option>
                      <option value="L">L（2枠）</option>
                    </select>
                    {/* 一覧に無い名前の登録を消すのは「消す」操作なので赤。一覧に戻すのは元に戻すだけなので中立 */}
                    <button
                      type="button"
                      className={`btn ${seed ? 'btn-outline' : 'btn-danger'} col-span-2 text-sm sm:col-span-1`}
                      aria-label={seed ? `${n} を一覧に戻す` : `${n} の登録を消す`}
                      onClick={() => {
                        const msg = seed
                          ? `「${n}」の登録を消して、一覧の内容（${FAMILY_NAMES[seed.familyId]}・${seed.initialSize ?? 'S'} サイズ）に戻しますか？`
                          : `「${n}」の登録を消しますか？\n一覧に無い名前なので、記録の中では「系統未登録」の表示になります。`;
                        if (window.confirm(msg)) commit(unregisterMonster(note, n));
                      }}
                    >
                      {seed ? '一覧に戻す' : '登録を消す'}
                    </button>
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
