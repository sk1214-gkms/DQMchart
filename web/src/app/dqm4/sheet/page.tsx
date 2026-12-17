'use client';
// 構築シート: 組んだ PT を1枚の紙面にまとめ、画像か共有リンクで渡す。
// - 中身は PT（/dqm4/build）からそのまま作る。ここで書くのは、題名・狙い・役割・相手・相手別の動きだけ
// - 共有リンク（#s=…）で開いたときは、その人の PT を見せる。自分の PT は、入れ替えると決めるまで変えない
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { announce } from '@/lib/announce';
import { EMPTY_SHEET } from '@/lib/dqm4/build';
import type { BuildSheet, BuildState } from '@/lib/dqm4/build';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { consultText } from '@/lib/dqm4/consult';
import { decodeShare, encodeShare } from '@/lib/dqm4/share';
import { useBuild } from '../build/use-build';
import { WithDictionary } from '../with-dictionary';
import { saveImage } from './save-image';
import { SheetView, sheetTitle } from './sheet-view';

const HREF = '/dqm4/sheet';

export default function SheetPage() {
  return <WithDictionary>{(dict) => <Sheet dict={dict} />}</WithDictionary>;
}

/** 共有リンクの中身。undefined は読み込み中、null は共有リンクではない、'bad' は読めない */
function useShared(dict: Dq4Dictionary): BuildState | null | undefined | 'bad' {
  const [shared, setShared] = useState<BuildState | null | undefined | 'bad'>(undefined);
  useEffect(() => {
    let alive = true;
    const read = async () => {
      const text = /^#s=(.+)$/.exec(window.location.hash)?.[1];
      const next = text ? ((await decodeShare(text, dict)) ?? 'bad') : null;
      if (alive) setShared(next);
    };
    void read();
    const onHash = () => void read();
    window.addEventListener('hashchange', onHash);
    return () => {
      alive = false;
      window.removeEventListener('hashchange', onHash);
    };
  }, [dict]);
  return shared;
}

function Sheet({ dict }: { dict: Dq4Dictionary }) {
  const [own, update] = useBuild(dict);
  const shared = useShared(dict);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const paperRef = useRef<HTMLDivElement>(null);
  if (shared === undefined) return null;

  const other = shared !== null && shared !== 'bad' ? shared : null;
  const { members } = other ?? own;
  const sheet = (other ?? own).sheet ?? EMPTY_SHEET;
  const tell = (m: string) => {
    setMessage(m);
    announce(m);
  };

  const onImage = async () => {
    setBusy(true);
    try {
      await saveImage(paperRef.current!, `構築シート_${sheetTitle(sheet, members)}`);
      tell('画像を保存しました');
    } catch (e) {
      console.error('構築シートの画像を作れませんでした', e);
      tell('画像を作れませんでした。画面を写すか、印刷から PDF にしてください');
    }
    setBusy(false);
  };
  const onLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${HREF}#s=${await encodeShare({ members, sheet })}`);
      tell('リンクをコピーしました');
    } catch {
      tell('リンクをコピーできませんでした');
    }
  };
  const onTake = () => {
    update((s) => ({ ...s, members: other!.members, sheet: other!.sheet, active: 0 }));
    // # を消すと hashchange が届き、自分の PT の表示に戻る
    window.location.hash = '';
    setAsking(false);
    tell('自分のPTに取り込みました');
  };

  if (shared === 'bad' || members.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <PageHead title="構築シート" back={{ href: '/dqm4/build', label: 'PT' }} />
        <p>{shared === 'bad' ? 'この共有リンクは読めませんでした。途中で切れていないか確かめてください。' : 'PT が空です。'}</p>
        <Link href="/dqm4/build" className="btn btn-primary self-start">
          PTを組む
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHead title={other ? '共有された構築シート' : '構築シート'} back={{ href: '/dqm4/build', label: 'PT' }}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={onImage}>
            画像を保存
          </button>
          {other ? (
            <button type="button" className="btn btn-outline text-sm" onClick={() => (own.members.length > 0 ? setAsking(true) : onTake())}>
              自分のPTに取り込む
            </button>
          ) : (
            <button type="button" className="btn btn-outline text-sm" onClick={onLink}>
              リンクをコピー
            </button>
          )}
        </div>
      </PageHead>
      {message && <p className="text-sm">{message}</p>}
      {asking && (
        <div role="alert" className="panel flex flex-wrap items-center gap-3 text-sm">
          <p>今のPT（{own.members.map((m) => m.monster).join('・')}）は消えます。</p>
          <button type="button" className="btn btn-primary text-sm" onClick={onTake}>
            入れ替える
          </button>
          <button type="button" className="btn btn-outline text-sm" onClick={() => setAsking(false)}>
            やめる
          </button>
        </div>
      )}
      <div ref={paperRef}>
        <SheetView dict={dict} members={members} sheet={sheet} />
      </div>
      <Consult
        onCopy={async (question) => {
          try {
            await navigator.clipboard.writeText(consultText(dict, members, sheet, question));
            return true;
          } catch {
            return false;
          }
        }}
      />
      {!other && (
        <Editor
          state={own}
          onSheet={(patch) => update((s) => ({ ...s, sheet: { ...(s.sheet ?? EMPTY_SHEET), ...patch } }))}
          onRole={(monster, role) => update((s) => ({ ...s, members: s.members.map((m) => (m.monster === monster ? { ...m, role } : m)) }))}
        />
      )}
    </div>
  );
}

