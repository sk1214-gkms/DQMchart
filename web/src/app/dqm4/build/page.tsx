'use client';
// 対戦PTを組む。ゲームの「パーティ編成」と同じく、4枠を直接編集する。
// - 上: 編成表（4枠がいつも見える）
// - 左: 編成中の1体のシート（決めたこと全部）
// - 右: 選ぶ画面（モンスター・スキル・育て方）。スマホでは、シートの行を押すと選ぶ画面に切り替わり、選ぶと戻る
// 選ぶ画面は URL（?p=）に残すので、スマホの「戻る」で閉じられる。
import { Suspense, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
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
import { EMPTY_RAISE, MAX_SKILLS, PARTY_SLOTS, fits, patchMember, putMonster, removeMember, slotsOf } from '@/lib/dqm4/build';
import type { BuildMember } from '@/lib/dqm4/build';
import { traitHoldersBySize } from '@/lib/dqm4/dictionary';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { LineagePlanner } from '../lineage-planner';
import { useSavedSheets } from '../sheet/use-saved';
import { entryHref } from '../views';
import type { Go } from '../views';
import { DictionaryLoading, WithDictionary } from '../with-dictionary';
import { MemberSheet } from './member-sheet';
import type { Panel } from './member-sheet';
import { PartyWindow } from './party-window';
import { PickAccessory } from './pick-accessory';
import { PickMonster } from './pick-monster';
import { PickSkill } from './pick-skill';
import { useBuild } from './use-build';

const HREF = '/dqm4/build';
const WIDE = '(min-width: 1024px)';
const PANELS: Panel[] = ['monster', 'skill', 'raise', 'acc'];

export default function BuildPage() {
  // useSearchParams を使う部分は Suspense で包む（静的に描くページで必要）
  return (
    <Suspense fallback={<DictionaryLoading />}>
      <WithDictionary>{(dict) => <Build dict={dict} />}</WithDictionary>
    </Suspense>
  );
}

function Build({ dict }: { dict: Dq4Dictionary }) {
  const router = useRouter();
  const params = useSearchParams();
  const [state, update] = useBuild(dict);
  const { members, active, find } = state;
  const member = members[active] as BuildMember | undefined;
  const opened = PANELS.find((p) => p === params.get('p')) ?? null;
  const go: Go = (kind, name) => router.push(entryHref(kind, name));

  // PC は選ぶ画面をいつも出す。開いていなければ、次に決めるところを出す
  const next: Panel = !member ? 'monster' : member.skills.length < MAX_SKILLS ? 'skill' : 'raise';
  const panel: Panel = !member ? 'monster' : (opened ?? next);
  // スマホで選ぶ画面を出すか（1体もいないときは、最初からモンスターを選ぶ画面にする）
  const picking = opened !== null || !member;

  // 選ぶ画面を開く（URL を足すので、戻るで閉じられる）
  const pushed = useRef(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const open = (p: Panel) => {
    if (opened) window.history.replaceState(null, '', `${HREF}?p=${p}`);
    else {
      pushed.current = true;
      window.history.pushState(null, '', `${HREF}?p=${p}`);
    }
    if (!window.matchMedia(WIDE).matches) window.scrollTo({ top: 0 });
  };
  const close = () => {
    if (!opened) return;
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, '', HREF);
    pushed.current = false;
    if (!window.matchMedia(WIDE).matches) window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (opened && !window.matchMedia(WIDE).matches) headRef.current?.focus({ preventScroll: true });
  }, [opened]);

  // じてんから来たとき: ?t=特性 はその特性で探すところから、?m=モンスター はその1体を空いている枠へ
  const fromTrait = params.get('t');
  const fromMonster = params.get('m');
  useEffect(() => {
    if (!fromTrait && !fromMonster) return;
    if (fromTrait && dict.traits.has(fromTrait)) {
      // その特性を S で使えるモンスターがいなければ、L から始める
      const onlyL = traitHoldersBySize(dict, fromTrait).both.length === 0;
      update((s) => ({ ...s, active: s.members.length, find: { ...s.find, traits: [fromTrait], size: onlyL ? 'L' : s.find.size } }));
      window.history.replaceState(null, '', `${HREF}?p=monster`);
      return;
    }
    const m = fromMonster ? dict.monsters.get(fromMonster) : undefined;
    if (m) {
      update((s) => {
        const there = s.members.findIndex((x) => x.monster === m.name);
        if (there >= 0) return { ...s, active: there };
        const at = { ...s, active: s.members.length };
        const size = m.size === 'L' && fits(s.members, at.active, 'L') ? 'L' : 'S';
        return putMonster(at, m.name, size);
      });
    }
    window.history.replaceState(null, '', HREF);
  }, [fromTrait, fromMonster, dict, update]);

  const title = { monster: 'モンスターを選ぶ', skill: 'スキルを選ぶ', raise: '育て方', acc: 'アクセサリー' }[panel];

  return (
    <div className="flex flex-col gap-4">
      {/* スマホで選ぶ画面を出している間は編成表ごと隠れるので、画面の題名は外に置く */}
      <h1 className="sr-only">対戦PTを組む</h1>
      <div className={`flex-col gap-1 ${picking && member ? 'hidden lg:flex' : 'flex'}`}>
        <PartyHead members={members} />
        <PartyWindow
          dict={dict}
          state={state}
          onSelect={(i) => {
            update((s) => ({ ...s, active: i }));
            if (i === members.length) open('monster');
            else if (opened) window.history.replaceState(null, '', HREF);
          }}
        />
      </div>

      {/* 空いている枠に入れるときは、まだ決めたことが無いので、選ぶ表を画面の幅いっぱいに出す */}
      <div className={member ? 'lg:grid lg:grid-cols-[23rem_minmax(0,1fr)] lg:items-start lg:gap-8' : ''}>
        {/* PC では、右の長い一覧を送っても、決めたことが見えたままにする */}
        <div
          className={`flex-col lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:max-h-[calc(100dvh-var(--header-h)-2rem)] lg:overflow-y-auto lg:overscroll-contain ${
            !member ? 'hidden' : picking ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {member && (
            <MemberSheet
              key={member.monster}
              dict={dict}
              member={member}
              panel={opened ?? (picking ? panel : null)}
              canResize={(size) => fits(members, active, size)}
              onPanel={open}
              onSize={(size) => update((s) => patchMember(s, { size }))}
              onRemoveSkill={(skill) => {
                update((s) => patchMember(s, { skills: s.members[s.active].skills.filter((x) => x !== skill) }));
                announce(`${skill}を外しました`);
              }}
              onRemove={() => {
                update((s) => removeMember(s, s.active));
                announce(`${member.monster}をPTから外しました`);
              }}
              go={go}
            />
          )}
        </div>

        <section aria-labelledby="build-panel" className={`flex-col gap-3 lg:flex ${picking ? 'flex' : 'hidden'}`}>
          <div className="flex items-center gap-2">
            {member && (
              <button type="button" className="min-h-11 pr-1 text-sm underline underline-offset-3 lg:hidden" onClick={close}>
                もどる
              </button>
            )}
            <h2 id="build-panel" ref={headRef} tabIndex={-1} className="shrink-0 text-lg font-bold">
              {title}
            </h2>
            {member && panel !== 'monster' && <span className="truncate text-sm text-[var(--muted)]">{member.monster}</span>}
          </div>
          {panel === 'monster' && (
            <PickMonster
              dict={dict}
              find={find}
              onFind={(patch) => update((s) => ({ ...s, find: { ...s.find, ...patch } }))}
              taken={members.filter((_, i) => i !== active).map((m) => m.monster)}
              canPick={fits(members, active, find.size)}
              onPick={(name) => {
                update((s) => putMonster(s, name, s.find.size));
                announce(`${name}を入れました`);
                close();
              }}
            />
          )}
          {panel === 'skill' && member && (
            <PickSkill
              dict={dict}
              find={find}
              onFind={(patch) => update((s) => ({ ...s, find: { ...s.find, ...patch } }))}
              picked={member.skills}
              own={dict.monsters.get(member.monster)?.skill}
              full={member.skills.length >= MAX_SKILLS}
              onPick={(skill) => {
                const on = member.skills.includes(skill);
                const skills = on ? member.skills.filter((x) => x !== skill) : [...member.skills, skill];
                update((s) => patchMember(s, { skills }));
                announce(on ? `${skill}を外しました` : `${skill}に決めました（${skills.length}/${MAX_SKILLS}）`);
                // スマホは、1つ決めたらシートに戻って埋まったところを見せる
                if (!on && !window.matchMedia(WIDE).matches) close();
              }}
            />
          )}
          {panel === 'acc' && member && (
            <PickAccessory
              key={member.monster}
              dict={dict}
              value={member.acc}
              onChange={(acc) => update((s) => patchMember(s, { acc }))}
            />
          )}
          {panel === 'raise' && member && (
            <LineagePlanner
              key={member.monster}
              dict={dict}
              monster={dict.monsters.get(member.monster)!}
              size={member.size}
              value={member.raise ?? EMPTY_RAISE}
              onChange={(raise) => update((s) => patchMember(s, { raise }))}
              wantedSkills={member.skills}
            />
          )}
        </section>
      </div>
    </div>
  );
}

/** 編成表の見出し: 使った枠の数と、対戦ノートへの保存 */
function PartyHead({ members }: { members: BuildMember[] }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const nameId = useId();
  const noteRaw = useSyncExternalStore(subscribeNote, getNoteSnapshot, getNoteServerSnapshot);
  const [saved] = useSavedSheets();
  const save = () => {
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
      setMessage('保存できませんでした（ブラウザの空き容量が足りません）');
      return;
    }
    setMessage('保存しました');
    announce(`「${title}」を対戦ノートに保存しました`);
    setNaming(false);
    setName('');
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center gap-3">
        <p className="font-bold">
          対戦PT
          <span className="ml-2 text-sm font-normal tabular-nums">
            {slotsOf(members)}/{PARTY_SLOTS}枠
          </span>
        </p>
        {message && <p className="ml-auto truncate text-sm">{message}</p>}
        {(members.length > 0 || saved.length > 0) && !message && (
          <Link href="/dqm4/sheet" className="ml-auto inline-flex min-h-11 items-center text-sm underline underline-offset-3">
            {members.length > 0 ? '構築シート' : `保存したシート（${saved.length}件）`}
          </Link>
        )}
        {members.length > 0 && !message && (
          <button
            type="button"
            className="min-h-11 text-sm underline underline-offset-3"
            aria-expanded={naming}
            onClick={() => setNaming(!naming)}
          >
            対戦ノートに保存
          </button>
        )}
      </div>
      {naming && (
        <form
          className="flex gap-2 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label htmlFor={nameId} className="sr-only">
            構築の名前
          </label>
          <input
            id={nameId}
            autoComplete="off"
            className="field min-w-0 flex-1 text-base"
            placeholder="構築の名前（省略できる）"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary shrink-0">
            保存
          </button>
        </form>
      )}
    </div>
  );
}
