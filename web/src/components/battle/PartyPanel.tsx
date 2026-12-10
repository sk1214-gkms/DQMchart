'use client';
// 自分の構築の登録。記録のとき選んでおくと、構築ごとの勝率が出る。
import { useEffect, useId, useRef, useState } from 'react';
import { MonsterChip } from '@/components/battle/MonsterChip';
import { MonsterInput } from '@/components/battle/MonsterInput';
import { announce } from '@/lib/announce';
import { getKey, removeKey, setKey } from '@/lib/localStore';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster, needsRegistration } from '@/lib/battle/monsters';
import { canAddMember, formatRate, partyStats, slotsUsed, toggleSlotSize } from '@/lib/battle/stats';
import {
  PARTY_DRAFT_KEY,
  PARTY_KEY,
  newId,
  parsePartyDraft,
  registerMonster,
  removeParty,
  upsertParty,
} from '@/lib/battle/store';
import type { BattleNote, MonsterEntry, Party, Slot } from '@/lib/battle/types';
import { PARTY_SLOTS } from '@/lib/battle/types';

const SLOT_FULL = `枠が足りません（${PARTY_SLOTS}枠まで。L サイズは2枠使います）`;

function newParty(): Party {
  return { id: newId(), name: '', members: [], createdAt: new Date().toISOString() };
}

/** 書きかけの構築を消す（保存したとき・やめたとき） */
function clearPartyDraft() {
  removeKey(PARTY_DRAFT_KEY);
}

