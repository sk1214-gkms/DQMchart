// AI への相談文: PT の中身と計算の結果、分かっている仕様を、1つの文章にまとめる。
// AI は DQM4 の数字を知らない（知っているつもりで間違える）ので、要る数字は全部こちらから渡す。
import { STAT_KEYS, STAT_LABEL, usableTraits } from './build';
import type { BuildMember, BuildSheet } from './build';
import { FAMILY_LABEL } from './dictionary';
import type { Dq4Dictionary } from './dictionary';
import { PLUS_MAX, planLines, recipeLines } from './lineage';
import { accessoryName, bestLineage, memberResist, memberStats, skillBonus, slotLabel } from './member';
import { PIORA_RATE, RANGE_PRESETS, firstChance } from './turn-order';

const RANGE = RANGE_PRESETS[0].range;

/** 分かっている仕様。確かさが違うものを混ぜないよう、出どころごとに分けて書く */
export const RULES = `■ 仕様（攻略サイトの検証）
- PT は4枠。S は1枠、L は2枠。L は状態異常の耐性が＋50、特性が6つになる
- 耐性は足し算。0＝普通、25＝軽減、50・75＝激減、100以上＝無効、マイナス＝弱点。属性のダメージは（100−耐性）%
- 「○○ガード大」は＋25、「ガード小」は＋10。相手の「ブレイク大」は−25、「ブレイク小」「全ガードブレイク」は−10
- 身代わりを無視できるのは、心眼・必中拳・次元の嵐
- ピオラは素早さ${PIORA_RATE}倍（重ねがけはできない）
- 系統ボーナスは両親2体と祖父母4体の系統で決まる。親の系統は親にしたモンスター自身の系統、祖父母はその親を作ったときの両親の系統
- 配合で生まれる子の候補には親と同じモンスターが入る。特殊配合・4体配合でしか作れないモンスターも「本人 × 別のモンスター」で作り直せば、親と祖父母の系統を選び直せる。親の系統と、その親の祖父母2体は、作れる組み合わせでなければならない（？？？系×ゾンビ系からスライム系は生まれない）

■ 仕様（実戦で見たもの）
- 休みを受けると、身代わりは消える
- 倒れて生き返ったモンスターは、そのラウンドの番がまだ来ていなければ、動ける

■ まだ確かめられていないこと（断定しない）
- 行動順は、毎ラウンド 素早さ×${RANGE.min}〜${RANGE.max} の乱数で決まる、という説で計算している（実測の先行率に合う幅。0.75〜1.25倍・0.75〜1.5倍という説もある）
- スキルとアクセサリーの分は、能力の上限にそのまま足されるとしている
- ダメージの式は分かっていない`;

