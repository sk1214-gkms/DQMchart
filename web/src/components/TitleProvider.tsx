'use client';
// 対象タイトル（DQM3等）の選択状態を全ページで共有するプロバイダ。
// 選択はlocalStorageに保持し、useSyncExternalStoreでSSR安全に読む。
import { usePathname } from 'next/navigation';
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { TitleData } from '@/lib/engine/types';
import { getKey, setKey, subscribeKey } from '@/lib/localStore';
import { getTitle, listTitles } from '@/lib/titles';

const STORAGE_KEY = 'haigou-title-v1';
const DEFAULT_TITLE = 'dqm3';

const TitleContext = createContext<{
  titleId: string;
  setTitleId: (id: string) => void;
}>({ titleId: DEFAULT_TITLE, setTitleId: () => {} });

function subscribe(cb: () => void): () => void {
  return subscribeKey(STORAGE_KEY, cb);
}

function getSnapshot(): string | null {
  return getKey(STORAGE_KEY);
}

function getServerSnapshot(): string | null {
  return null;
}

export function TitleProvider({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const titleId =
    stored && listTitles().some((t) => t.id === stored) ? stored : DEFAULT_TITLE;
  const setTitleId = (id: string) => setKey(STORAGE_KEY, id);

  return (
    <TitleContext.Provider value={{ titleId, setTitleId }}>{children}</TitleContext.Provider>
  );
}

export function useTitleData(): TitleData {
  const { titleId } = useContext(TitleContext);
  return getTitle(titleId);
}

function subscribeNothing(): () => void {
  return () => {};
}

/**
 * 表示中の作品が、ブラウザに保存した作品とそろったか。
 * サーバーでの描画とハイドレーションの間は既定の作品（DQM3）で描かれるので、その間は false。
 * false の間は骨組み（スケルトン）を出すと、別の作品の一覧が一瞬出て入れ替わるのを防げる。
 */
export function useTitleReady(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
}

/** ヘッダーに収まるよう、長い作品名だけ短く呼ぶ */
const SHORT_NAMES: Record<string, string> = { dqm3: 'DQM3' };

export function titleShortName(id: string, name: string): string {
  return SHORT_NAMES[id] ?? name;
}

export function TitleSwitcher() {
  const { titleId, setTitleId } = useContext(TitleContext);
  const pathname = usePathname();

  // 対戦ノートと DQM4 じてんは DQM4 専用。配合ツール用の作品切替は出さず、どの作品かを文字で示す
  // （箱に入れるとボタンに見えて押したくなるので、ただの文字にする）
  if (['/battle', '/dqm4'].some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return (
      <span className="whitespace-nowrap text-sm text-white/85">
        <span className="sr-only lg:not-sr-only">対象タイトル </span>
        <span className="font-bold text-white">DQM4</span>
        <span className="text-white/85"> 専用</span>
      </span>
    );
  }

  return (
    <label className="flex items-center gap-2 text-sm text-white/85">
      <span className="hidden whitespace-nowrap lg:inline">対象タイトル</span>
      {/* 文字は 16px（iOS で入力欄を押したときに画面が拡大されないように） */}
      {/* 紺のヘッダーになじむ半透明のチップ。開いたときの選択肢は文字色を戻す */}
      <select
        className="min-h-11 max-w-[40vw] cursor-pointer rounded-lg border border-white/30 bg-white/10 px-3 text-base font-semibold text-white transition-colors hover:bg-white/20 sm:max-w-[11rem] lg:max-w-none landscape-short:max-w-[9rem] [&>option]:text-[var(--foreground)]"
        aria-label="対象タイトル"
        value={titleId}
        onChange={(e) => setTitleId(e.target.value)}
      >
        {listTitles().map((t) => (
          <option key={t.id} value={t.id}>
            {titleShortName(t.id, t.name)}
          </option>
        ))}
      </select>
    </label>
  );
}