function PartyEditor({
  note,
  seeds,
  initial,
  resume,
  commit,
  onDone,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  /** 編集する構築（新しく作るときは空の構築） */
  initial: Party;
  /** タブを切り替える前の書きかけ。あればそこから続ける */
  resume: Party | null;
  commit: (next: BattleNote) => boolean;
  onDone: () => void;
}) {
  const [name, setName] = useState(resume?.name ?? initial.name);
  const [members, setMembers] = useState<Slot[]>(resume?.members ?? initial.members);
  // 枠が足りないときのエラー（メンバーの下に出す）
  const [error, setError] = useState('');
  // 名前が空のときのエラー（入力欄の下に出し、aria-describedby で入力欄と結ぶ）
  const [nameError, setNameError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const membersHeadingRef = useRef<HTMLHeadingElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nameId = useId();
  const nameErrorId = useId();
  const isNew = !note.parties.some((p) => p.id === initial.id);
  const used = slotsUsed(members);

  // 開いたら名前の欄へ（書きかけの続きのときは、スマホでキーボードが急に開かないよう動かさない）
  const resumed = resume !== null;
  useEffect(() => {
    if (!resumed) nameRef.current?.focus();
  }, [resumed]);

  // 編集の途中でほかのタブへ移っても消えないよう、書きかけを残しておく
  useEffect(() => {
    try {
      setKey(PARTY_DRAFT_KEY, JSON.stringify({ ...initial, name, members }));
    } catch {
      // 残せなくても編集は続けられる
    }
  }, [initial, name, members]);

  const add = (m: string, entry: MonsterEntry) => {
    if (members.some((x) => x.name === m)) return;
    if (!canAddMember(members, entry.size)) {
      setError(SLOT_FULL);
      announce(SLOT_FULL);
      return;
    }
    setError('');
    // 一覧に無い名前や、一覧と違う系統を選んだときだけ辞書に覚えさせる
    if (needsRegistration(m, entry, note.monsters, seeds)) {
      commit(registerMonster(note, m, entry));
    }
    const next = [...members, { name: m, size: entry.size }];
    setMembers(next);
    announce(`${m}を入れました（${slotsUsed(next)}/${PARTY_SLOTS}枠）`);
    // 4枠埋まったら入力欄は使えなくなるので「保存する」へ
    if (slotsUsed(next) >= PARTY_SLOTS) requestAnimationFrame(() => saveRef.current?.focus());
  };

  /** タネで L にした個体など、構築の中でサイズを切り替える */
  const toggleSize = (index: number) => {
    const next = toggleSlotSize(members, index);
    if (!next) {
      setError(SLOT_FULL);
      announce(SLOT_FULL);
      return;
    }
    setError('');
    setMembers(next);
  };

  const remove = (m: string, index: number) => {
    setError('');
    setMembers(members.filter((x) => x.name !== m));
    announce(`${m}を外しました`);
    requestAnimationFrame(() => {
      const list = listRef.current?.querySelectorAll<HTMLElement>('button[aria-label$="を外す"]');
      const next = list && list.length > 0 ? list[Math.min(index, list.length - 1)] : null;
      (next ?? membersHeadingRef.current)?.focus();
    });
  };

  const save = () => {
    if (!name.trim()) {
      const msg = '構築の名前を入れてください（例: 眠り耐性パ）';
      // エラーを描いてから入力欄へフォーカスを移す（aria-describedby で結んだエラーが一緒に読み上げられる）
      setNameError(msg);
      requestAnimationFrame(() => nameRef.current?.focus());
      return;
    }
    if (!commit(upsertParty(note, { ...initial, name: name.trim(), members }))) return;
    // 記録タブでまだ構築を選んでいなければ、作った構築を選んでおく
    const selected = getKey(PARTY_KEY);
    if (isNew && !note.parties.some((p) => p.id === selected)) {
      try {
        setKey(PARTY_KEY, initial.id);
      } catch {
        // 選んでおけなくても、記録タブで選べば済む
      }
    }
    announce(`構築「${name.trim()}」を保存しました`);
    clearPartyDraft();
    onDone();
  };

  const cancel = () => {
    clearPartyDraft();
    onDone();
  };

  return (
    <div className="card flex flex-col gap-3">
      <h2 className="text-base font-bold">{isNew ? '構築を追加' : `構築「${initial.name}」を編集`}</h2>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={nameId} className="font-bold">
          構築の名前
        </label>
        <input
          id={nameId}
          ref={nameRef}
          className="field"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (e.target.value.trim()) setNameError('');
          }}
          placeholder="例: 眠り耐性パ"
          aria-invalid={nameError !== ''}
          aria-describedby={nameError ? nameErrorId : undefined}
        />
        {nameError && (
          <p id={nameErrorId} className="text-sm" style={{ color: 'var(--status-ng)' }}>
            {nameError}
          </p>
        )}
      </div>
      <div className="flex items-baseline justify-between">
        <h3 ref={membersHeadingRef} tabIndex={-1} className="text-sm font-bold">
          メンバー
        </h3>
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--muted)]">
          {used}/{PARTY_SLOTS}枠
        </span>
      </div>
      {members.length > 0 && (
        <div ref={listRef} className="flex flex-col gap-1.5">
          {members.map((m, i) => (
            <MonsterChip
              key={m.name}
              info={lookupMonster(m.name, note.monsters, seeds)}
              name={m.name}
              size={m.size}
              wide
              onToggleSize={() => toggleSize(i)}
              onRemove={() => remove(m.name, i)}
            />
          ))}
        </div>
      )}
      <MonsterInput
        label="構築に入れるモンスター名"
        dict={note.monsters}
        seeds={seeds}
        exclude={members.map((m) => m.name)}
        disabled={used >= PARTY_SLOTS}
        onAdd={add}
        onSubmitEmpty={() => saveRef.current?.focus()}
      />
      {error && (
        // 読み上げは announce() で行う（role="alert" も付けると同じ文が2回読まれる）
        <p className="text-sm" style={{ color: 'var(--status-ng)' }}>
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button ref={saveRef} type="button" className="btn btn-primary" onClick={save}>
          保存する
        </button>
        <button type="button" className="btn btn-outline" onClick={cancel}>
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
  startNew = false,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  commit: (next: BattleNote) => boolean;
  /** 記録タブの「構築を登録する」から来たときは、すぐ新しい構築の入力を開く */
  startNew?: boolean;
}) {
  // タブを切り替える前に編集していた構築があれば、その続きを開く
  const [resume, setResume] = useState(() => parsePartyDraft(getKey(PARTY_DRAFT_KEY)));
  const [editing, setEditing] = useState<Party | null>(() => {
    if (resume) return note.parties.find((p) => p.id === resume.id) ?? { ...resume, name: '', members: [] };
    return startNew ? newParty() : null;
  });
  const addRef = useRef<HTMLButtonElement>(null);
  // 編集を終えたら「＋ 構築を追加」へフォーカスを戻す
  const returnFocus = useRef(false);
  const stats = new Map(partyStats(note.matches, note.parties).map((s) => [s.partyId, s]));

  useEffect(() => {
    if (editing || !returnFocus.current) return;
    returnFocus.current = false;
    addRef.current?.focus();
  }, [editing]);

  if (editing) {
    return (
      <PartyEditor
        key={editing.id}
        note={note}
        seeds={seeds}
        initial={editing}
        resume={resume?.id === editing.id ? resume : null}
        commit={commit}
        onDone={() => {
          returnFocus.current = true;
          setResume(null);
          setEditing(null);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <button ref={addRef} type="button" className="btn btn-primary self-start" onClick={() => setEditing(newParty())}>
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
                  <h2 className="truncate text-base font-bold">{p.name}</h2>
                  <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-[var(--muted)]">
                    {s ? `${s.wins}勝${s.losses}敗 ${formatRate(s.winRate)}` : '記録なし'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {p.members.length === 0 ? (
                    <span className="text-xs text-[var(--muted)]">メンバー未登録</span>
                  ) : (
                    p.members.map((m) => (
                      <MonsterChip
                        key={m.name}
                        info={lookupMonster(m.name, note.monsters, seeds)}
                        name={m.name}
                        size={m.size}
                        compact
                      />
                    ))
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline text-sm"
                    aria-label={`構築「${p.name}」を編集`}
                    onClick={() => setEditing(p)}
                  >
                    編集
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger text-sm"
                    aria-label={`構築「${p.name}」を削除`}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `構築「${p.name}」を削除しますか？\nこの構築で記録した試合は残り、「構築未選択」として集計されます。`,
                        )
                      )
                        return;
                      if (commit(removeParty(note, p.id))) {
                        announce(`構築「${p.name}」を削除しました`);
                        addRef.current?.focus();
                      }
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