function memberText(dict: Dq4Dictionary, m: BuildMember): string {
  const monster = dict.monsters.get(m.monster)!;
  const stats = memberStats(dict, m);
  const { main, sub, nature } = m.raise;
  const best = m.raise.lineage ? null : bestLineage(dict, m.monster, main, sub);
  const given = m.raise.lineage && {
    p: m.raise.lineage.parents.map((x) => slotLabel(dict, x)),
    g: m.raise.lineage.grands.map((x) => slotLabel(dict, x)),
  };
  const lineageText = given
    ? [`系統（実際の系図）: 両親 ${given.p.join(' × ')}／祖父母 ${given.p[0]}側 ${given.g[0]}・${given.g[1]}、${given.p[1]}側 ${given.g[2]}・${given.g[3]}`]
    : best
      ? ['系統:', ...(best.kind === 'recipe' ? recipeLines(m.monster, best.recipe) : planLines(m.monster, monster.fam, best.plan)).map((x) => `- ${x}`)]
      : [];
  const resist = memberResist(dict, m).filter((r) => r.value !== 0);
  const lines = [
    `【${m.monster}】${m.size}サイズ・${FAMILY_LABEL[monster.fam]}・${monster.rank}ランク・＋${PLUS_MAX[monster.rank] ?? 0}`,
    m.role && `役割: ${m.role}`,
    `能力: ${STAT_KEYS.map((k, i) => `${STAT_LABEL[k]}${stats[i]}`).join(' ')}`,
    `性格: ${nature}`,
    ...lineageText,
    `アクセサリー: ${m.acc ? `${accessoryName(m.acc)}${m.acc.traits.length > 0 ? `（${m.acc.traits.join('、')}）` : ''}` : 'なし'}`,
    `耐性（書いていないものは0）: ${resist.map((r) => `${r.key}${r.value}`).join(' ') || 'すべて0'}`,
    '特性:',
    ...[...usableTraits(monster, m.size).map((t) => t.name), ...(m.acc?.traits ?? [])].map((t) => `- ${t}: ${dict.traits.get(t)?.sum ?? ''}`),
    ...m.skills.flatMap((s) => [
      // 能力アップは上の「能力」に入っているので、二重に足されないよう断っておく
      `スキル「${s}」${skillBonus(dict, [s]).some((v) => v > 0) ? '（能力アップの分は上の能力に入っている）' : ''}:`,
      ...(dict.skills.get(s)?.stages ?? [])
        .filter((x) => !/\+\d+$/.test(x.name))
        .map((x) => {
          const move = x.type === 'move' ? dict.moves.get(x.name) : undefined;
          const facts = [move && `MP${move.mp}`, move?.target, move?.el, x.power].filter(Boolean).join('・');
          return `- ${x.name}（${x.pt}pt${facts && `・${facts}`}）${move?.sum ?? dict.traits.get(x.name)?.sum ?? ''}`;
        }),
    ]),
  ];
  return lines.filter(Boolean).join('\n');
}

export function consultText(dict: Dq4Dictionary, members: BuildMember[], sheet: BuildSheet, question: string): string {
  const rivals = sheet.rivals.filter((r) => r.speed > 0);
  const speed = members.map((m) => ({ name: m.monster, v: memberStats(dict, m)[4] })).sort((a, b) => b.v - a.v);
  const percent = (a: number, b: number) => `${Math.round(firstChance(a, b, RANGE) * 100)}%`;
  const plans = sheet.plans.filter((p) => p.foe.trim() || p.plan.trim());
  return [
    'ドラゴンクエストモンスターズ4（DQM4）の対戦PTの相談です。下のデータと仕様だけを根拠に答えてください。',
    `答え方:
- 結論を先に。数字は下のものを使い、書いていない能力・特技・特性・入手先を作らない
- データに無いモンスターやスキルを勧めるときは「要確認」と付ける
- 計算で言えることと、推測を分けて書く`,
    `■ 相談\n${question.trim() || 'このPTの弱点と、直すならどこからかを教えてください。'}`,
    (sheet.title.trim() || sheet.aim.trim()) && `■ 狙い\n${[sheet.title, sheet.aim].filter((x) => x.trim()).join('\n')}`,
    `■ PT\n${members.map((m) => memberText(dict, m)).join('\n\n')}`,
    [
      `■ 行動順（${RANGE.min}〜${RANGE.max}倍として計算）`,
      `速い順: ${speed.map((x) => `${x.name} ${x.v}`).join(' ＞ ')}`,
      ...speed.slice(0, -1).map((x, i) => `${x.name}が${speed[i + 1].name}より先に動ける: ${percent(x.v, speed[i + 1].v)}`),
      ...rivals.flatMap((r) => speed.map((x) => `${x.name}が相手「${r.name || '相手'}」（素早さ${r.speed}）より先に動ける: ${percent(x.v, r.speed)}`)),
    ].join('\n'),
    plans.length > 0 && `■ 今考えている動き\n${plans.map((p) => `- ${p.foe}: ${p.plan}`).join('\n')}`,
    RULES,
  ]
    .filter(Boolean)
    .join('\n\n');
}
