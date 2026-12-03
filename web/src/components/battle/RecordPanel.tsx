'use client';
// 1試合の記録。対戦の合間にスマホで20秒ほどで入れられることを目標にしている。
// 相手を選ぶ → 勝ち／負けを押す、の2手で保存する。理由やメモは開いたときだけ入れる。
import { useState } from 'react';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { MonsterInput } from '@/components/battle/MonsterInput';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster } from '@/lib/battle/monsters';
import { canAddMember, recentOpponents, slotsUsed } from '@/lib/battle/stats';
import { addMatch, registerMonster, removeMatch } from '@/lib/battle/store';
import type { BattleNote, BattleResult, MonsterEntry } from '@/lib/battle/types';
import { LOSS_TAGS, MATCH_RANKS, PARTY_SLOTS } from '@/lib/battle/types';
import { useStoredValue } from '@/lib/useStoredValue';

export function formatPlayedAt(iso: string): string {
  return new Date(iso).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ResultBadge({ result }: { result: BattleResult }) {
  const win = result === 'win';
  return (
    <span
      className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold text-white"
      style={{ background: win ? 'var(--status-ok)' : 'var(--status-ng)' }}
    >
      <span aria-hidden>{win ? '○' : '×'}</span>
      {win ? '勝ち' : '負け'}
    </span>
  );
}

export function RecordPanel({
  note,
  seeds,
  commit,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  commit: (next: BattleNote) => boolean;
}) {
  const [opponents, setOpponents] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [memo, setMemo] = useState('');
  const [slotError, setSlotError] = useState('');
  const [lastSaved, setLastSaved] = useState<{ id: string; result: BattleResult } | null>(null);
  const [partyId, setPartyId] = useStoredValue('battle-party-v1', (v) =>
    note.parties.some((p) => p.id === v),
  );
  const [rank, setRank] = useStoredValue('battle-rank-v1', (v) => MATCH_RANKS.includes(v));

  const info = (name: string) => lookupMonster(name, note.monsters, seeds);
  const used = slotsUsed(opponents, note.monsters);

  /** entry が null のときは系統が分からないまま追加する（辞書には登録しない） */
  const addOpponent = (name: string, entry: MonsterEntry | null) => {
    if (opponents.includes(name)) return;
    const dict = entry ? { ...note.monsters, [name]: entry } : note.monsters;
    if (!canAddMember(opponents, name, dict)) {
      setSlotError(`枠が足りません（${PARTY_SLOTS}枠まで。L サイズは2枠使います）`);
      return;
    }
    setSlotError('');
    // 使った名前は辞書に覚えさせる（DQM3 の仮の候補もここで自分の登録になる）
    const own = note.monsters[name];
    if (entry && (!own || own.familyId !== entry.familyId || own.size !== entry.size)) {
      commit(registerMonster(note, name, entry));
    }
    setOpponents([...opponents, name]);
  };

  const save = (result: BattleResult) => {
    const next = addMatch(note, {
      playedAt: new Date().toISOString(),
      partyId: partyId || null,
      opponents,
      result,
      tags: result === 'lose' ? tags : [],
      memo: memo.trim(),
      rank: rank || null,
    });
    if (!commit(next)) return;
    setLastSaved({ id: next.matches[next.matches.length - 1].id, result });
    setOpponents([]);
    setTags([]);
    setMemo('');
    setSlotError('');
  };

  const undo = () => {
    if (!lastSaved) return;
    if (commit(removeMatch(note, lastSaved.id))) setLastSaved(null);
  };

  const recent = recentOpponents(note.matches).filter((n) => !opponents.includes(n));
  const history = [...note.matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, 10);
  const partyName = (id: string | null) => note.parties.find((p) => p.id === id)?.name;

  return (
    <div className="flex flex-col gap-4">
      {lastSaved && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: 'var(--border)', background: '#f7f9fd' }}
        >
          <span>
            <ResultBadge result={lastSaved.result} /> で記録しました
          </span>
          <button type="button" onClick={undo} className="btn btn-outline text-sm">
            取り消す
          </button>
        </div>
      )}

      <section className="card flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-bold">自分の構築</span>
            <select className="field" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="">構築を選ばない</option>
              {note.parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-bold">
              自分のランク <span className="font-normal text-[var(--muted)]">（任意）</span>
            </span>
            <select className="field" value={rank} onChange={(e) => setRank(e.target.value)}>
              <option value="">入れない</option>
              {MATCH_RANKS.map((r) => (
                <option key={r} value={r}>
                  {r.replace('-', 'ランク ')}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-bold">相手のモンスター</h2>
            <span className="text-xs tabular-nums text-[var(--muted)]">
              {used}/{PARTY_SLOTS}枠
            </span>
          </div>
          {opponents.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {opponents.map((name) => (
                <MonsterChip
                  key={name}
                  info={info(name)}
                  name={name}
                  onRemove={() => setOpponents(opponents.filter((n) => n !== name))}
                />
              ))}
            </div>
          )}
          {slotError && (
            <p className="text-sm" style={{ color: 'var(--status-ng)' }} role="alert">
              {slotError}
            </p>
          )}
          <MonsterInput
            label="相手のモンスター名"
            dict={note.monsters}
            seeds={seeds}
            exclude={opponents}
            disabled={used >= PARTY_SLOTS}
            onAdd={addOpponent}
          />
          {recent.length > 0 && used < PARTY_SLOTS && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--muted)]">最近当たった相手</span>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((name) => {
                  const i = info(name);
                  return (
                    <MonsterChip
                      key={name}
                      info={i}
                      name={name}
                      compact
                      onClick={() =>
                        addOpponent(name, i ? { familyId: i.familyId, size: i.size } : null)
                      }
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <details className="rounded-lg border p-3" style={{ borderColor: 'var(--border)' }}>
          <summary className="cursor-pointer text-sm font-bold">
            負けた理由・メモを付ける{tags.length + (memo.trim() ? 1 : 0) > 0 && '（入力あり）'}
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--muted)]">負けた理由（「負け」で保存したときだけ記録します）</span>
              <div className="flex flex-wrap gap-1.5">
                {LOSS_TAGS.map((t) => {
                  const on = tags.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])}
                      className={`btn rounded-full px-3 text-sm ${on ? 'btn-primary' : 'btn-outline'}`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-[var(--muted)]">メモ</span>
              <textarea
                className="field min-h-20 py-2"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="例: 初手で眠らされて立て直せなかった"
              />
            </label>
          </div>
        </details>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn h-14 text-lg font-bold text-white"
            style={{ background: 'var(--status-ok)' }}
            disabled={opponents.length === 0}
            onClick={() => save('win')}
          >
            ○ 勝ち
          </button>
          <button
            type="button"
            className="btn h-14 text-lg font-bold text-white"
            style={{ background: 'var(--status-ng)' }}
            disabled={opponents.length === 0}
            onClick={() => save('lose')}
          >
            × 負け
          </button>
        </div>
        {opponents.length === 0 && (
          <p className="text-xs text-[var(--muted)]">相手のモンスターを1体以上選ぶと保存できます。</p>
        )}
      </section>

      <section className="card flex flex-col gap-2">
        <h2 className="text-sm font-bold">直近の記録</h2>
        {history.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">まだ記録がありません。</p>
        ) : (
          <ul className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
            {history.map((m) => (
              <li key={m.id} className="flex items-start gap-2 py-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                    <ResultBadge result={m.result} />
                    <span className="tabular-nums">{formatPlayedAt(m.playedAt)}</span>
                    {m.rank && <span>{m.rank.replace('-', 'ランク ')}</span>}
                    {partyName(m.partyId) && <span>構築: {partyName(m.partyId)}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {m.opponents.map((name) => (
                      <MonsterChip key={name} info={info(name)} name={name} compact />
                    ))}
                  </div>
                  {(m.tags.length > 0 || m.memo) && (
                    <p className="text-xs text-[var(--muted)]">
                      {m.tags.join('・')}
                      {m.tags.length > 0 && m.memo && ' ／ '}
                      {m.memo}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="-my-1 min-h-11 shrink-0 px-2 text-xs text-[var(--muted)] underline hover:text-[var(--foreground)]"
                  aria-label={`${formatPlayedAt(m.playedAt)} の記録を削除`}
                  onClick={() => {
                    if (window.confirm('この記録を削除しますか？')) commit(removeMatch(note, m.id));
                  }}
                >
                  削除
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
