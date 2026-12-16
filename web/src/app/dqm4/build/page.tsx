'use client';
// DQM4 の対戦PTを組む。1体ずつ、次の順に決めていく。
//   ① 欲しい特性で探す → ② ほかの特性とステータスで比べてモンスターを決める
//   → ③ 欲しい特技からスキルを決める → ④ そのスキルを持つモンスター・作り方を見る
//   → ⑤ 上げたい能力から、系統ボーナスの系図と使える種族を見る → PTに入れる
// 途中の内容はブラウザに残す（モンスターやスキルの中身を見に行って戻っても続きからできる）。
import { Suspense, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { announce } from '@/lib/announce';
import {
  getNoteServerSnapshot,
  getNoteSnapshot,
  newId,
  noteFromSnapshot,
  saveNote,
  subscribeNote,
  upsertParty,
} from '@/lib/battle/store';
import { BUILD_KEY, EMPTY_DRAFT, MAX_SKILLS, PARTY_SLOTS, STAT_LABEL, parseBuild, skillSource, slotsOf } from '@/lib/dqm4/build';
import type { BuildDraft, BuildMember, BuildState } from '@/lib/dqm4/build';
import { traitHoldersBySize } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { LineagePlanner } from '../lineage-planner';
import { MoveFinder } from '../move-finder';
import { MonsterChip, entryHref } from '../views';
import type { Go } from '../views';
import { DictionaryLoading, WithDictionary } from '../with-dictionary';
import { SkillSourceView } from './skill-source';
import { Candidate, CompareStep, TraitStep } from './steps';

export default function BuildPage() {
  // useSearchParams を使う部分は Suspense で包む（静的に描くページで必要）
  return (
    <Suspense fallback={<DictionaryLoading />}>
      <WithDictionary>{(dict) => <Build dict={dict} />}</WithDictionary>
    </Suspense>
  );
}

function Step({ no, title, children }: { no: string; title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="card flex flex-col gap-3">
      <h2 id={id} data-step={no} tabIndex={-1} className="flex flex-wrap items-baseline gap-x-2 text-base font-bold">
        <span className="text-[var(--action)]">{no}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 描画が終わってから、その段の見出しへ移す（決めた段の部品は消えるので、次の段へ） */
function toStep(no: string) {
  requestAnimationFrame(() => {
    const h = document.querySelector<HTMLElement>(`[data-step="${no}"]`);
    h?.focus({ preventScroll: true });
    h?.scrollIntoView({ block: 'start' });
  });
}

function Build({ dict }: { dict: Dq4Dictionary }) {
  const router = useRouter();
  const params = useSearchParams();
  const raw = useSyncExternalStore(
    (cb) => subscribeKey(BUILD_KEY, cb),
    () => getKey(BUILD_KEY),
    () => null,
  );
  const state = useMemo(() => parseBuild(raw, dict), [raw, dict]);
  const { members, draft } = state;
  const save = (next: BuildState) => setKey(BUILD_KEY, JSON.stringify(next));
  // 続けて書き換えても前の変更を消さないよう、保存済みの最新から作る
  const setDraft = (patch: Partial<BuildDraft>) => {
    const cur = parseBuild(getKey(BUILD_KEY), dict);
    save({ ...cur, draft: { ...cur.draft, ...patch } });
  };
  const go: Go = (kind, name) => router.push(entryHref(kind, name));

  // じてんの特性の画面から来たとき（?t=特性）は、その特性で①を始める（PTに入れたものは残す）
  const fromTrait = params.get('t');
  useEffect(() => {
    if (!fromTrait) return;
    if (dict.traits.has(fromTrait)) {
      const cur = parseBuild(getKey(BUILD_KEY), dict);
      // その特性を S で使えるモンスターがいなければ、L から始める
      const size = traitHoldersBySize(dict, fromTrait).both.length > 0 ? cur.draft.size : 'L';
      setKey(BUILD_KEY, JSON.stringify({ ...cur, draft: { ...EMPTY_DRAFT, traits: [fromTrait], size } }));
    }
    window.history.replaceState(null, '', '/dqm4/build');
  }, [fromTrait, dict]);

  const monster = draft.monster ? (dict.monsters.get(draft.monster) ?? null) : null;
  const used = slotsOf(members);
  const duplicate = members.some((m) => m.monster === draft.monster);
  const fits = used + slotsOf([draft]) <= PARTY_SLOTS;
  const full = draft.skills.length >= MAX_SKILLS;

  const toggleSkill = (name: string) => {
    const on = draft.skills.includes(name);
    if (!on && full) return;
    const skills = on ? draft.skills.filter((s) => s !== name) : [...draft.skills, name];
    setDraft({ skills });
    announce(
      on
        ? `${name}を外しました`
        : `スキルを${name}に決めました（${skills.length}/${MAX_SKILLS}）。手に入れ方は4番に出ます`,
    );
  };

  const addMember = () => {
    if (!draft.monster || duplicate || !fits) return;
    const next: BuildMember = { monster: draft.monster, size: draft.size, skills: draft.skills, raise: draft.raise };
    save({ members: [...members, next], draft: EMPTY_DRAFT });
    announce(`${next.monster}をPTに入れました（${slotsOf([...members, next])}/${PARTY_SLOTS}枠）`);
    toStep('PT');
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/dqm4" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--action)]">
          <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
          DQM4 じてん
        </Link>
        <h1 className="text-lg font-bold">対戦PTを組む</h1>
        <p className="text-xs text-[var(--muted)] [word-break:auto-phrase]">
          特性 → モンスター → 特技・スキル → 手に入れ方 → 系統ボーナス の順に、1体ずつ決めます。途中の内容は残ります。
        </p>
      </div>

      <PartyCard
        dict={dict}
        members={members}
        go={go}
        onRemove={(name) => {
          save({ ...state, members: members.filter((m) => m.monster !== name) });
          announce(`${name}をPTから外しました`);
          toStep('PT');
        }}
        onEdit={(m) => {
          save({
            members: members.filter((x) => x.monster !== m.monster),
            draft: { ...EMPTY_DRAFT, monster: m.monster, size: m.size, skills: m.skills, raise: m.raise },
          });
          toStep('②');
        }}
      />

      <Step no="①" title="欲しい特性">
        <TraitStep dict={dict} draft={draft} setDraft={setDraft} />
      </Step>

      <Step no="②" title={monster ? '決めたモンスター' : '比べてモンスターを決める'}>
        {monster ? (
          <>
            <Candidate dict={dict} monster={monster} draft={draft} basis="base" sort={null} go={go} />
            <p className="text-xs text-[var(--muted)]">数字は基礎値です。</p>
            <button type="button" className="btn btn-outline self-start text-sm" onClick={() => setDraft({ monster: null })}>
              選び直す
            </button>
          </>
        ) : (
          <CompareStep
            key={draft.traits.join('/')}
            dict={dict}
            draft={draft}
            go={go}
            onChoose={(name) => {
              setDraft({ monster: name });
              announce(`${name}に決めました。次はスキルです`);
              toStep('③');
            }}
          />
        )}
      </Step>

      <Step no="③" title="欲しい特技からスキルを決める">
        <p className="text-sm">
          決めたスキル{' '}
          <span className="font-bold tabular-nums">
            {draft.skills.length}/{MAX_SKILLS}
          </span>
        </p>
        {draft.skills.length > 0 && (
          <ul className="flex flex-wrap gap-x-1.5 gap-y-2">
            {draft.skills.map((s) => (
              <li key={s}>
                <button type="button" className="btn btn-outline min-h-11 gap-1.5 px-3 text-sm" onClick={() => toggleSkill(s)}>
                  {s}
                  <span aria-hidden>×</span>
                  <span className="sr-only">を外す</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {monster?.skill && dict.skills.has(monster.skill) && !draft.skills.includes(monster.skill) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              <span className="text-[var(--muted)]">{monster.name}がはじめから持つスキル：</span>
              <Link href={entryHref('skill', monster.skill)} className="locate-link font-semibold">
                {monster.skill}
              </Link>
            </span>
            <button
              type="button"
              className="btn btn-outline text-sm"
              disabled={full}
              onClick={() => toggleSkill(monster.skill!)}
            >
              これも使う
            </button>
          </div>
        )}
        <MoveFinder
          dict={dict}
          selected={draft.moves}
          mode={draft.mode}
          onChange={(moves, mode) => setDraft({ moves, mode })}
          picked={draft.skills}
          onPick={toggleSkill}
          pickFull={full}
        />
      </Step>

      <Step no="④" title="スキルの手に入れ方">
        {draft.skills.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">③でスキルを決めると、持っているモンスターと作り方が出ます。</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {draft.skills.map((s) => (
              <li key={s} className="py-3 first:pt-0 last:pb-0">
                {monster?.skill === s && (
                  <p className="mb-1 text-sm font-semibold">{monster.name}がはじめから持っています。</p>
                )}
                <SkillSourceView source={skillSource(dict, s)} go={go} />
              </li>
            ))}
          </ul>
        )}
      </Step>

      <Step no="⑤" title="上げたい能力と系統ボーナス">
        {monster ? (
          <LineagePlanner
            key={monster.name}
            dict={dict}
            monster={monster}
            size={draft.size}
            value={draft.raise}
            onChange={(raise) => setDraft({ raise })}
            wantedSkills={draft.skills}
            go={go}
          />
        ) : (
          <p className="text-sm text-[var(--muted)]">②でモンスターを決めると、親と祖父母の系統を相談できます。</p>
        )}
      </Step>

      <div className="flex flex-col items-start gap-2">
        <button type="button" className="btn btn-primary" disabled={!monster || duplicate || !fits} onClick={addMember}>
          {monster ? `${monster.name}（${draft.size}）をPTに入れる` : 'PTに入れる（②でモンスターを決めてから）'}
        </button>
        {monster && duplicate && <p className="text-sm text-[var(--muted)]">{monster.name}はもうPTにいます。</p>}
        {monster && !duplicate && !fits && (
          <p className="text-sm text-[var(--muted)]">
            枠が足りません（今{used}/{PARTY_SLOTS}枠。L サイズは2枠使います）。
          </p>
        )}
      </div>
    </div>
  );
}

/** 決まった PT と、対戦ノートへの保存 */
function PartyCard({
  dict,
  members,
  go,
  onRemove,
  onEdit,
}: {
  dict: Dq4Dictionary;
  members: BuildMember[];
  go: Go;
  onRemove: (name: string) => void;
  onEdit: (m: BuildMember) => void;
}) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const nameId = useId();
  const noteRaw = useSyncExternalStore(subscribeNote, getNoteSnapshot, getNoteServerSnapshot);
  const saveParty = () => {
    const title = name.trim() || members.map((m) => m.monster).join('・');
    try {
      saveNote(
        upsertParty(noteFromSnapshot(noteRaw), {
          id: newId(),
          name: title,
          members: members.map((m) => ({ name: m.monster, size: m.size })),
          createdAt: new Date().toISOString(),
        }),
      );
    } catch {
      setMessage('保存できませんでした。ブラウザの空き容量を確かめてください。');
      announce('保存できませんでした');
      return;
    }
    setMessage(`対戦ノートに構築「${title}」を保存しました。`);
    announce(`対戦ノートに構築「${title}」を保存しました`);
    setName('');
  };
  return (
    <Step no="PT" title={`${slotsOf(members)}/${PARTY_SLOTS}枠`}>
      {members.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">まだ決まっていません。①から1体ずつ決めていきます。</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-[var(--border)]">
            {members.map((m) => (
              <li key={m.monster} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
                <MonsterChip monster={dict.monsters.get(m.monster)!} go={go} note={`${m.size}サイズ`} />
                <span className="min-w-0 flex-1 text-sm">
                  {m.skills.length > 0 ? m.skills.join('・') : <span className="text-[var(--muted)]">スキル未定</span>}
                  {m.raise.main && (
                    <span className="ml-2 text-xs text-[var(--muted)]">
                      上げる：{STAT_LABEL[m.raise.main]}
                      {m.raise.sub && `・${STAT_LABEL[m.raise.sub]}`}（{m.raise.nature}）
                    </span>
                  )}
                </span>
                <span className="flex gap-2">
                  <button type="button" className="btn btn-outline text-sm" onClick={() => onEdit(m)}>
                    直す<span className="sr-only">：{m.monster}</span>
                  </button>
                  <button type="button" className="btn btn-ghost text-sm" onClick={() => onRemove(m.monster)}>
                    外す<span className="sr-only">：{m.monster}</span>
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <Link href="/dqm4/speed" className="btn btn-outline self-start text-sm">
            このPTの行動順を調べる
          </Link>
          <div className="flex flex-col gap-1">
            <label htmlFor={nameId} className="text-xs text-[var(--muted)]">
              構築の名前（空ならモンスターの名前）
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id={nameId}
                autoComplete="off"
                className="field min-w-0 flex-1 text-base"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={saveParty}>
                対戦ノートに保存
              </button>
            </div>
            <p className="text-xs text-[var(--muted)]">
              対戦ノートに残るのはモンスターとサイズです（スキルはこの画面に残ります）。
            </p>
            {message && <p className="text-sm">{message}</p>}
          </div>
        </>
      )}
    </Step>
  );
}
