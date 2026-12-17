import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { BottomNav, ClassicNav, TopNav } from "@/components/SiteNav";
import { TitleProvider, TitleSwitcher } from "@/components/TitleProvider";
import { ANNOUNCER_ID } from "@/lib/announce";

export const metadata: Metadata = {
  // 画面ごとのタブ名は各ルートの layout.tsx で決める（例:「モンスター図鑑｜配合チャートメーカー」）
  title: { template: "%s｜配合チャートメーカー", default: "配合チャートメーカー" },
  description: "ドラゴンクエストモンスターズの配合チャート作成ツール",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // スマホのアドレスバーをヘッダーの白に合わせる
  themeColor: "#ffffff",
  // ノッチのある端末で画面の端まで使う（下部タブバーは safe-area の分だけ余白を取る）
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className="h-full"
    >
      <body className="flex min-h-full flex-col">
        <a href="#main" className="skip-link">
          本文へ移動
        </a>
        <TitleProvider>
          {/* 1段のヘッダー。スマホではロゴと作品切替だけにし、ナビは画面下のタブバーに出す */}
          <header className="sticky top-0 z-30 border-b-2 border-[var(--foreground)] bg-white">
            <div className="mx-auto flex h-[calc(var(--header-h)-2px)] max-w-6xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
                      <Link
                href="/"
                aria-label="配合チャートメーカー（ホーム）"
                className="flex min-h-11 shrink-0 items-center"
              >
                <span className="whitespace-nowrap text-sm font-bold sm:text-base">
                  配合チャートメーカー
                </span>
              </Link>
              <TopNav />
              <div className="ml-auto shrink-0">
                <TitleSwitcher />
              </div>
            </div>
          </header>
          <ClassicNav />
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(var(--bottom-nav-h)+1.5rem)] pt-3 outline-none sm:pb-10 sm:pt-5"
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
