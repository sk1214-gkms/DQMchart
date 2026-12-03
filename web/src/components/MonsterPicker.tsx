'use client';
// モンスター選択UI。
// 主役は名前の入力欄。名前を入れると入力欄のすぐ下に候補（最大8件）が出て、押せばその場で選べる。
// ひらがな・カタカナ・全角半角・空白の違いはならして探す（「だーく」でダーク〜が見つかる）。
// 名前が分からない人向けの「一覧から選ぶ」と「系統・ランクで絞り込む」は、入力欄の横の「一覧」ボタンで開く
// 1つの欄にまとめている（入力欄・絞り込み・一覧が段になって、スマホの最初の画面が選択欄で埋まらないように）。
//
// 選んだモンスターは、ラベルのすぐ下に1行で出す。
// collapseOnSelect を付けると、選んだあとは入力欄と一覧をたたんでこの1行だけにし、行を押すと開いて選び直せる。
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '@/components/Icon';
import { FamilyMark, RankText, acquisitionLabel, familyName } from '@/components/MonsterBadges';
import { announce } from '@/lib/announce';
import { normalizeForSearch } from '@/lib/battle/monsters';
import type { Monster, TitleData } from '@/lib/engine/types';

export function monsterLabel(data: TitleData, monsterId: string): string {
  const m = data.monsters.find((x) => x.id === monsterId);
  if (!m) return monsterId;
  const fam = data.families.find((f) => f.id === m.familyId)?.name ?? m.familyId;
  return `${m.name}（${m.rank}・${fam}）`;
}

/** 集合の要素をトグルする（選択済みなら外す） */
function toggle(set: Set<string>, key: string): Set<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** 名前の候補として入力欄の下に出す数 */
const SUGGEST_LIMIT = 8;

