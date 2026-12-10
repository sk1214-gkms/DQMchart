'use client';
// 1試合の記録。対戦の合間にスマホで20秒ほどで入れられることを目標にしている。
// 相手を選ぶ → 勝ち／負けを押す、の2手で保存する。理由やメモは開いたときだけ入れる。
//
// - 勝ち／負けは、相手を1体以上選ぶと画面の下に固定する（理由欄を開いても押せるように）。
//   ただし名前を打っている間は固定しない（キーボードで狭くなった画面で、候補の上に重ならないように）
// - 書きかけ（相手・理由・メモ）は保存しておき、タブの切り替えや再読み込みでも消えない
// - 保存したら画面の下にトーストを出し、取り消し・勝ち負けの入れ替え・理由の追加ができる
// - 直近の記録は、行を押すと勝ち負け・理由・メモを後から直せる（MatchHistory）
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent, RefObject } from 'react';
import { familyColor, familyOnColor } from '@/components/MonsterBadges';
import { FamilyIcon } from '@/components/FamilyIcon';
import { Icon } from '@/components/Icon';
import { MatchHistory } from '@/components/battle/MatchHistory';
import type { MatchEdit } from '@/components/battle/MatchHistory';
import { ResultBadge, rankLabel } from '@/components/battle/MatchParts';
import { CloseIcon, MonsterChip } from '@/components/battle/MonsterChip';
import { MonsterInput } from '@/components/battle/MonsterInput';
import { announce } from '@/lib/announce';
import type { SeedMonster } from '@/lib/battle/monsters';
import { lookupMonster, needsRegistration } from '@/lib/battle/monsters';
import { frequentGroups, headToHead, recentOpponents, slotsUsed, toggleSlotSize } from '@/lib/battle/stats';
import {
  PARTY_KEY,
  addMatch,
  draftFromMatch,
  getDraftServerSnapshot,
  getDraftSnapshot,
  isDraftEmpty,
  parseDraft,
  registerMonster,
  removeMatch,
  saveDraft,
  subscribeDraft,
  updateMatch,
} from '@/lib/battle/store';
import type { BattleDraft, BattleNote, BattleResult, MatchRecord, MonsterEntry, Slot } from '@/lib/battle/types';
import { FAMILY_NAMES, LOSS_TAGS, MATCH_RANKS, PARTY_SLOTS, emptyDraft } from '@/lib/battle/types';
import { useStoredValue } from '@/lib/useStoredValue';

/**
 * トーストを出しておく時間。トーストの中を押すたびに数え直す。
 * 負けは理由を付ける時間を見込んで長めにする
 */
const TOAST_MS = { win: 6000, lose: 10000 } as const;
const TOAST_ID = 'battle-saved-toast';
/** バーを避けて持ち上げても、トーストに残す高さ（これより狭くなるなら、持ち上げる量を抑える） */
const TOAST_MIN_H = 160;

/**
 * 押してもフォーカスを動かさない（勝ち／負けのバー用）。
 * スマホで入力欄にフォーカスがあるとタブバーが隠れ、バーは画面の一番下にある。押した瞬間に入力欄から
 * フォーカスが外れるとタブバーが戻ってバーが 56px 上がり、指を離した位置にボタンが無くなって押せない。
 * 保存したらトーストへフォーカスを移すので、ここで動かさなくてよい
 */
const keepFocus = (e: MouseEvent) => e.preventDefault();

/** 描画が終わってからフォーカスを移す（差し替わった部品の後に移すため） */
function focusLater(target: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => target()?.focus());
}

/** 一覧の index 番目のボタン（消えて詰まったら、その位置に来たもの・最後のもの） */
function buttonAt(container: RefObject<HTMLElement | null>, index: number, selector = 'button') {
  const list = container.current?.querySelectorAll<HTMLElement>(selector);
  if (!list || list.length === 0) return null;
  return list[Math.min(index, list.length - 1)];
}

