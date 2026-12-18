'use client';
// 構築シート: 組んだ PT を1枚の紙面にまとめ、画像か共有リンクで渡す。
// - 中身は PT（/dqm4/build）からそのまま作る。ここで書くのは、題名・狙い・役割・相手・相手別の動きだけ
// - 共有リンク（#s=…）で開いたときは、その人の PT を見せる。自分の PT は、入れ替えると決めるまで変えない
// - シートはいくつでもブラウザに保存でき、一覧から共有リンクと同じ形で開き直せる
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { announce } from '@/lib/announce';
import { EMPTY_SHEET } from '@/lib/dqm4/build';
import type { BuildSheet, BuildState } from '@/lib/dqm4/build';
import type { Dq4Dictionary } from '@/lib/dqm4/dictionary';
import { consultText } from '@/lib/dqm4/consult';
import { SAVED_SHEETS_MAX, addSaved, removeSaved, restoreSaved } from '@/lib/dqm4/saved-sheets';
import type { SavedSheet } from '@/lib/dqm4/saved-sheets';
import { decodeShare, encodeShare } from '@/lib/dqm4/share';
import { useBuild } from '../build/use-build';
import { WithDictionary } from '../with-dictionary';
import { saveImage } from './save-image';
import { SheetView, sheetTitle } from './sheet-view';
import { useSavedSheets } from './use-saved';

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

/** 見ている PT と文章を、共有リンクの # のうしろの形にしたもの。作り終わるまでは null */
function useShareCode(state: BuildState | null): string | null {
  const [made, setMade] = useState<{ from: BuildState; code: string } | null>(null);
  useEffect(() => {
    if (!state || state.members.length === 0) return;
    let alive = true;
    void encodeShare({ members: state.members, sheet: state.sheet ?? EMPTY_SHEET }).then((code) => {
      if (alive) setMade({ from: state, code });
    });
    return () => {
      alive = false;
    };
  }, [state]);
  return made && made.from === state ? made.code : null;
}

function Sheet({ dict }: { dict: Dq4Dictionary }) {
  const [own, update] = useBuild(dict);
  const shared = useShared(dict);
  const [saved, updateSaved] = useSavedSheets();
  const code = useShareCode(shared === undefined || shared === 'bad' ? null : (shared ?? own));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const paperRef = useRef<HTMLDivElement>(null);
  if (shared === undefined) return null;

  const other = shared !== null && shared !== 'bad' ? shared : null;
  const { members } = other ?? own;
  const sheet = (other ?? own).sheet ?? EMPTY_SHEET;
  const savedOne = code ? saved.find((s) => s.code === code) : undefined;
  const tell = (m: string) => {
    setMessage(m);
    announce(m);
  };
  const savedList = (open: boolean) => <SavedList saved={saved} current={code} update={updateSaved} open={open} />;

  const onSave = () => {
    if (!code) return;
    const entry: SavedSheet = { code, title: sheetTitle(sheet, members), monsters: members.map((m) => m.monster), savedAt: new Date().toISOString() };
    let full = false;
    try {
      updateSaved((list) => {
        const next = addSaved(list, entry);
        full = next === null;
        return next ?? list;
      });
    } catch {
      tell('保存できませんでした（ブラウザの空き容量が足りないか、保存できない設定です）');
      return;
    }
    tell(full ? `保存できるのは${SAVED_SHEETS_MAX}件までです。「保存したシート」から、いらないものを消してください` : `「${entry.title}」をこのブラウザに保存しました`);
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
        <p>{shared === 'bad' ? 'この共有リンクは読めませんでした。途中で切れていないか確かめてください。' : saved.length > 0 ? 'PT が空です。保存したシートを開くか、PT を組んでください。' : 'PT が空です。'}</p>
        <Link href="/dqm4/build" className="btn btn-primary self-start">
          PTを組む
        </Link>
        {savedList(true)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHead title={other ? (savedOne ? '保存した構築シート' : '共有された構築シート') : '構築シート'} back={{ href: '/dqm4/build', label: 'PT' }}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={onImage}>
            画像を保存
          </button>
          <button type="button" className="btn btn-outline text-sm" disabled={!code || savedOne !== undefined} onClick={onSave}>
            {savedOne ? '保存済み' : 'シートを保存'}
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
      {savedList(false)}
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

const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
};

/** このブラウザに保存した構築シート。押すと共有リンクと同じ形で開く（自分の PT は変えない） */
function SavedList({
  saved,
  current,
  update,
  open,
}: {
  saved: SavedSheet[];
  current: string | null;
  update: (change: (list: SavedSheet[]) => SavedSheet[]) => void;
  open: boolean;
}) {
  const [removed, setRemoved] = useState<{ entry: SavedSheet; index: number } | null>(null);
  const [message, setMessage] = useState('');
  if (saved.length === 0 && !removed) return null;
  const tell = (m: string) => {
    setMessage(m);
    announce(m);
  };
  const remove = (entry: SavedSheet) => {
    try {
      update((list) => removeSaved(list, entry.code));
    } catch {
      tell('消せませんでした');
      return;
    }
    setRemoved({ entry, index: saved.indexOf(entry) });
    tell(`「${entry.title}」を消しました`);
  };
  const undo = () => {
    if (!removed) return;
    try {
      update((list) => restoreSaved(list, removed.entry, removed.index));
    } catch {
      tell('元に戻せませんでした（ブラウザの空き容量が足りません）');
      return;
    }
    setRemoved(null);
    tell(`「${removed.entry.title}」を元に戻しました`);
  };
  return (
    <details className="panel py-1" open={open}>
      <summary className="flex min-h-11 items-center font-bold">保存したシート（{saved.length}件）</summary>
      <div className="flex flex-col gap-2 pb-2">
        <p className="text-sm">このブラウザだけに残ります。別の端末で見るときは、そちらでもリンクを開いて保存してください。</p>
        {saved.length > 0 && (
          <ul className="flex flex-col">
            {saved.map((s) => (
              <li key={s.code} className="flex items-center gap-2 border-b border-[var(--border)] last:border-b-0">
                {/* 同じ画面の # だけを変えて開く。Link だと hashchange が届かないので a を使う */}
                <a href={`${HREF}#s=${s.code}`} aria-current={s.code === current ? 'true' : undefined} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center py-1.5">
                  <span className="font-bold underline underline-offset-3">{s.title}</span>
                  <span className="text-sm">
                    {s.monsters.join('・')}　{day(s.savedAt)}
                    {s.code === current && '　表示中'}
                  </span>
                </a>
                <button type="button" aria-label={`「${s.title}」を消す`} className="grid h-11 w-9 shrink-0 place-items-center text-lg" onClick={() => remove(s)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {message && (
          <p className="flex flex-wrap items-center gap-3 text-sm">
            {message}
            {removed && (
              <button type="button" className="btn btn-outline text-sm" onClick={undo}>
                元に戻す
              </button>
            )}
          </p>
        )}
      </div>
    </details>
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
