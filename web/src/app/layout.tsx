import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { Icon } from "@/components/Icon";
import { BottomNav, TopNav } from "@/components/SiteNav";
import { TitleProvider, TitleSwitcher } from "@/components/TitleProvider";
import { ANNOUNCER_ID } from "@/lib/announce";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // 画面ごとのタブ名は各ルートの layout.tsx で決める（例:「モンスター図鑑｜配合チャートメーカー」）
  title: { template: "%s｜配合チャートメーカー", default: "配合チャートメーカー" },
  description: "ドラゴンクエストモンスターズの配合チャート作成ツール",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // スマホのアドレスバーをヘッダーの紺に合わせる
  themeColor: "#101a3a",
  // ノッチのある端末で画面の端まで使う（下部タブバーは safe-area の分だけ余白を取る）
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a href="#main" className="skip-link">
          本文へ移動
        </a>
        <TitleProvider>
          {/* 1段のヘッダー。スマホではロゴと作品切替だけにし、ナビは画面下のタブバーに出す */}
          <header className="on-dark sticky top-0 z-30 bg-[linear-gradient(120deg,var(--brand-900),var(--brand-700))] shadow-[var(--shadow-raised)]">
            <div className="mx-auto flex h-[var(--header-h)] max-w-6xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
              {/* 狭い幅ではロゴの文字を隠すので、リンクの名前は aria-label で常に持たせる */}
              <Link
                href="/"
                aria-label="配合チャートメーカー（ホーム）"
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg text-white"
              >
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/15">
                  <Icon name="tree" className="h-5 w-5" />
                </span>
                <span className="hidden whitespace-nowrap text-base font-bold min-[360px]:inline sm:hidden lg:inline lg:text-lg landscape-short:hidden">
                  配合チャートメーカー
                </span>
              </Link>
              <TopNav />
              <div className="ml-auto shrink-0">
                <TitleSwitcher />
              </div>
            </div>
          </header>
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(var(--bottom-nav-h)+1.5rem)] pt-5 outline-none sm:pb-10 sm:pt-7"
          >
            {children}
          </main>
          <BottomNav />
        </TitleProvider>
        {/* 保存・件数・エラーなどを読み上げる領域（src/lib/announce.ts から書き込む） */}
        <div id={ANNOUNCER_ID} role="status" aria-live="polite" className="sr-only" />
      </body>
    </html>
  );
}
