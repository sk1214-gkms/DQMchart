'use client';
// サイト全体のナビゲーション。
// - PC（640px 以上）: ヘッダーの中に横並び。今いる画面に下線。
// - スマホ: 画面下に固定のタブバー（親指が届く位置）。主要な5画面だけ並べる。
//   DQM4（じてん・対戦ノート）を先頭に置き、過去作の配合ツールのうち「調べる」「エディタ」はホームと PC から入る。
// 今いる画面には aria-current="page" を付ける（見た目だけでなく読み上げでも分かるように）。
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { IconName } from '@/components/Icon';
import { Icon } from '@/components/Icon';

interface NavItem {
  href: string;
  label: string;
  /** スマホのタブバー用の短い名前。無いものはタブバーに出さない */
  short?: string;
  icon: IconName;
  /** DQM4 専用の画面か（PC のナビで、過去作の配合ツールとの間に区切りを入れる） */
  dqm4?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/dqm4', label: 'DQM4 じてん', short: 'じてん', icon: 'search', dqm4: true },
  { href: '/battle', label: '対戦ノート', short: '対戦', icon: 'note', dqm4: true },
  { href: '/auto', label: '配合チャート', short: 'チャート', icon: 'tree' },
  { href: '/list', label: '図鑑', short: '図鑑', icon: 'book' },
  { href: '/monster', label: '調べる', icon: 'search' },
  { href: '/simulate', label: 'シミュレータ', short: 'シミュ', icon: 'flask' },
  { href: '/editor', label: 'エディタ', icon: 'pencil' },
];

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** PC 用：ヘッダーの中の横並びナビ */
export function TopNav() {
  const pathname = usePathname();
  const listRef = useRef<HTMLUListElement>(null);

  // 幅が足りず横スクロールになったとき、今いる項目が見える位置に寄せる
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    // スマホの横向き（landscape-short。globals.css で定義）も、下のタブバーをやめてここに並べる
    <nav aria-label="メインメニュー" className="hidden min-w-0 flex-1 sm:block landscape-short:block">
      <ul ref={listRef} className="flex items-stretch gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {NAV_ITEMS.map((item, i) => {
          const current = isCurrent(pathname, item.href);
          // DQM4 の画面と、過去作の配合ツールの間に区切りの線を入れる
          const divider = i > 0 && NAV_ITEMS[i - 1].dqm4 && !item.dqm4;
          return (
            <li
              key={item.href}
              className={`shrink-0 ${divider ? 'ml-1.5 border-l border-white/25 pl-1.5' : ''}`}
            >
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`relative flex h-[var(--header-h)] items-center whitespace-nowrap px-2.5 text-sm font-medium transition-colors lg:px-3 ${
                  current ? 'text-white' : 'text-white/75 hover:text-white'
                }`}
              >
                {item.label}
                {current && (
                  <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] rounded-t bg-white" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** 文字を打つ入力欄か（スマホでキーボードが出るもの） */
function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return ['text', 'search', 'email', 'number', 'tel', 'url', 'password', ''].includes(el.type);
}

/**
 * タッチ端末で文字入力中（＝キーボードが出ている間）は true。
 * そのあいだタブバーを隠し、画面下に固定した部品（勝ち／負けバーなど）を一番下まで下ろす。
 * キーボードで見える高さが減るなかで、候補や入力欄の場所を取らないようにするため。
 */
function useTypingOnTouch(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)');
    const update = () => setTyping(coarse.matches && isTextEntry(document.activeElement));
    // 入力欄から出たら（ほかのボタンへ移ったときも）、少し待ってから戻す。
    // すぐ戻すと、画面下に固定したボタン（勝ち／負けなど）が押している途中で 56px 上がり、指を離した所にボタンが無くなる。
    // タップは指を置いてから離すまで 300ms ほどなので、それより長く待つ
    let timer = 0;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 400);
    };
    // 入力欄に入ったときだけ、すぐ隠す
    const onIn = () => {
      if (coarse.matches && isTextEntry(document.activeElement)) {
        window.clearTimeout(timer);
        update();
      } else later();
    };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', later);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', later);
    };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (typing) root.style.setProperty('--bottom-nav-h', '0px');
    else root.style.removeProperty('--bottom-nav-h');
    return () => {
      root.style.removeProperty('--bottom-nav-h');
    };
  }, [typing]);
  return typing;
}

/** スマホ用：画面下に固定のタブバー */
export function BottomNav() {
  const pathname = usePathname();
  const typing = useTypingOnTouch();
  return (
    <nav
      aria-label="メインメニュー"
      hidden={typing}
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_8px_rgb(16_26_58/0.06)] sm:hidden landscape-short:hidden"
      style={{ borderColor: 'var(--border)' }}
    >
      <ul className="grid h-14 grid-cols-5">
        {NAV_ITEMS.filter((i) => i.short).map((item) => {
          const current = isCurrent(pathname, item.href);
          return (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`relative flex w-full flex-col items-center justify-center gap-0.5 text-xs transition-colors ${
                  current ? 'font-bold text-[var(--action)]' : 'text-[var(--muted)]'
                }`}
              >
                {current && (
                  <span aria-hidden className="absolute inset-x-4 top-0 h-[3px] rounded-b bg-[var(--action)]" />
                )}
                <Icon name={item.icon} className="h-6 w-6" />
                {item.short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
