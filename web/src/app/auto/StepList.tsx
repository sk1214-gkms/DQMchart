'use client';
// 配合手順の「番号順」表示。上から順に作業できるように並べ、作ったものに印を付けられる。
import { useDeferredValue, useMemo } from 'react';
import { FamilyMark, familyColor } from '@/components/MonsterBadges';
import { findParentAlternatives } from '@/lib/engine/alternatives';
import type { ParentAlternatives } from '@/lib/engine/alternatives';
import type { BreedingRuleset, TitleData } from '@/lib/engine/types';
import { methodLabel } from './flow';
import type { BreedStep } from './flow';

/**
 * 相方の候補はモンスターを全部調べるので重い。同じ作品・同じ組み合わせは使い回す
 * （結果は作品のデータだけで決まる）。
 */
const alternativesCache = new WeakMap<TitleData, Map<string, ParentAlternatives>>();

function cachedAlternatives(
  engine: BreedingRuleset,
  data: TitleData,
  childId: string,
  fixedId: string,
): ParentAlternatives {
  let cache = alternativesCache.get(data);
  if (!cache) {
    cache = new Map();
    alternativesCache.set(data, cache);
  }
  const key = `${childId}|${fixedId}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = findParentAlternatives(engine, data, childId, fixedId);
    cache.set(key, hit);
  }
  return hit;
}

/** 配合方法のラベル（情報のバッジ。枠線は押せるものの印なので付けない。黄色は警告だけに使う） */
function MethodTag({ method }: { method: BreedStep['method'] }) {
  return <span className="badge-info ml-1">{methodLabel(method)}</span>;
}

/**
 * 配合手順の1行。
 * 位階配合は条件さえ合えば相方を選べるので、「○○系の位階△△以下」のように
 * 条件で示し、具体的な候補は折りたたんで見られるようにする。
 */
/** 作る子の名前。押すと図でその場所を見せる */
function ChildName({ step, onLocate }: { step: BreedStep; onLocate?: (monsterId: string) => void }) {
  if (!onLocate) return <span className="font-semibold">{step.childName}</span>;
  return (
    <button
      type="button"
      data-locate={step.childId}
      onClick={() => onLocate(step.childId)}
      className="locate-link font-semibold"
    >
      {step.childName}
      <span className="sr-only">（図で場所を見る）</span>
    </button>
  );
}

function BreedStepLine({
  step,
  data,
  engine,
  onLocate,
}: {
  step: BreedStep;
  data: TitleData;
  engine: BreedingRuleset;
  onLocate?: (monsterId: string) => void;
}) {
  // 4体配合や特殊配合は組み合わせが決まっているので、そのまま名前で出す
  const fixedRecipe = step.method !== 'normal' || step.parents.length !== 2;
  // 相方の候補の計算は重いので、まず名前だけで行を出し、あとから条件文に置き換える
  // （行ごとに分けて計算されるので、その間も画面は固まらない）
  const ready = useDeferredValue(true, false);

  const alternatives = useMemo(() => {
    if (fixedRecipe || !ready) return null;
    // 片方を固定したとき、もう片方に使えるモンスターを調べる
    const [a, b] = step.parents;
    const forB = cachedAlternatives(engine, data, step.childId, a.id);
    const forA = cachedAlternatives(engine, data, step.childId, b.id);
    // 選択肢が多いほうを「条件」として示すと分かりやすい
    return forB.candidates.length >= forA.candidates.length
      ? { fixed: a, flexible: forB }
      : { fixed: b, flexible: forA };
  }, [fixedRecipe, ready, step, data, engine]);

  if (step.method === 'quad') {
    return (
      <span>
        {step.parents.map((p) => p.name).join(' × ')} の4体を祖父母にして2回配合し、その子同士を配合
        → <ChildName step={step} onLocate={onLocate} />
        <MethodTag method={step.method} />
      </span>
    );
  }

  const flexible = alternatives?.flexible;
  const canSummarize = flexible && flexible.candidates.length > 1 && flexible.summary;

  return (
    <span>
      {canSummarize ? (
        <>
          {alternatives.fixed.name} ×{' '}
          <span className="rounded bg-[var(--surface-selected)] px-1.5 text-[var(--action)]">
            {flexible.summary}
          </span>
        </>
      ) : (
        step.parents.map((p) => p.name).join(' × ')
      )}
      {' → '}
      <ChildName step={step} onLocate={onLocate} />
      <MethodTag method={step.method} />
      {canSummarize && (
        <details className="mt-1">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-[var(--action)]">
            使えるモンスター{flexible.candidates.length}種を見る
          </summary>
          <div className="mt-1 flex flex-wrap gap-1">
            {flexible.candidates.map((m) => (
              <span
                key={m.id}
                className="inline-flex items-center gap-1 rounded-md border border-l-4 bg-white px-1.5 py-0.5 text-xs"
                style={{ borderColor: 'var(--border)', borderLeftColor: familyColor(m.familyId) }}
              >
                {m.name}
                {m.tier !== undefined && (
                  <span className="whitespace-nowrap text-[var(--muted)]">位階{m.tier}</span>
                )}
              </span>
            ))}
          </div>
        </details>
      )}
    </span>
  );
}

export function StepList({
  steps,
  data,
  engine,
  made,
  onCheck,
  onLocate,
}: {
  steps: Array<{ step: BreedStep; count: number }>;
  data: TitleData;
  engine: BreedingRuleset;
  made: Set<string>;
  onCheck: (childId: string, on: boolean) => void;
  /** 作る子の名前を押したとき、図でその場所を見せる */
  onLocate?: (monsterId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {onLocate && (
        <p className="text-sm text-[var(--muted)]">作るモンスターの名前を押すと、図でその場所を表示します。</p>
      )}
      <ol className="flex flex-col gap-1.5">
        {steps.map(({ step, count }, i) => {
          const done = made.has(step.childId);
          const child = data.monsters.find((m) => m.id === step.childId);
          return (
            <li
              key={`${step.childId}-${i}`}
              className="flex items-start gap-2 rounded-lg border bg-white py-1.5 pl-2 pr-3 text-sm shadow-[var(--shadow-card)]"
              style={{ borderColor: 'var(--border)' }}
            >
              <label className="relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']">
                <input
                  type="checkbox"
                  className="h-5 w-5 cursor-pointer accent-[var(--action)]"
                  checked={done}
                  onChange={(e) => onCheck(step.childId, e.target.checked)}
                  aria-label={`手順${i + 1}：${step.childName}を作った`}
                />
              </label>
              <span className="mt-1.5 grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-[var(--surface-selected)] px-1 text-xs font-bold tabular-nums text-[var(--action)]">
                {i + 1}
              </span>
              {child && (
                <span className="mt-1 hidden sm:inline">
                  <FamilyMark familyId={child.familyId} size="sm" />
                </span>
              )}
              <div className={`min-w-0 flex-1 py-1 leading-relaxed ${done ? 'text-[var(--muted)]' : ''}`}>
                <BreedStepLine step={step} data={data} engine={engine} onLocate={onLocate} />
                {count > 1 && (
                  <span className="badge ml-1.5 font-bold tabular-nums">×{count}回</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
