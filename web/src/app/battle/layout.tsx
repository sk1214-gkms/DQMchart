// この画面のタブ名（<title>）。ページ本体は 'use client' なので metadata はここで持つ。
// タブ名が画面ごとに変わると、スクリーンリーダーが画面の移動を読み上げられる。
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: '対戦ノート（DQM4）' };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
