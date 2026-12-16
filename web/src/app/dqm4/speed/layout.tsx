// この画面のタブ名（<title>）。ページ本体は 'use client' なので metadata はここで持つ。
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: '行動順を調べる（DQM4）' };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