export function MonsterPicker({
  data,
  value,
  onChange,
  label,
  collapseOnSelect = false,
}: {
  data: TitleData;
  value: string;
  onChange: (id: string) => void;
  label: string;
  /**
   * 選んだあとは、選んだモンスターの1行だけにたたむ（行を押すと開いて選び直せる）。
   * 画面の上のほうに置いて、選んだあとは結果を見せたい画面（調べる・シミュレータ）で使う
   */
  collapseOnSelect?: boolean;
}) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const inputId = `${uid}-input`;
  const selectId = `${uid}-select`;
  const listId = `${uid}-suggest`;
  const editorId = `${uid}-editor`;
  const panelId = `${uid}-panel`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelButtonRef = useRef<HTMLButtonElement>(null);
  /** 選んだモンスターの1行（たたむときはボタン、たたまないときはフォーカスを受けるだけの行） */
  const selectedRef = useRef<HTMLElement>(null);

  const [filter, setFilter] = useState('');
  const [families, setFamilies] = useState<Set<string>>(new Set());
  const [ranks, setRanks] = useState<Set<string>>(new Set());
  /** 「一覧」（絞り込みと一覧の select）を開いているか */
  const [panelOpen, setPanelOpen] = useState(false);
  /** collapseOnSelect のとき、選んだあとに入力欄を開いているか */
  const [editing, setEditing] = useState(false);

  const selected = useMemo(() => data.monsters.find((m) => m.id === value), [data.monsters, value]);
  // 何も選んでいないときは、いつも入力欄を出す
  const editorShown = !collapseOnSelect || !selected || editing;

  // 作品を切り替えても絞り込みは残すので、今の作品に無い系統・ランクは数えない
  const activeFamilies = useMemo(
    () => new Set(data.families.filter((f) => families.has(f.id)).map((f) => f.id)),
    [data.families, families],
  );
  const activeRanks = useMemo(
    () => new Set(data.ranks.filter((r) => ranks.has(r.id)).map((r) => r.id)),
    [data.ranks, ranks],
  );
  const query = normalizeForSearch(filter);
  const chipCount = activeFamilies.size + activeRanks.size;
  const activeCount = chipCount + (query ? 1 : 0);

  // 名前の比較用（毎回ならし直さないよう作品ごとに1回だけ作る）
  const normalized = useMemo(
    () => new Map(data.monsters.map((m) => [m.id, normalizeForSearch(m.name)])),
    [data.monsters],
  );

  // 系統・ランクの条件に合うもの
  const byAttrs = useMemo(
    () =>
      data.monsters.filter((m) => {
        if (activeFamilies.size > 0 && !activeFamilies.has(m.familyId)) return false;
        if (activeRanks.size > 0 && !activeRanks.has(m.rank)) return false;
        return true;
      }),
    [data.monsters, activeFamilies, activeRanks],
  );

  // 名前まで含めて絞り込んだ結果
  const matched = useMemo(
    () => (query ? byAttrs.filter((m) => normalized.get(m.id)?.includes(query)) : byAttrs),
    [byAttrs, normalized, query],
  );

  // 候補の並び: 完全一致 → 前方一致 → 部分一致（同じ順位の中ではデータの順）
  const suggestions = useMemo(() => {
    if (!query) return [];
    const score = (m: Monster) => {
      const n = normalized.get(m.id) ?? '';
      if (n === query) return 0;
      if (n.startsWith(query)) return 1;
      return 2;
    };
    return matched
      .map((m, i) => ({ m, s: score(m), i }))
      .sort((a, b) => a.s - b.s || a.i - b.i)
      .map((x) => x.m);
  }, [matched, normalized, query]);

  // select の中身。選択中のモンスターは条件から外れても残す（選択が消えないように）
  const grouped = useMemo(() => {
    const ids = new Set(matched.map((m) => m.id));
    const list = data.monsters.filter((m) => ids.has(m.id) || m.id === value);
    return data.families
      .map((f) => ({ family: f, monsters: list.filter((m) => m.familyId === f.id) }))
      .filter((g) => g.monsters.length > 0);
  }, [data, matched, value]);

  // 候補が何件あるかを読み上げる。打つたびに読むとうるさいので、打ち終えて少ししてから1回だけ読む
  const suggestionCount = suggestions.length;
  useEffect(() => {
    if (!query) return;
    const t = window.setTimeout(() => {
      announce(
        suggestionCount === 0
          ? `${label}の候補はありません`
          : suggestionCount > SUGGEST_LIMIT
            ? `${label}の候補は${suggestionCount}件です。先頭の${SUGGEST_LIMIT}件を出しています`
            : `${label}の候補は${suggestionCount}件です`,
      );
    }, 700);
    return () => window.clearTimeout(t);
  }, [query, suggestionCount, label]);

  // 選んだあとに移すフォーカスの行き先。選んだ直後は親の値がまだ変わっていないことがあるので、
  // 描き直しのあとで要素が見えていれば移す（1秒たっても出てこなければあきらめる。後から急に飛ばないように）
  const pendingFocus = useRef<{ to: 'selected' | 'input'; at: number } | null>(null);
  const requestFocus = (to: 'selected' | 'input') => {
    pendingFocus.current = { to, at: performance.now() };
  };
  useEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    if (performance.now() - p.at > 1000) {
      pendingFocus.current = null;
      return;
    }
    const el = p.to === 'input' ? inputRef.current : selectedRef.current;
    if (!el || el.offsetParent === null) return;
    pendingFocus.current = null;
    el.focus();
  });

  const clear = () => {
    setFilter('');
    setFamilies(new Set());
    setRanks(new Set());
    announce('絞り込みを解除しました');
    // 押したボタンは消えるので、すぐ下の一覧へ移る
    selectRef.current?.focus();
  };

  /**
   * 候補から選んで確定する。候補の一覧は消えるので、選んだモンスターの1行へフォーカスを移す
   * （たたむときは、その行を押せばすぐ選び直せる）
   */
  const pick = (m: Monster) => {
    onChange(m.id);
    setFilter('');
    setPanelOpen(false);
    setEditing(false);
    announce(`${label}に${m.name}を選びました`);
    requestFocus('selected');
  };

  /** 選んだあとの1行を押したとき: 開いて名前の入力欄へ／閉じる */
  const toggleEditing = () => {
    if (editing) {
      setEditing(false);
      return;
    }
    setEditing(true);
    requestFocus('input');
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // 日本語入力の変換確定の Enter では選ばない
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && query) {
      const exact = suggestions.find((m) => normalized.get(m.id) === query);
      const only = suggestions.length === 1 ? suggestions[0] : undefined;
      const hit = exact ?? only;
      if (hit) {
        e.preventDefault();
        pick(hit);
      }
    } else if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      listRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    }
  };

  /**
   * Esc: 「一覧」の中なら一覧を閉じて「一覧」ボタンへ戻る。選び直しの途中なら、選んだモンスターの1行に戻る。
   * 入力欄に文字があるときは、先にその文字を消す（ブラウザの既定の動き）
   */
  const onEditorKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    if (e.target instanceof HTMLInputElement && e.target.value) return;
    if (panelOpen && panelRef.current?.contains(e.target as Node)) {
      e.preventDefault();
      setPanelOpen(false);
      panelButtonRef.current?.focus();
      return;
    }
    if (collapseOnSelect && selected && editing) {
      e.preventDefault();
      setEditing(false);
      requestFocus('selected');
    }
  };

  /** 候補の中を上下キーで移る */
  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowDown') buttons[Math.min(i + 1, buttons.length - 1)]?.focus();
    else if (i === 0) inputRef.current?.focus();
    else buttons[i - 1]?.focus();
  };

  const shownSuggestions = suggestions.slice(0, SUGGEST_LIMIT);

  /** 選んだモンスターの中身（名前・ランク。系統はアイコンと読み上げ用の文字） */
  const selectedBody = selected && (
    <>
      <FamilyMark familyId={selected.familyId} size="sm" label={familyName(data, selected.familyId)} />
      <span className="min-w-0 flex-1 truncate text-base font-semibold">{selected.name}</span>
      <RankText rank={selected.rank} />
    </>
  );

  return (
    // @container: 置かれた欄の幅で見た目を変える（エディタの細い欄では「一覧」をアイコンだけにする）
    <div className="@container flex min-w-0 flex-col gap-1.5" role="group" aria-labelledby={labelId}>
      {editorShown ? (
        <label id={labelId} htmlFor={inputId} className="text-sm font-semibold text-[var(--foreground)]">
          {label}
        </label>
      ) : (
        <span id={labelId} className="text-sm font-semibold text-[var(--foreground)]">
          {label}
        </span>
      )}

      {selected &&
        (collapseOnSelect ? (
          <button
            ref={(el) => {
              selectedRef.current = el;
            }}
            type="button"
            onClick={toggleEditing}
            aria-expanded={editing}
            aria-controls={editorId}
            className="flex min-h-12 w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-2.5 text-left transition-colors hover:border-[#c9d0e0] hover:bg-[var(--surface-hover)]"
          >
            {selectedBody}
            <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-[var(--action)]">
              {editing ? '閉じる' : '変える'}
              <Icon
                name="chevron-right"
                className={`h-4 w-4 transition-transform ${editing ? '-rotate-90' : 'rotate-90'}`}
              />
            </span>
          </button>
        ) : (
          // たたまないときは見るだけの行。候補を選んだあとのフォーカスの置き場所にする
          <div
            ref={(el) => {
              selectedRef.current = el;
            }}
            tabIndex={-1}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-[var(--surface-selected)] px-2.5"
          >
            <span className="sr-only">選択中：</span>
            {selectedBody}
          </div>
        ))}

      <div
        id={editorId}
        className={editorShown ? 'flex min-w-0 flex-col gap-1.5' : 'hidden'}
        onKeyDown={onEditorKeyDown}
      >
        <div className="flex gap-2">
          <input
            id={inputId}
            ref={inputRef}
            className="field min-w-0 flex-1"
            type="search"
            placeholder="名前（ひらがな可）"
            aria-label={`${label}を名前で探す`}
            aria-controls={query ? listId : undefined}
            autoComplete="off"
            enterKeyHint="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={onInputKeyDown}
          />
          {/* 名前が分からないとき用。系統・ランクの絞り込みと一覧の select を開く */}
          <button
            ref={panelButtonRef}
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            aria-expanded={panelOpen}
            aria-controls={panelId}
            aria-label={`一覧から選ぶ・系統とランクで絞り込む${chipCount > 0 ? `（${chipCount}件の条件）` : ''}`}
            className="btn btn-outline shrink-0 gap-1 px-2.5 text-sm"
          >
            <Icon name="filter" className="h-5 w-5 text-[var(--muted)]" />
            {/* 欄が 18rem 未満（320px 幅の端末など）のときは、入力欄の幅を残すため文字を隠す（名前は aria-label で伝わる） */}
            <span className="@max-2xs:hidden">一覧</span>
            {chipCount > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--action)] px-1 text-xs font-bold tabular-nums text-white">
                {chipCount}
              </span>
            )}
            <Icon
              name="chevron-right"
              className={`h-4 w-4 transition-transform ${panelOpen ? '-rotate-90' : 'rotate-90'}`}
            />
          </button>
        </div>

        {query && (
          <div className="flex flex-col gap-1">
            {shownSuggestions.length > 0 ? (
              <ul
                id={listId}
                ref={listRef}
                aria-label={`${label}の候補`}
                className="flex flex-col gap-1"
                onKeyDown={onListKeyDown}
              >
                {shownSuggestions.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => pick(m)}
                      aria-current={m.id === value ? 'true' : undefined}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] aria-[current=true]:border-[var(--action)] aria-[current=true]:bg-[var(--surface-selected)]"
                    >
                      <FamilyMark familyId={m.familyId} size="sm" label={familyName(data, m.familyId)} />
                      <span className="min-w-0 flex-1 truncate text-base">{m.name}</span>
                      <RankText rank={m.rank} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p id={listId} className="rounded-lg bg-[var(--surface-sunken)] px-3 py-2 text-sm text-[var(--muted)]">
                「{filter.trim()}」に合うモンスターが見つかりません。
                {chipCount > 0
                  ? '「一覧」の系統・ランクの絞り込みを外すと見つかるかもしれません。'
                  : '名前の一部だけを入れてみてください。'}
              </p>
            )}
            {suggestions.length > SUGGEST_LIMIT && (
              <p className="text-xs text-[var(--muted)]">
                ほかに{suggestions.length - SUGGEST_LIMIT}体あります。続けて入力するか、「一覧」から選んでください。
              </p>
            )}
          </div>
        )}

        <div
          id={panelId}
          ref={panelRef}
          className={`${panelOpen ? 'flex' : 'hidden'} flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-sunken)] p-3`}
        >
          <div role="group" aria-labelledby={`${uid}-fam`}>
            <p id={`${uid}-fam`} className="mb-1 text-xs font-semibold">
              系統で絞り込む
            </p>
            <div className="flex flex-wrap gap-x-1.5 gap-y-2">
              {data.families.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFamilies((s) => toggle(s, f.id))}
                  aria-pressed={families.has(f.id)}
                  aria-label={f.name}
                  className="chip-toggle"
                >
                  <FamilyMark familyId={f.id} size="xs" />
                  {f.name.replace('系', '')}
                </button>
              ))}
            </div>
          </div>

          <div role="group" aria-labelledby={`${uid}-rank`}>
            <p id={`${uid}-rank`} className="mb-1 text-xs font-semibold">
              ランクで絞り込む
            </p>
            <div className="flex flex-wrap gap-x-1.5 gap-y-2">
              {data.ranks.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRanks((s) => toggle(s, r.id))}
                  aria-pressed={ranks.has(r.id)}
                  aria-label={`${r.id}ランク`}
                  className="chip-toggle min-w-11 justify-center font-bold"
                >
                  {r.id}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <label htmlFor={selectId} className="text-xs font-semibold">
                一覧から選ぶ（<span className="tabular-nums">{matched.length}</span>体）
              </label>
              {activeCount > 0 && (
                <button type="button" onClick={clear} className="btn btn-ghost px-2 text-sm">
                  絞り込みを解除する
                </button>
              )}
            </div>
            <select
              id={selectId}
              ref={selectRef}
              className="field"
              value={value}
              onChange={(e) => {
                // 一覧の select は上下キーで動かすだけでも値が変わるので、ここではたたまない
                // （閉じるのは上の行の「閉じる」か Esc）
                if (collapseOnSelect && e.target.value) setEditing(true);
                onChange(e.target.value);
              }}
            >
              <option value="">
                {matched.length === data.monsters.length
                  ? '-- 一覧から選ぶ --'
                  : `-- 一覧から選ぶ（${matched.length}体） --`}
              </option>
              {grouped.map((g) => (
                <optgroup key={g.family.id} label={g.family.name}>
                  {g.monsters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}（{m.rank}
                      {m.obtainable ? `・${acquisitionLabel(m.acquisition)}` : ''}）
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