/** 手持ちの AI（ChatGPT・Claude など）に貼る相談文を作る */
function Consult({ onCopy }: { onCopy: (question: string) => Promise<boolean> }) {
  const [question, setQuestion] = useState('');
  const [message, setMessage] = useState('');
  return (
    <section aria-labelledby="sheet-consult" className="flex flex-col gap-3 border-t-4 border-[var(--foreground)] pt-5">
      <h2 id="sheet-consult" className="text-lg font-bold">
        AIに相談する
      </h2>
      <Field label="聞きたいこと">
        <textarea
          className="field w-full py-2 font-normal"
          rows={3}
          maxLength={1000}
          placeholder="例：休みを使う相手に弱い。どこを直せばいい？"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="btn btn-primary text-sm"
          onClick={async () => {
            const text = (await onCopy(question)) ? '相談文をコピーしました。ChatGPT や Claude に貼り付けてください' : 'コピーできませんでした';
            setMessage(text);
            announce(text);
          }}
        >
          相談文をコピー
        </button>
        <p className="text-sm">{message || 'PTの数字と分かっている仕様も一緒に入る'}</p>
      </div>
      <Connector />
    </section>
  );
}

/** Claude に、このアプリの検索と計算をつなぐ手順。料金は使う人の Claude の契約の中で済む */
function Connector() {
  const [message, setMessage] = useState('');
  const url = `${window.location.origin}/api/mcp`;
  return (
    <details className="panel py-1">
      <summary className="flex min-h-11 items-center font-bold">Claude につないで、全モンスターから探してもらう</summary>
      <div className="flex flex-col gap-3 pb-3 pt-1 text-sm">
        <ol className="list-decimal pl-5 leading-relaxed">
          <li>ブラウザで claude.ai を開き、設定の「コネクタ」から「カスタムコネクタを追加」を選ぶ</li>
          <li>下の URL を貼って追加する（無料プランで追加できるのは1つまで）</li>
          <li>会話で「DQM4 の構築を相談したい」と話しかける</li>
        </ol>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <code className="break-all border border-[var(--border)] bg-white px-2 py-1.5">{url}</code>
          <button
            type="button"
            className="btn btn-outline text-sm"
            onClick={async () => {
              const text = await navigator.clipboard.writeText(url).then(
                () => 'URLをコピーしました',
                () => 'コピーできませんでした',
              );
              setMessage(text);
              announce(text);
            }}
          >
            URLをコピー
          </button>
          {message}
        </div>
      </div>
    </details>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-bold">
      {label}
      {children}
    </label>
  );
}