interface Saved {
  id: string;
  /**
   * 負けたときの理由。トーストで付け外しした分も含む
   * （勝ちに直して、また負けに戻したときと、取り消して書きかけに戻すときに使う）
   */
  tags: string[];
}

function SavedToast({
  match,
  avoid,
  avoidActive,
  onUndo,
  onFlip,
  onToggleTag,
  onClose,
}: {
  match: MatchRecord;
  /** 重ならないようにする部品（勝ち／負けのバー）。重なるときはその上に出す */
  avoid: RefObject<HTMLElement | null>;
  /**
   * バーを避けるか。相手が空でバーが押せないときは避けない
   * （理由のチップを並べて背が高くなったトーストを持ち上げると、次の相手の入力欄まで隠れるため）
   */
  avoidActive: boolean;
  onUndo: () => void;
  onFlip: () => void;
  onToggleTag: (tag: string) => void;
  onClose: () => void;
}) {
  const undoRef = useRef<HTMLButtonElement>(null);
  const toastRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  const [tick, setTick] = useState(0);
  const [hover, setHover] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  // 指（やマウスのボタン）で中に触れている間。理由のチップを選んでいる途中で消えないように
  const [pressed, setPressed] = useState(false);
  const tagsLabel = useId();
  // マウスを載せている間・中に触れている間・キーボードで中を操作している間は消さない
  const paused = hover || keyboardFocus || pressed;
  const duration = TOAST_MS[match.result];

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    undoRef.current?.focus({ preventScroll: true });
  }, [match.id]);

  // 勝ち／負けのバーは、画面の下に固定されていることも、フォームの途中に止まっていることもある。
  // 実際の位置を測って、トーストのいつもの位置と重なるときだけ、バーの上まで持ち上げる。
  // ただし画面の上（ヘッダーの下）からはみ出さないよう、持ち上げる量は TOAST_MIN_H を残す分までにする
  // （拡大表示や横向きで画面が低いとき。中身は max-height の中でスクロールする）
  useLayoutEffect(() => {
    const place = () => {
      const el = toastRef.current;
      if (!el) return;
      const cur = parseFloat(el.style.getPropertyValue('--lift')) || 0;
      const r = el.getBoundingClientRect();
      const bottom = r.bottom + cur;
      const top = bottom - el.scrollHeight;
      const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
      const maxLift = Math.max(0, bottom - headerH - 12 - TOAST_MIN_H);
      const b = avoidActive ? avoid.current?.getBoundingClientRect() : undefined;
      const lift = b && b.bottom > top && b.top < bottom ? Math.min(bottom - b.top + 8, maxLift) : 0;
      if (Math.abs(lift - cur) > 0.5) el.style.setProperty('--lift', `${lift}px`);
    };
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  });

  // 触れていた指を離したら、そこから数え直す。指でスクロールすると pointercancel が先に来るので、
  // タッチは touchend（指を離したとき）まで待つ
  useEffect(() => {
    if (!pressed) return;
    const release = () => setPressed(false);
    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') release();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('touchend', release);
    window.addEventListener('touchcancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('touchend', release);
      window.removeEventListener('touchcancel', release);
    };
  }, [pressed]);

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => closeRef.current(), duration);
    return () => window.clearTimeout(t);
  }, [paused, tick, match.id, duration]);

  // Esc で閉じる（フォーカスがトーストの外にあっても。ほかの部品が Esc を使ったときは閉じない）
  // 日本語入力の変換を Esc で取り消しただけのときは閉じない
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // フォーカスがトーストの外へ移ったら閉じる（Tab で先へ進んだ・次の相手の入力欄を押したなど）。
  // 開いたままだと、画面の下に重なって、フォーカスした行や入力欄を隠すため。
  // 閉じても移った先のフォーカスはそのまま（closeToast はトーストの中にあったときだけ動かす）
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = toastRef.current;
      if (!el || !(e.target instanceof Node) || el.contains(e.target)) return;
      closeRef.current();
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  const names = match.opponents.map((o) => o.name).join('・');

  return (
    <section
      ref={toastRef}
      id={TOAST_ID}
      aria-label="保存した記録"
      className="fixed inset-x-3 z-30 mx-auto flex max-w-md flex-col gap-2 overflow-y-auto overscroll-contain rounded-xl border p-3"
      style={{
        // タブバーが無いとき（横向き・入力中）も、iPhone の画面下のホームバーには重ねない
        bottom: 'calc(max(var(--bottom-nav-h), env(safe-area-inset-bottom)) + 12px + var(--lift, 0px))',
        // 横向きなど背の低い画面では、ヘッダーに潜らないよう中をスクロールさせる
        maxHeight:
          'calc(100dvh - var(--header-h) - max(var(--bottom-nav-h), env(safe-area-inset-bottom)) - 24px - var(--lift, 0px))',
        background: 'var(--surface)',
        borderColor: 'var(--border)',
        boxShadow: 'var(--shadow-overlay)',
      }}
      onClickCapture={() => setTick((t) => t + 1)}
      onPointerDown={() => setPressed(true)}
      onScroll={() => setTick((t) => t + 1)}
      onPointerEnter={(e) => setHover(e.pointerType === 'mouse')}
      onPointerLeave={() => setHover(false)}
      onFocus={(e) => setKeyboardFocus(e.target.matches(':focus-visible'))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboardFocus(false);
      }}
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-sm leading-6">
          <ResultBadge result={match.result} />
          <span className="mx-1.5 font-semibold">{names}</span>
          {match.rank && <span className="whitespace-nowrap">（{rankLabel(match.rank)}）</span>}
          <span className="whitespace-nowrap text-[var(--muted)]">を記録しました</span>
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="お知らせを閉じる"
          className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button ref={undoRef} type="button" className="btn btn-outline text-sm" onClick={onUndo}>
          取り消す
        </button>
        <button type="button" className="btn btn-outline text-sm" onClick={onFlip}>
          {match.result === 'win' ? '負けに直す' : '勝ちに直す'}
        </button>
      </div>
      {match.result === 'lose' && (
        <div className="flex flex-col gap-0.5">
          <span id={tagsLabel} className="text-xs text-[var(--muted)]">
            負けた理由を付ける（押すとこの記録に付きます）
          </span>
          {/* 横にスクロールさせず、折り返して全部見せる（行の間は 8px。押せる範囲の 44px が上下で重ならない） */}
          <div role="group" aria-labelledby={tagsLabel} className="flex flex-wrap gap-x-1.5 gap-y-2 py-1">
            {LOSS_TAGS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={match.tags.includes(t)}
                className="chip-toggle whitespace-nowrap"
                onClick={() => onToggleTag(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-[var(--muted)]">あとからでも「直近の記録」で直せます。</p>
    </section>
  );
}

export function RecordPanel({
  note,
  seeds,
  commit,
  onGoToParty,
}: {
  note: BattleNote;
  seeds: SeedMonster[];
  commit: (next: BattleNote) => boolean;
  /** 構築が1件も無いとき、構築タブへ移る */
  onGoToParty: () => void;
}) {
  const rawDraft = useSyncExternalStore(subscribeDraft, getDraftSnapshot, getDraftServerSnapshot);
  const draft = useMemo(() => parseDraft(rawDraft), [rawDraft]);
  const { opponents, tags, memo } = draft;
  // 同じ操作の中で続けて書き換えても前の変更を消さないよう、保存済みの最新から作る
  const setDraft = (patch: Partial<BattleDraft>) =>
    saveDraft({ ...parseDraft(getDraftSnapshot()), ...patch });

  const [slotError, setSlotError] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  // 名前を打っている間は候補だけを見せる（キーボードで狭い画面に、ほかの選び方まで並べない）
  const [typing, setTyping] = useState(false);
  const [partyId, setPartyId] = useStoredValue(PARTY_KEY, (v) => note.parties.some((p) => p.id === v));
  const [rank, setRank] = useStoredValue('battle-rank-v1', (v) => MATCH_RANKS.includes(v));
  const partySelectId = useId();
  const rankSelectId = useId();

  const inputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const winRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLUListElement>(null);
  const groupsRef = useRef<HTMLDivElement>(null);
  const recentRef = useRef<HTMLDivElement>(null);

  const info = (name: string) => lookupMonster(name, note.monsters, seeds);
  const used = slotsUsed(opponents);
  const full = used >= PARTY_SLOTS;
  const hasOpp = opponents.length > 0;
  // 勝ち／負けを画面の下に固定するか。名前を打っている間は、候補の上に重ならないよう固定しない
  const barFixed = hasOpp && !typing;
  const slotFullMessage = `枠が足りません（${PARTY_SLOTS}枠まで。L サイズは2枠使います）`;

  /** 枠に入るなら相手を足す。足せたら足した後の枠数、足せなければ null */
  const tryAdd = (incoming: Slot[]): number | null => {
    const cur = parseDraft(getDraftSnapshot()).opponents;
    const fresh = incoming.filter((s) => !cur.some((o) => o.name === s.name));
    if (fresh.length === 0) return null;
    const next = [...cur, ...fresh];
    const n = slotsUsed(next);
    if (n > PARTY_SLOTS) {
      setSlotError(slotFullMessage);
      announce(slotFullMessage);
      return null;
    }
    setSlotError('');
    setDraft({ opponents: next });
    announce(`${fresh.map((s) => s.name).join('・')}を入れました（${n}/${PARTY_SLOTS}枠）`);
    return n;
  };

  /** 名前を打って選んだとき。入力欄へのフォーカスは MonsterInput が戻す */
  const addTyped = (name: string, entry: MonsterEntry) => {
    const n = tryAdd([{ name, size: entry.size }]);
    if (n === null) return;
    // 一覧に無い名前や、一覧と違う系統を選んだときだけ辞書に覚えさせる
    if (needsRegistration(name, entry, note.monsters, seeds)) commit(registerMonster(note, name, entry));
    // 4枠埋まったら入力欄は使えなくなるので、次に押す「勝ち」へ
    if (n >= PARTY_SLOTS) focusLater(() => winRef.current);
  };

  /**
   * 最近の相手・組み合わせのチップから足したとき（辞書には登録しない）。
   * 押したチップは消えるので、同じ位置に来たチップへフォーカスを移す（入力欄に移すとスマホでキーボードが開く）
   */
  const addFromChips = (slots: Slot[], container: RefObject<HTMLElement | null>, index: number) => {
    const n = tryAdd(slots);
    if (n === null) return;
    focusLater(() => (n >= PARTY_SLOTS ? winRef.current : (buttonAt(container, index) ?? headingRef.current)));
  };

  const removeOpponent = (name: string, index: number) => {
    setSlotError('');
    setDraft({ opponents: opponents.filter((o) => o.name !== name) });
    announce(`${name}を外しました`);
    focusLater(() => buttonAt(selectedRef, index, 'button[aria-label$="を外す"]') ?? headingRef.current);
  };

  /** 相手の1体のサイズを切り替える（タネで個体ごとに変えられるため、試合ごとに持つ） */
  const toggleSize = (index: number) => {
    const next = toggleSlotSize(opponents, index);
    if (!next) {
      setSlotError(slotFullMessage);
      announce(slotFullMessage);
      return;
    }
    setSlotError('');
    setDraft({ opponents: next });
  };

  const save = (result: BattleResult) => {
    if (!hasOpp) return;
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
    setSaved({ id: next.matches[next.matches.length - 1].id, tags });
    saveDraft(emptyDraft());
    setSlotError('');
    setDetailsOpen(false);
    announce(
      `${result === 'win' ? '勝ち' : '負け'}で記録しました。${opponents.map((o) => o.name).join('・')}${
        rank ? `（${rankLabel(rank)}）` : ''
      }`,
    );
  };

  const savedMatch = saved ? note.matches.find((m) => m.id === saved.id) : undefined;

  // 勝ち／負けのバーを画面の下に固定している間は、その高さを --sticky-bar-h に入れる。
  // html の scroll-padding-bottom に入っていて、Tab で進んだフォーカスがバーの下に隠れないようにする（WCAG 2.4.11）。
  // 固定をやめたとき（名前を打ち始めた・保存して相手が空になった）と、画面を離れたときは外す
  useEffect(() => {
    const el = barRef.current;
    const root = document.documentElement;
    if (!barFixed || !el) return;
    const set = () => root.style.setProperty('--sticky-bar-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--sticky-bar-h');
    };
  }, [barFixed]);

  /**
   * 取り消したら、保存前の相手・理由・メモに戻す（入れ直さなくて済むように）。
   * 保存したあとトーストで付け外しした理由も、付け外ししたあとの形で戻す。
   * ただし次の試合の入力をもう始めていたら、そちらを消さないよう、書きかけはそのままにする
   */
  const undo = () => {
    if (!saved || !savedMatch) return;
    if (!commit(removeMatch(note, saved.id))) return;
    const restore = isDraftEmpty(parseDraft(getDraftSnapshot()));
    if (restore) saveDraft(draftFromMatch(savedMatch, saved.tags));
    setSaved(null);
    announce(
      restore
        ? '記録を取り消しました。相手・理由・メモを保存前に戻しました。'
        : '記録を取り消しました。入力中の相手はそのままです。',
    );
    headingRef.current?.focus();
  };

  const flip = () => {
    if (!saved || !savedMatch) return;
    const result: BattleResult = savedMatch.result === 'win' ? 'lose' : 'win';
    if (commit(updateMatch(note, saved.id, { result, tags: result === 'lose' ? saved.tags : [] }))) {
      announce(`${result === 'win' ? '勝ち' : '負け'}に直しました。`);
    }
  };

  const toggleSavedTag = (tag: string) => {
    if (!saved || !savedMatch) return;
    const nextTags = saved.tags.includes(tag) ? saved.tags.filter((t) => t !== tag) : [...saved.tags, tag];
    if (commit(updateMatch(note, saved.id, { tags: nextTags }))) {
      setSaved({ ...saved, tags: nextTags });
      announce(saved.tags.includes(tag) ? `理由「${tag}」を外しました` : `理由「${tag}」を付けました`);
    }
  };

  /** 直近の記録で直したのが、トーストに出ている試合なら、トーストの理由も合わせる */
  const onHistoryEdited = (id: string, edit: MatchEdit) => {
    if (saved?.id === id && edit.result === 'lose') setSaved({ ...saved, tags: edit.tags });
  };

  const onHistoryDeleted = (id: string) => {
    if (saved?.id === id) setSaved(null);
  };

  const closeToast = () => {
    const inside = document.activeElement?.closest(`#${TOAST_ID}`);
    setSaved(null);
    // トーストの中にフォーカスがあったら、次の試合の入力の頭へ
    if (inside) headingRef.current?.focus({ preventScroll: true });
  };

  const recent = recentOpponents(note.matches).filter((s) => !opponents.some((o) => o.name === s.name));
  const groups = useMemo(() => frequentGroups(note.matches), [note.matches]);
  const groupChoices = groups
    .map((g) => ({ ...g, rest: g.members.filter((m) => !opponents.some((o) => o.name === m.name)) }))
    .filter((g) => g.rest.length > 0 && slotsUsed([...opponents, ...g.rest]) <= PARTY_SLOTS)
    // 選んだ相手を含む組み合わせを先に（並べ替えは安定なので、同じ側の中は回数の多い順のまま）
    .sort((a, b) => Number(b.rest.length < b.members.length) - Number(a.rest.length < a.members.length))
    .slice(0, 3);


  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[28rem_minmax(0,1fr)] lg:items-start">
      <section className="card flex flex-col gap-3" aria-label="1試合の記録">
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            {note.parties.length === 0 ? (
              <>
                <span className="font-bold">自分の構築</span>
                <button
                  type="button"
                  className="btn btn-outline justify-between px-3 text-sm"
                  onClick={onGoToParty}
                >
                  構築を登録する
                  <Icon name="chevron-right" className="h-4 w-4 shrink-0" />
                </button>
              </>
            ) : (
              <>
                <label htmlFor={partySelectId} className="font-bold">
                  自分の構築
                </label>
                <select
                  id={partySelectId}
                  className="field"
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                >
                  <option value="">選ばない</option>
                  {note.parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <label htmlFor={rankSelectId} className="font-bold">
              ランク <span className="font-normal text-[var(--muted)]">（任意）</span>
            </label>
            <select id={rankSelectId} className="field" value={rank} onChange={(e) => setRank(e.target.value)}>
              <option value="">入れない</option>
              {MATCH_RANKS.map((r) => (
                <option key={r} value={r}>
                  {rankLabel(r)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold">
              相手のモンスター
            </h2>
            <span className="whitespace-nowrap text-xs tabular-nums text-[var(--muted)]">
              {used}/{PARTY_SLOTS}枠
            </span>
          </div>
          {hasOpp && (
            <ul ref={selectedRef} className="flex flex-col gap-1.5" aria-label="選んだ相手">
              {opponents.map((o, i) => {
                const h = headToHead(note.matches, o.name);
                return (
                  <li key={o.name} className="flex flex-col gap-0.5">
                    <MonsterChip
                      info={info(o.name)}
                      name={o.name}
                      size={o.size}
                      wide
                      onToggleSize={() => toggleSize(i)}
                      onRemove={() => removeOpponent(o.name, i)}
                    />
                    {h.total > 0 && (
                      <p className="pl-3 text-xs text-[var(--muted)]">
                        この相手に{' '}
                        <span className="font-bold tabular-nums text-[var(--foreground)]">
                          {h.wins}勝{h.losses}敗
                        </span>
                        {h.lastLossReason && <>・前回の負けた理由：{h.lastLossReason}</>}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {slotError && (
            // 読み上げは announce() で行う（role="alert" も付けると同じ文が2回読まれる）
            <p className="text-sm" style={{ color: 'var(--status-ng)' }}>
              {slotError}
            </p>
          )}
          <MonsterInput
            label="相手のモンスター名"
            dict={note.monsters}
            seeds={seeds}
            exclude={opponents.map((o) => o.name)}
            disabled={full}
            onAdd={addTyped}
            onSubmitEmpty={() => (hasOpp ? winRef.current : inputRef.current)?.focus()}
            onTypingChange={setTyping}
            inputRef={inputRef}
          />
          {groupChoices.length > 0 && !full && !typing && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--muted)]">よく見る組み合わせ（押すとまとめて入ります）</span>
              <div ref={groupsRef} className="flex flex-col items-start gap-1.5">
                {groupChoices.map((g, gi) => (
                  <button
                    key={g.members.map((m) => m.name).join('|')}
                    type="button"
                    onClick={() => addFromChips(g.rest, groupsRef, gi)}
                    className="btn btn-outline min-h-11 max-w-full justify-start gap-1.5 rounded-full py-1 pl-1.5 pr-2 text-sm"
                  >
                    <span className="sr-only">まとめて入れる：</span>
                    <span aria-hidden className="flex shrink-0 -space-x-1">
                      {g.members.map((m) => {
                        const fi = info(m.name);
                        return (
                          <span
                            key={m.name}
                            className="family-chip h-6 w-6 ring-2 ring-[var(--surface)]"
                            style={{
                              background: fi ? familyColor(fi.familyId) : 'var(--muted)',
                              color: fi ? familyOnColor(fi.familyId) : 'var(--surface)',
                            }}
                          >
                            {fi && <FamilyIcon familyId={fi.familyId} className="h-3.5 w-3.5" />}
                          </span>
                        );
                      })}
                    </span>
                    <span className="min-w-0 truncate font-semibold">
                      {g.members.map((m, mi) => {
                        const fi = info(m.name);
                        return (
                          <span key={m.name}>
                            {mi > 0 && <span className="font-normal text-[var(--muted)]">＋</span>}
                            {m.name}
                            {/* L サイズの書き方はチップと同じバッジにそろえる */}
                            {m.size === 'L' && (
                              <span aria-hidden className="badge ml-0.5 px-1 leading-4">
                                L
                              </span>
                            )}
                            <span className="sr-only">
                              （{fi ? FAMILY_NAMES[fi.familyId] : '系統未登録'}
                              {m.size === 'L' ? '・L サイズ' : ''}）
                            </span>
                          </span>
                        );
                      })}
                    </span>
                    <span className="badge shrink-0 tabular-nums">{g.count}回</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {recent.length > 0 && !full && !typing && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--muted)]">最近当たった相手（前回のサイズで入ります）</span>
              <div ref={recentRef} className="flex flex-wrap gap-1.5">
                {recent.map((s, i) => (
                  <MonsterChip
                    key={s.name}
                    info={info(s.name)}
                    name={s.name}
                    size={s.size}
                    compact
                    onClick={() => addFromChips([s], recentRef, i)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <details
          open={detailsOpen}
          onToggle={(e) => setDetailsOpen(e.currentTarget.open)}
          className="rounded-lg border"
          style={{ borderColor: 'var(--border)' }}
        >
          <summary className="cursor-pointer px-3 py-3 text-sm font-bold">
            負けた理由・メモを付ける{tags.length + (memo.trim() ? 1 : 0) > 0 && '（入力あり）'}
          </summary>
          <div className="flex flex-col gap-3 px-3 pb-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--muted)]">負けた理由（「負け」で保存したときだけ記録します）</span>
              <div className="flex flex-wrap gap-x-1.5 gap-y-2">
                {LOSS_TAGS.map((t) => {
                  const on = tags.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDraft({ tags: on ? tags.filter((x) => x !== t) : [...tags, t] })}
                      className="chip-toggle"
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
                onChange={(e) => setDraft({ memo: e.target.value })}
                placeholder="例: 初手で眠らされて立て直せなかった"
              />
            </label>
          </div>
        </details>

        {/*
          相手を選んだら画面の下に固定する（理由欄を開いても、スクロールせずに押せるように）。
          名前を打っている間は固定しない（キーボードで画面が低くなると、固定したバーが候補に重なり、
          候補を押したつもりで「勝ち」が押されてしまうため）
        */}
        <div
          ref={barRef}
          className={`-mx-4 -mb-4 mt-1 rounded-b-xl px-4 pb-4 pt-3 ${
            barFixed ? 'sticky z-20 border-t sm:pb-[calc(1rem+env(safe-area-inset-bottom))]' : ''
          }`}
          style={
            barFixed
              ? {
                  bottom: 'var(--bottom-nav-h)',
                  background: 'var(--surface)',
                  borderColor: 'var(--border)',
                  boxShadow: 'var(--shadow-raised)',
                }
              : undefined
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              ref={winRef}
              type="button"
              className="btn h-14 text-lg font-bold text-white"
              style={{ background: 'var(--status-ok)' }}
              disabled={!hasOpp}
              onMouseDown={keepFocus}
              onClick={() => save('win')}
            >
              <span aria-hidden>○</span> 勝ち
            </button>
            <button
              type="button"
              className="btn h-14 text-lg font-bold text-white"
              style={{ background: 'var(--status-ng)' }}
              disabled={!hasOpp}
              onMouseDown={keepFocus}
              onClick={() => save('lose')}
            >
              <span aria-hidden>×</span> 負け
            </button>
          </div>
          {!hasOpp && (
            <p className="mt-2 text-xs text-[var(--muted)]">相手のモンスターを1体以上選ぶと保存できます。</p>
          )}
        </div>
      </section>

      <MatchHistory
        note={note}
        info={info}
        commit={commit}
        onEdited={onHistoryEdited}
        onDeleted={onHistoryDeleted}
      />

      {saved && savedMatch && (
        <SavedToast
          match={savedMatch}
          avoid={barRef}
          avoidActive={hasOpp}
          onUndo={undo}
          onFlip={flip}
          onToggleTag={toggleSavedTag}
          onClose={closeToast}
        />
      )}
    </div>
  );
}
