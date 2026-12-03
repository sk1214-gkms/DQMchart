'use client';
// 自分の構築の登録。記録のとき選んでおくと、構築ごとの勝率が出る。
import { useState } from 'react';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { MonsterInput } from '@/components/battle/MonsterInput';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster } from '@/lib/battle/monsters';
import { canAddMember, partyStats, formatRate, slotsUsed } from '@/lib/battle/stats';
import { newId, registerMonster, removeParty, upsertParty } from '@/lib/battle/store';
import type { BattleNote, MonsterEntry, Party } from '@/lib/battle/types';
import { PARTY_SLOTS } from '@/lib/battle/types';

function PartyEditor({
  note,
  seeds,
  initial,
  commit,
  onDone,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  initial: Party;
  commit: (next: BattleNote) => boolean;
  onDone: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [members, setMembers] = useState<string[]>(initial.members);
  const [error, setError] = useState('');
  const used = slotsUsed(members, note.monsters);

  const add = (m: string, entry: MonsterEntry) => {
    if (members.includes(m)) return;
    if (!canAddMember(members, m, { ...note.monsters, [m]: entry })) {
      setError(`枠が足りません（${PARTY_SLOTS}枠まで。L サイズは2枠使います）`);
      return;
    }
    setError('');
    const own = note.monsters[m];
    if (!own || own.familyId !== entry.familyId || own.size !== entry.size) {
      commit(registerMonster(note, m, entry));
    }
    setMembers([...members, m]);
  };

  const save = () => {
    if (!name.trim()) {
      setError('構築の名前を入れてください');
      return;
    }
    if (commit(upsertParty(note, { ...initial, name: name.trim(), members }))) onDone();
  };

  return (
    <div className="card flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-bold">構築の名前</span>
        <input
          className="field"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例: 眠り耐性パ"
          aria-invalid={!name.trim() && error !== ''}
        />
      </label>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-bold">メンバー</span>
        <span className="text-xs tabular-nums text-[var(--muted)]">
          {used}/{PARTY_SLOTS}枠
        </span>
      </div>
      {members.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => (
            <MonsterChip
              key={m}
              info={lookupMonster(m, note.monsters, seeds)}
              name={m}
              onRemove={() => setMembers(members.filter((x) => x !== m))}
            />
          ))}
        </div>
      )}
      <MonsterInput
        label="構築に入れるモンスター名"
        dict={note.monsters}
        seeds={seeds}
        exclude={members}
        disabled={used >= PARTY_SLOTS}
        onAdd={add}
      />
      {error && (
        <p className="text-sm" style={{ color: 'var(--status-ng)' }} role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary" onClick={save}>
          保存
        </button>
        <button type="button" className="btn btn-outline" onClick={onDone}>
          やめる
        </button>
      </div>
    </div>
  );
}

export function PartyPanel({
  note,
  seeds,
  commit,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  commit: (next: BattleNote) => boolean;
}) {
  const [editing, setEditing] = useState<Party | null>(null);
  const stats = new Map(partyStats(note.matches, note.parties).map((s) => [s.partyId, s]));

  if (editing) {
    return (
      <PartyEditor
        note={note}
        seeds={seeds}
        initial={editing}
        commit={commit}
        onDone={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        className="btn btn-primary self-start"
        onClick={() =>
          setEditing({ id: newId(), name: '', members: [], createdAt: new Date().toISOString() })
        }
      >
        ＋ 構築を追加
      </button>
      {note.parties.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          構築を登録しておくと、記録のときに選べて、構築ごとの勝率が出ます。
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {note.parties.map((p) => {
            const s = stats.get(p.id);
            return (
              <li key={p.id} className="card flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="truncate font-bold">{p.name}</h2>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]">
                    {s ? `${s.wins}勝${s.losses}敗 ${formatRate(s.winRate)}` : '記録なし'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {p.members.length === 0 ? (
                    <span className="text-xs text-[var(--muted)]">メンバー未登録</span>
                  ) : (
                    p.members.map((m) => (
                      <MonsterChip key={m} info={lookupMonster(m, note.monsters, seeds)} name={m} compact />
                    ))
                  )}
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-outline text-sm" onClick={() => setEditing(p)}>
                    編集
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline text-sm"
                    onClick={() => {
                      if (
                        window.confirm(
                          `構築「${p.name}」を削除しますか？\nこの構築で記録した試合は残り、「構築未選択」として集計されます。`,
                        )
                      )
                        commit(removeParty(note, p.id));
                    }}
                  >
                    削除
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
