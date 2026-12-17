// 系統・ランク・入手手段の表示を統一するための小さな表示部品。
// 系統はアイコン＋色＋名前、ランクはテキストで表す。
import { FamilyIcon } from '@/components/FamilyIcon';
import type { AcquisitionKind, TitleData } from '@/lib/engine/types';

// 画像として書き出すときSVG内ではCSS変数が解決されないため、色は実際の値で持つ
// （globals.css の --family-* と同じ値にすること）
const familyColors: Record<string, string> = {
  slime: '#2a78d6',
  dragon: '#1baf7a',
  nature: '#008300',
  beast: '#eb6834',
  demon: '#e34948',
  zombie: '#4a3aa7',
  material: '#eda100',
  unknown: '#e87ba4',
};

const familyBackgrounds: Record<string, string> = {
  slime: '#eef4fd',
  dragon: '#ecf8f3',
  nature: '#ebf5eb',
  beast: '#fdf1ec',
  demon: '#fdeeee',
  zombie: '#f0eef9',
  material: '#fdf6e7',
  unknown: '#fdeff4',
};

export function familyColor(familyId: string): string {
  return familyColors[familyId] ?? '#5b6478';
}

/**
 * 系統色の丸の上に置くアイコンの色。明るい系統色（物質・？？？・ドラゴンなど）の上で
 * 白だとコントラストが足りないので濃紺にする（値は globals.css の --family-*-on）。
 */
export function familyOnColor(familyId: string): string {
  return familyColors[familyId] ? `var(--family-${familyId}-on)` : '#ffffff';
}

/** 系統の色の見出し帯（文字も載せる） */
export function bandStyle(familyId: string): { background: string; color: string } {
  return {
    background: `var(--band-${familyId}, #5c5c5c)`,
    color: `var(--band-${familyId}-on, var(--family-${familyId}-on, #ffffff))`,
  };
}

/** カード背景に使う淡い系統色 */
export function familyBackground(familyId: string): string {
  return familyBackgrounds[familyId] ?? '#ffffff';
}

export function familyName(data: TitleData, familyId: string): string {
  return data.families.find((f) => f.id === familyId)?.name ?? familyId;
}

/**
 * 系統アイコンを系統色のマス目に載せたもの（一覧の先頭に置く）。
 * label を渡すと系統名をスクリーンリーダー用の文字で添える（色と形だけで系統を伝えないため）。
 */
export function FamilyMark({
  familyId,
  size = 'md',
  label,
}: {
  familyId: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** 系統名（読み上げ用。画面には出さない） */
  label?: string;
}) {
  const box = { xs: 'h-5 w-5', sm: 'h-6 w-6', md: 'h-8 w-8', lg: 'h-10 w-10', xl: 'h-14 w-14' }[size];
  const icon = { xs: 'h-3 w-3', sm: 'h-3.5 w-3.5', md: 'h-5 w-5', lg: 'h-6 w-6', xl: 'h-9 w-9' }[size];
  return (
    <span
      className={`family-chip ${box}`}
      style={{ background: familyColor(familyId), color: familyOnColor(familyId) }}
    >
      <FamilyIcon familyId={familyId} className={icon} />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

export function FamilyBadge({ data, familyId }: { data: TitleData; familyId: string }) {
  return (
    <span className="family-badge">
      <span style={{ color: familyColor(familyId) }}>
        <FamilyIcon familyId={familyId} className="h-3.5 w-3.5" />
      </span>
      {familyName(data, familyId)}
    </span>
  );
}

/** ランクはテキストで表記する */
export function RankText({ rank }: { rank: string }) {
  return <span className="rank-text">{rank}ランク</span>;
}

export function acquisitionLabel(kind: AcquisitionKind | undefined): string {
  if (kind === 'egg') return 'タマゴ';
  if (kind === 'event') return 'イベント';
  if (kind === 'transfer') return '他作品';
  return '野生';
}

/**
 * 配合以外の入手手段。手段の違いは文字で伝え、色は1つにそろえる（系統色・警告色と紛れないように）。
 * 配信終了は文字を薄くして、ほかの入手手段より一段下げて見せる（バッジに枠線は付けない。枠線は押せるものの印）。
 */
export function AcquisitionBadge({
  kind,
  discontinued,
}: {
  kind: AcquisitionKind | undefined;
  discontinued?: boolean;
}) {
  if (discontinued) {
    return (
      <span
        className="badge font-normal text-[var(--muted)]"
        title="配信・通信が終了しているため、今から入手することはできません"
      >
        配信終了
      </span>
    );
  }
  return <span className="badge font-normal">{acquisitionLabel(kind)}</span>;
}
