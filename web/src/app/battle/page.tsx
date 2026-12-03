'use client';
// 対戦ノート: DQM4 のオンライン対戦（マスターランクマッチ）の記録と集計。
//
// 試合中に調べるものはゲーム内で足りる（行動選択中に相手の耐性が見られる）。
// ゲームが覚えていない「試合をまたいだ傾向」——よく当たる相手・苦手な相手・構築ごとの勝率——を残す。
// 上部の「対象タイトル」切り替えは配合ツール用で、この画面には関係しない。
import { useMemo, useState, useSyncExternalStore } from 'react';
import { DataPanel } from '@/components/battle/DataPanel';
import { PartyPanel } from '@/components/battle/PartyPanel';
import { RecordPanel } from '@/components/battle/RecordPanel';
import { StatsPanel } from '@/components/battle/StatsPanel';
import type { SeedMonster } from '@/lib/battle/monsters';
import {
  getNoteServerSnapshot,
  getNoteSnapshot,
  noteFromSnapshot,
  saveNote,
  subscribeNote,
} from '@/lib/battle/store';
import type { BattleNote } from '@/lib/battle/types';
import { getTitle } from '@/lib/titles';
import { useStoredValue } from '@/lib/useStoredValue';

// DQM4 の一覧はまだ同梱していないので、名前の候補には DQM3 の名前と系統を仮に使う
const seeds: SeedMonster[] = getTitle('dqm3').monsters.map((m) => ({
  name: m.name,
  familyId: m.familyId,
}));

const tabs = [
  { id: 'record', label: '記録する' },
  { id: 'stats', label: '戦績' },
  { id: 'party', label: '構築' },
  { id: 'data', label: 'データ' },
] as const;

type TabId = (typeof tabs)[number]['id'];

export default function BattlePage() {
  const snapshot = useSyncExternalStore(subscribeNote, getNoteSnapshot, getNoteServerSnapshot);
  const note = useMemo(() => noteFromSnapshot(snapshot), [snapshot]);
  const [storedTab, setTab] = useStoredValue('battle-tab-v1', (v) => tabs.some((t) => t.id === v));
  const tab = (storedTab || 'record') as TabId;
  const [saveError, setSaveError] = useState('');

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

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">対戦ノート</h1>
        <p className="text-sm text-[var(--muted)]">
          DQM4 のオンライン対戦の結果を記録して、よく当たる相手・苦手な相手・構築ごとの勝率を見ます。記録はこのブラウザにだけ保存されます。
        </p>
      </div>

      <div role="tablist" aria-label="対戦ノートの画面" className="flex gap-1 overflow-x-auto border-b" style={{ borderColor: 'var(--border)' }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 shrink-0 border-b-2 px-4 text-sm font-medium transition ${
              tab === t.id
                ? 'border-[var(--brand-500)] text-[var(--brand-700)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
            }`}
          >
            {t.label}
            {t.id === 'stats' && note.matches.length > 0 && (
              <span className="ml-1 text-xs tabular-nums">({note.matches.length})</span>
            )}
          </button>
        ))}
      </div>

      {saveError && (
        <p role="alert" className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--status-ng)', color: 'var(--status-ng)' }}>
          {saveError}
        </p>
      )}

      {tab === 'record' && <RecordPanel note={note} seeds={seeds} commit={commit} />}
      {tab === 'stats' && <StatsPanel note={note} seeds={seeds} />}
      {tab === 'party' && <PartyPanel note={note} seeds={seeds} commit={commit} />}
      {tab === 'data' && <DataPanel note={note} commit={commit} />}
    </div>
  );
}
