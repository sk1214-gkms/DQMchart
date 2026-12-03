'use client';
// 対戦ノート: DQM4 のオンライン対戦（マスターランクマッチ）の記録と集計。
//
// 試合中に調べるものはゲーム内で足りる（行動選択中に相手の耐性が見られる）。
// ゲームが覚えていない「試合をまたいだ傾向」——よく当たる相手・苦手な相手・構築ごとの勝率——を残す。
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { DataPanel } from '@/components/battle/DataPanel';
import { PartyPanel } from '@/components/battle/PartyPanel';
import { RecordPanel } from '@/components/battle/RecordPanel';
import { StatsPanel } from '@/components/battle/StatsPanel';
import type { SeedMonster } from '@/lib/battle/monsters';
import { filterBySeason, resolveSeason } from '@/lib/battle/stats';
import {
  getNoteServerSnapshot,
  getNoteSnapshot,
  noteFromSnapshot,
  saveNote,
  subscribeNote,
} from '@/lib/battle/store';
import type { BattleNote, MonsterSize } from '@/lib/battle/types';
import { useStoredValue } from '@/lib/useStoredValue';
import dqm4 from '@/data/dqm4-monsters.json';

// 名前の候補は同梱の DQM4 一覧（攻略サイトから集めた名前・系統・ランク・初期サイズ）
const seeds: SeedMonster[] = dqm4.monsters.map((m) => ({
  name: m.name,
  familyId: m.familyId,
  rank: m.rank,
  initialSize: 'initialSize' in m ? (m.initialSize as MonsterSize) : undefined,
}));
const seedInfo = { count: seeds.length, collectedAt: dqm4.collectedAt };

const tabs = [
  { id: 'record', label: '記録する' },
  { id: 'stats', label: '戦績' },
  { id: 'party', label: '構築' },
  { id: 'data', label: 'データ' },
] as const;

type TabId = (typeof tabs)[number]['id'];

const tabDomId = (id: TabId) => `battle-tab-${id}`;
const panelDomId = (id: TabId) => `battle-panel-${id}`;

export default function BattlePage() {
  const snapshot = useSyncExternalStore(subscribeNote, getNoteSnapshot, getNoteServerSnapshot);
  const note = useMemo(() => noteFromSnapshot(snapshot), [snapshot]);
  const [storedTab, setTab] = useStoredValue('battle-tab-v1', (v) => tabs.some((t) => t.id === v));
  const tab = (storedTab || 'record') as TabId;
  const [storedSeason, setSeason] = useStoredValue('battle-season-v1', (v) => v === 'all' || /^\d{4}-\d{2}$/.test(v));
  const season = resolveSeason(storedSeason, note.matches, new Date().toISOString());
  const seasonCount = filterBySeason(note.matches, season).length;
  const [saveError, setSaveError] = useState('');
  // 記録タブの「構築を登録する」から来たら、構築タブで新しい構築の入力をすぐ開く
  const [partyStartNew, setPartyStartNew] = useState(false);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  /** 保存できたら true。容量不足などで保存できなかったら画面に出す */
  const commit = (next: BattleNote): boolean => {
    try {
      saveNote(next);
      setSaveError('');
      return true;
    } catch (e) {
      console.error('対戦ノートを保存できませんでした', e);
      setSaveError(
        'ブラウザに保存できませんでした（容量不足やプライベートブラウズの制限が考えられます）。「データ」から書き出して控えを取ってください。',
      );
      return false;
    }
  };

  const selectTab = (id: TabId, focus = false) => {
    setPartyStartNew(false);
    setTab(id);
    if (focus) tabRefs.current[id]?.focus();
  };

  /** タブは ←→ で隣へ、Home/End で端へ（選んだタブだけが Tab キーで止まる） */
  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === tab);
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % tabs.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + tabs.length) % tabs.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    selectTab(tabs[next].id, true);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">対戦ノート</h1>
        {/* 説明は初めて開いたときだけ（記録が入ったら、入力を上に詰める） */}
        {note.matches.length === 0 && (
          <p className="text-sm text-[var(--muted)]">
            DQM4 のオンライン対戦の結果を記録して、よく当たる相手・苦手な相手・構築ごとの勝率を見ます。記録はこのブラウザにだけ保存されます。
          </p>
        )}
      </div>

      <div
        role="tablist"
        aria-label="対戦ノートの画面"
        className="flex gap-1 overflow-x-auto border-b border-[var(--border)]"
        onKeyDown={onTabKeyDown}
      >
        {tabs.map((t) => {
          const selected = tab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              id={tabDomId(t.id)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={selected ? panelDomId(t.id) : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(t.id)}
              className={`min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors min-[360px]:px-4 ${
                selected
                  ? 'border-[var(--action)] font-bold text-[var(--action)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              {t.label}
              {t.id === 'stats' && seasonCount > 0 && (
                <span className="ml-1 text-xs tabular-nums">
                  ({seasonCount}
                  <span className="sr-only">試合</span>)
                </span>
              )}
            </button>
          );
        })}
      </div>

      {saveError && (
        <p
          role="alert"
          className="rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: 'var(--status-ng)', color: 'var(--status-ng)', background: 'var(--status-ng-bg)' }}
        >
          {saveError}
        </p>
      )}

      <div role="tabpanel" id={panelDomId(tab)} aria-labelledby={tabDomId(tab)}>
        {tab === 'record' && (
          <RecordPanel
            note={note}
            seeds={seeds}
            commit={commit}
            onGoToParty={() => {
              setTab('party');
              setPartyStartNew(true);
            }}
          />
        )}
        {tab === 'stats' && (
          <StatsPanel
            note={note}
            seeds={seeds}
            season={season}
            onSeasonChange={setSeason}
            onGoToRecord={() => selectTab('record', true)}
          />
        )}
        {tab === 'party' && <PartyPanel note={note} seeds={seeds} commit={commit} startNew={partyStartNew} />}
        {tab === 'data' && <DataPanel note={note} seeds={seeds} seedInfo={seedInfo} commit={commit} />}
      </div>
    </div>
  );
}
