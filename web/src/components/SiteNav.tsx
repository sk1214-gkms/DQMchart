'use client';
// サイト全体のナビゲーション。
// - PC（640px 以上）: ヘッダーの中に横並び。今いる画面は墨で塗る（本のツメ見出しの見立て）。
// - スマホ: 画面下に固定のタブバー（親指が届く位置）。対戦で使う4つと、過去作をまとめた1つ。
// 過去作の画面では、ヘッダーの下に過去作だけのナビ（ClassicNav）を足す。
// 今いる画面には aria-current="page" を付ける（見た目だけでなく読み上げでも分かるように）。
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface NavItem {
  href: string;
  label: string;
  /** スマホのタブバー用の短い名前 */
  short: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/dqm4', label: 'じてん', short: 'じてん' },
  { href: '/dqm4/build', label: 'PTを組む', short: 'PT' },
  { href: '/dqm4/speed', label: '行動順', short: '行動順' },
  { href: '/battle', label: '対戦ノート', short: '対戦' },
  { href: '/classic', label: '過去作の配合', short: '過去作' },
];

/** 過去作（ジョーカー〜DQM3）の画面 */
const CLASSIC_ITEMS: { href: string; label: string }[] = [
  { href: '/auto', label: '配合チャート' },
  { href: '/list', label: '図鑑' },
  { href: '/monster', label: '調べる' },
  { href: '/simulate', label: 'シミュレータ' },
  { href: '/editor', label: 'エディタ' },
];

function under(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isCurrent(pathname: string, href: string): boolean {
  if (href === '/classic') return under(pathname, href) || CLASSIC_ITEMS.some((i) => under(pathname, i.href));
  // /dqm4 の下には PT・行動順もある。いちばん長く合うものだけを「今いる画面」にする
  const best = NAV_ITEMS.filter((i) => under(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  return best?.href === href;
}

/** 過去作の画面だけに出す、過去作の中のナビ */
export function ClassicNav() {
  const pathname = usePathname();
  if (!CLASSIC_ITEMS.some((i) => under(pathname, i.href))) return null;
  return (
    <nav aria-label="過去作の配合ツール" className="border-b border-[var(--border)] bg-white">
      <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:px-4">
        {CLASSIC_ITEMS.map((i) => {
          const current = under(pathname, i.href);
          return (
            <li key={i.href} className="shrink-0">
              <Link
                href={i.href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-11 items-center border-b-[3px] px-2.5 text-sm ${current ? 'border-[var(--action)] font-bold text-[var(--action)]' : 'border-transparent'}`}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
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
      <ul ref={listRef} className="flex items-stretch overflow-x-auto [scrollbar-width:none]">
        {NAV_ITEMS.map((item) => {
          const current = isCurrent(pathname, item.href);
          // 過去作の手前に区切りの線を入れる
          const divider = item.href === '/classic';
          return (
            <li
              key={item.href}
              className={`shrink-0 ${divider ? 'ml-2 border-l border-[var(--border)] pl-2' : ''}`}
            >
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`flex h-[calc(var(--header-h)-2px)] items-center whitespace-nowrap px-3 text-sm ${
                  current ? 'bg-[var(--foreground)] font-bold text-white' : 'hover:bg-[var(--surface-sunken)]'
                }`}
              >
                {item.label}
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
      className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-[var(--foreground)] bg-white pb-[env(safe-area-inset-bottom)] sm:hidden landscape-short:hidden"
    >
      <ul className="grid h-[46px] grid-cols-5 divide-x divide-[var(--border)]">
        {NAV_ITEMS.map((item) => {
          const current = isCurrent(pathname, item.href);
          return (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`flex w-full items-center justify-center text-[0.8125rem] font-bold ${
                  current ? 'bg-[var(--foreground)] text-white' : ''
                }`}
              >
                {item.short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