/** シートの文章を書く欄。書いたそばから上の紙面に出る */
function Editor({ state, onSheet, onRole }: { state: BuildState; onSheet: (patch: Partial<BuildSheet>) => void; onRole: (monster: string, role: string) => void }) {
  const sheet = state.sheet ?? EMPTY_SHEET;
  const put = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
  const drop = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
  const input = 'field w-full font-normal';
  return (
    <section aria-labelledby="sheet-edit" className="flex flex-col gap-6 border-t-4 border-[var(--foreground)] pt-5">
      <h2 id="sheet-edit" className="text-lg font-bold">
        シートに書く
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="題名">
          <input className={input} maxLength={60} value={sheet.title} onChange={(e) => onSheet({ title: e.target.value })} />
        </Field>
        <Field label="狙い">
          <textarea className={`${input} py-2`} rows={2} maxLength={300} value={sheet.aim} onChange={(e) => onSheet({ aim: e.target.value })} />
        </Field>
        {state.members.map((m) => (
          <Field key={m.monster} label={`${m.monster}の役割`}>
            <input className={input} maxLength={200} value={m.role ?? ''} onChange={(e) => onRole(m.monster, e.target.value)} />
          </Field>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="rule-head">行動順で比べる相手</h3>
        {sheet.rivals.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <input aria-label={`相手${i + 1}の名前`} placeholder="名前" className="field min-w-0 flex-1" maxLength={30} value={r.name} onChange={(e) => onSheet({ rivals: put(sheet.rivals, i, { name: e.target.value }) })} />
            <input
              aria-label={`相手${i + 1}の素早さ`}
              placeholder="素早さ"
              type="number"
              inputMode="numeric"
              min={0}
              className="field w-24 shrink-0 text-right tabular-nums"
              value={r.speed || ''}
              onChange={(e) => onSheet({ rivals: put(sheet.rivals, i, { speed: Number(e.target.value) || 0 }) })}
            />
            <button type="button" aria-label={`相手${i + 1}を消す`} className="grid h-11 w-9 shrink-0 place-items-center text-lg" onClick={() => onSheet({ rivals: drop(sheet.rivals, i) })}>
              ×
            </button>
          </div>
        ))}
        {sheet.rivals.length < 6 && (
          <button type="button" className="btn btn-outline self-start text-sm" onClick={() => onSheet({ rivals: [...sheet.rivals, { name: '', speed: 0 }] })}>
            相手を足す
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="rule-head">相手別の動き</h3>
        {sheet.plans.map((p, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_2.25rem] gap-2 border-b border-[var(--border)] pb-3 lg:grid-cols-[14rem_minmax(0,1fr)_2.25rem]">
            <input aria-label={`動き${i + 1}の相手`} placeholder="相手（例：身代わり役がいる）" className="field" maxLength={40} value={p.foe} onChange={(e) => onSheet({ plans: put(sheet.plans, i, { foe: e.target.value }) })} />
            <button type="button" aria-label={`動き${i + 1}を消す`} className="grid h-11 place-items-center text-lg lg:order-last" onClick={() => onSheet({ plans: drop(sheet.plans, i) })}>
              ×
            </button>
            <textarea
              aria-label={`動き${i + 1}の内容`}
              placeholder="どう動くか"
              rows={2}
              className="field py-2 max-lg:col-span-full"
              maxLength={400}
              value={p.plan}
              onChange={(e) => onSheet({ plans: put(sheet.plans, i, { plan: e.target.value }) })}
            />
          </div>
        ))}
        {sheet.plans.length < 12 && (
          <button type="button" className="btn btn-outline self-start text-sm" onClick={() => onSheet({ plans: [...sheet.plans, { foe: '', plan: '' }] })}>
            動きを足す
          </button>
        )}
      </div>
    </section>
  );
}
