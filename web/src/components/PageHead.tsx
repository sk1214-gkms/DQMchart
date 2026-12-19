// 画面の題名。上の画面への道筋（じてん ＞ …）と、その画面の切り替えを1行に置く。
import Link from 'next/link';
import type { ReactNode } from 'react';

export function PageHead({
  title,
  back,
  children,
}: {
  title: string;
  /** 1つ上の画面 */
  back?: { href: string; label: string };
  /** 題名の右（狭い画面では下）に置く切り替え */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-2">
        {back && (
          <>
            <Link href={back.href} className="inline-flex min-h-8 items-center text-sm underline underline-offset-3">
              {back.label}
            </Link>
            <span aria-hidden className="text-sm">
              ＞
            </span>
          </>
        )}
        <h1 className="text-lg font-bold">{title}</h1>
      </div>
      {children}
    </div>
  );
}
