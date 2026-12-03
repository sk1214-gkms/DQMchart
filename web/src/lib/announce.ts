// スクリーンリーダーに状態の変化（保存しました・件数・エラーなど）を読み上げてもらう。
//
// 読み上げ用の領域は layout に1つだけ常に置いておく（#sr-announcer）。
// 文言と同時に role="status" の要素を差し込むと読まれないことがあるため、常設の領域に書き込む。

export const ANNOUNCER_ID = 'sr-announcer';

export function announce(message: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(ANNOUNCER_ID);
  if (!el) return;
  // 同じ文言を続けて出しても読み直されるよう、いったん空にしてから入れる
  el.textContent = '';
  window.setTimeout(() => {
    el.textContent = message;
  }, 60);
}
