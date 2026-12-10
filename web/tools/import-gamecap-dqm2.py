# Game-Cap（イルルカSP・3DS攻略）のモンスターページから、イルルカSP とイルルカ3DS の
# 詳しいデータ（サイズ・能力値・特性・耐性）を作る。モンスター当てクイズと図鑑で使う。
#
# 使い方:  python -I -X utf8 tools/import-gamecap-dqm2.py [取ってきたHTMLのフォルダ]
#          （-I: 外から取ってきた HTML を読むので、作業フォルダの .py を読み込まない形で動かす）
#          フォルダの既定は tools/.cache/gamecap/dqm2（sh tools/fetch-pages.sh で取る）
# 入力:    <フォルダ>/monst_*.html
#          src/data/titles/iruruka.json, iruruka3ds.json（名前・ランク・系統の突き合わせ用）
# 出力:    src/data/details/iruruka.json（イルルカSP）, src/data/details/iruruka3ds.json（イルルカ3DS）
#          docs/イルルカ詳細データの取り込みレポート.md
#
# 方針:
# - 使うのは事実だけ（名前・ランク・系統・サイズ・能力値・特性の名前と解放条件・耐性の段階）。
#   出典の説明文（特性の効果の文章など）は写さない
# - ページは SP 版の内容で、3DS 版と違う項目には「3DS版：…」の注記がある。3DS 版は SP 版の値に注記を当てて作る
# - 1件ごとに出典ページの slug を持たせ、元のページへ戻れるようにする
# - 読めない形に出会ったら黙って捨てず、レポートに書く
import html
import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE.parent
DEFAULT_SRC = HERE / ".cache" / "gamecap" / "dqm2"
OUT_DIR = WEB / "src" / "data" / "details"
REPORT = WEB / "docs" / "イルルカ詳細データの取り込みレポート.md"
SOURCE_URL = "https://game-cap.com/dqm2/data/"

FAMILY_ID = {
    "スライム": "slime",
    "ドラゴン": "dragon",
    "自然": "nature",
    "魔獣": "beast",
    "物質": "material",
    "悪魔": "demon",
    "ゾンビ": "zombie",
    "？？？": "unknown",
    "???": "unknown",
}
RANKS = ["F", "E", "D", "C", "B", "A", "S", "SS"]
SIZES = {"S枠": "S", "M枠": "M", "G枠": "G", "超G枠": "超G"}
STAT_LABELS = [("HP", "hp"), ("MP", "mp"), ("攻撃", "attack"), ("防御", "defense"), ("素早", "speed"), ("賢さ", "wisdom")]
# 耐性の段階 → 1文字（弱点＜普通＜軽減＜半減＜激減＜無効＜無効＋。反射・回復は別枠。★は未確認）
RESIST_CODE = {
    "弱点": "弱",
    "普通": "普",
    "軽減": "軽",
    "半減": "半",
    "激減": "激",
    "無効": "無",
    "無効＋": "超",
    "反射": "反",
    "回復": "回",
    "吸収": "吸",
    "★": "？",
}
RESIST_MODES = ["initial", "plus"]  # 初期（配合した直後）と +★（プラス値を上げきった状態）
TRAIT_BLOCKS = {"特性": "base", "プラス値特性": "plus", "[M・G・超G]特性": "size"}

warnings: list[str] = []
# 3DS 版と SP 版で特性の数が違うもの（読み違いではなく、作品の違い。件数だけ数える）
count_diffs: dict[str, int] = {}


def warn(msg: str) -> None:
    warnings.append(msg)


def text_of(fragment: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


def norm_trait(name: str) -> str:
    """全角英数を半角にし、出典の 3DS 注記で「～」が「?」に化けたものを戻す"""
    s = unicodedata.normalize("NFKC", name).replace("〜", "～").replace("~", "～")
    return re.sub(r"(?<=\d)\?(?=\d)", "～", s)


def parse_page(path: Path) -> dict | None:
    raw = path.read_bytes().decode("cp932", errors="replace")
    slug = path.stem.removeprefix("monst_")
    where = path.name

    head = re.search(r'<font color="#ffcccc" size="2">(\d+)：</font><font color="#ffffff" size="2">([^<]+)</font>', raw)
    if not head:
        warn(f"{where}: 名前の見出しが読めない（モンスターのページではない？）")
        return None
    no, name = int(head.group(1)), html.unescape(head.group(2)).strip()
    rest = raw[head.end():]

    # 系統の行は系統ごとに背景色が違う
    fam = re.search(r"<td align='center' colspan='10' bgcolor='[^']*'><font size='2'>([^<]+?)系</font>", rest)
    rank = re.search(r'>R</font></td>\s*<td[^>]*><font[^>]*>([^<]+)</font>', rest)
    frame = re.search(r'>枠</font></td>\s*<td[^>]*><font[^>]*>([^<]+)</font>', rest)
    family = FAMILY_ID.get(fam.group(1).strip()) if fam else None
    if not family:
        warn(f"{where}: 系統が読めない: {fam.group(1) if fam else '（なし）'}")
    rank_v = rank.group(1).strip() if rank else None
    if rank_v not in RANKS:
        warn(f"{where}: 知らないランク: {rank_v}")
    size = SIZES.get(frame.group(1).strip()) if frame else None
    if not size:
        warn(f"{where}: 枠が読めない: {frame.group(1) if frame else '（なし）'}")

    stats = {}
    for label, key in STAT_LABELS:
        row = re.search(rf'<font size="2">{label}</font></td>(.*?)</tr>', rest, re.S)
        nums = re.findall(r"<font[^>]*>(\d+)</font>", row.group(1)) if row else []
        if not nums:
            warn(f"{where}: 能力値 {label} が読めない")
            continue
        stats[key] = int(nums[0])  # 列は 通常・新生・M・G・3回。「通常」を使う

    # 特性: 見出しごとの表。各表の終わりに 3DS 版との違いが「3DS版：A B C」で書かれていることがある
    traits = {"base": [], "plus": [], "size": []}
    traits3ds = {}
    for table in re.finditer(r'<table class="style dqm2-trait-table"[^>]*>(.*?)</table>', raw, re.S):
        body = table.group(1)
        title = text_of(re.search(r"<h3>(.*?)</h3>", body, re.S).group(1)) if "<h3>" in body else ""
        block = TRAIT_BLOCKS.get(title)
        if not block:
            warn(f"{where}: 知らない特性の見出し: {title}")
            continue
        for e in re.finditer(r'<tr class="dqm2-trait-entry">(.*?)</tr>', body, re.S):
            nm = re.search(r'dqm2-trait-entry-name">(.*?)</span>', e.group(1), re.S)
            badge = re.search(r'dqm2-trait-unlock-badge">([^<]*)<', e.group(1))
            if not nm:
                warn(f"{where}: 特性の名前が読めない（{title}）")
                continue
            item = {"name": norm_trait(text_of(nm.group(1)))}
            if block != "base":
                item["at"] = badge.group(1).strip() if badge else "?"
            traits[block].append(item)
        diff = re.search(r'dqm2-version-diff">3DS版：([^<]*)<', body)
        if diff:
            names3 = [norm_trait(x) for x in re.split(r"[\s　]+", html.unescape(diff.group(1)).strip()) if x]
            if len(names3) != len(traits[block]):
                k = f"{title}: SP {len(traits[block])}・3DS {len(names3)}"
                count_diffs[k] = count_diffs.get(k, 0) + 1
            traits3ds[block] = names3

    # 耐性: 表の見出し（30項目の名前）と、ページに埋め込まれた全状態の JSON
    keys = {}
    for m in re.finditer(r'<a href="tokugilist\d+\.html">([^<]+)</a></font></td><td[^>]*data-resistance-index="(\d+)"', raw):
        keys[int(m.group(2))] = m.group(1)
    mode_json = re.search(r'<script type="application/json" data-dqm2-resistance-mode-data="1">(.*?)</script>', raw, re.S)
    res, res3ds = {}, {}
    if not mode_json:
        warn(f"{where}: 耐性のデータが無い")
    else:
        modes = json.loads(mode_json.group(1))["modes"]
        for mode in RESIST_MODES:
            rows = modes.get(mode, {}).get("rows", [])
            sp, ds = [], []
            for i, r in enumerate(rows):
                code = RESIST_CODE.get(r["display"])
                if code is None:
                    warn(f"{where}: 知らない耐性の段階: {r['display']}（{keys.get(i, i)}・{mode}）")
                    code = "？"
                sp.append(code)
                legacy = re.match(r"3DS版：(.+)", r.get("legacy_note") or "")
                code3 = code
                if legacy:
                    code3 = RESIST_CODE.get(legacy.group(1).strip())
                    if code3 is None:
                        warn(f"{where}: 3DS版の耐性の段階が読めない: {legacy.group(1)}")
                        code3 = "？"
                ds.append(code3)
            res[mode], res3ds[mode] = "".join(sp), "".join(ds)
    has3ds = re.search(r'data-has-3ds="(\d)"', raw)
    return {
        "no": no,
        "slug": slug,
        "name": name,
        "rank": rank_v,
        "family": family,
        "size": size,
        "stats": stats,
        "traits": traits,
        "res": res,
        "keys": [keys.get(i) for i in range(len(keys))],
        "has3ds": bool(has3ds and has3ds.group(1) == "1"),
        "traits3ds": traits3ds,
        "res3ds": res3ds,
    }


def to_3ds(m: dict) -> dict:
    traits = {}
    for block, items in m["traits"].items():
        names3 = m["traits3ds"].get(block)
        if names3 is None:
            traits[block] = items
        elif block == "base":
            traits[block] = [{"name": n} for n in names3]
        else:
            traits[block] = [{"name": n, "at": items[i]["at"] if i < len(items) else "?"} for i, n in enumerate(names3)]
    return {**m, "traits": traits, "res": m["res3ds"]}


def public(m: dict) -> dict:
    return {k: m[k] for k in ["no", "slug", "name", "rank", "family", "size", "stats", "traits", "res"]}


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    pages = sorted(src.glob("monst_*.html"))
    if not pages:
        sys.exit(f"ページがありません: {src}")
    parsed = []
    for i, p in enumerate(pages, 1):
        if i % 100 == 0:
            print(f"▶ 読み込み中 [{i}/{len(pages)}]", file=sys.stderr, flush=True)
        m = parse_page(p)
        if m:
            parsed.append(m)
    parsed.sort(key=lambda m: (m["no"], m["name"]))

    key_sets = {tuple(m["keys"]) for m in parsed if m["keys"]}
    if len(key_sets) != 1:
        warn(f"耐性の項目の並びがページによって違う（{len(key_sets)} 通り）")
    resist_keys = list(next(iter(key_sets))) if key_sets else []

    titles = {}
    for tid in ["iruruka", "iruruka3ds"]:
        titles[tid] = {m["name"]: m for m in json.loads((WEB / "src" / "data" / "titles" / f"{tid}.json").read_text(encoding="utf-8"))["monsters"]}

    outputs = {
        "iruruka": ("イルルカSP", [public(m) for m in parsed]),
        "iruruka3ds": ("イルルカ3DS", [public(to_3ds(m)) for m in parsed if m["has3ds"]]),
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    lines = [
        "# イルルカ詳細データの取り込みレポート",
        "",
        "`python -I -X utf8 tools/import-gamecap-dqm2.py` が自動で書き出す。手で直さない。",
        "",
        f"- 出典: {SOURCE_URL}（取り込んだページ {len(pages)} 枚・{date.today().isoformat()}）",
        f"- 耐性の項目（{len(resist_keys)}）: {'・'.join(resist_keys)}",
        "",
    ]
    for tid, (label, monsters) in outputs.items():
        known = titles[tid]
        names = {m["name"] for m in monsters}
        not_in_title = sorted(names - set(known))
        missing = sorted(set(known) - names)
        diff = [
            f"{m['name']}: ランク {known[m['name']]['rank']}→{m['rank']}・系統 {known[m['name']]['familyId']}→{m['family']}"
            for m in monsters
            if m["name"] in known and (known[m["name"]]["rank"] != m["rank"] or known[m["name"]]["familyId"] != m["family"])
        ]
        (OUT_DIR / f"{tid}.json").write_text(
            json.dumps(
                {
                    "note": f"{label}のモンスターの詳しいデータ（事実のみ）。再生成は python -I -X utf8 tools/import-gamecap-dqm2.py",
                    "source": SOURCE_URL,
                    "fetched": date.today().isoformat(),
                    "resistKeys": resist_keys,
                    "resistModes": {"initial": "初期", "plus": "+★"},
                    "monsters": monsters,
                },
                ensure_ascii=False,
                separators=(",", ":"),
            )
            + "\n",
            encoding="utf-8",
        )
        lines += [
            f"## {label}（{tid}）",
            "",
            f"- 取り込んだモンスター: {len(monsters)} 体（配合チャートのデータは {len(known)} 体）",
            f"- 配合チャートのデータに無い名前: {len(not_in_title)} 件" + (f"（{'、'.join(not_in_title[:40])}{' ほか' if len(not_in_title) > 40 else ''}）" if not_in_title else ""),
            f"- 配合チャートにあるのに取り込めなかった名前: {len(missing)} 件" + (f"（{'、'.join(missing[:40])}{' ほか' if len(missing) > 40 else ''}）" if missing else ""),
            f"- ランク・系統が配合チャートのデータと違う: {len(diff)} 件",
            *[f"  - {d}" for d in diff[:60]],
            "",
        ]
    lines += [
        "## 3DS 版と SP 版で特性の数が違うもの（作品の違い。3DS 版は注記の名前をそのまま並べた）",
        "",
        *([f"- {k}: {v} 体" for k, v in sorted(count_diffs.items())] or ["- なし"]),
        "",
        "## 読めなかった箇所・注意",
        "",
        *([f"- {w}" for w in warnings] or ["- なし"]),
        "",
    ]
    REPORT.write_text("\n".join(lines), encoding="utf-8")
    print(f"✓ 完了: SP {len(outputs['iruruka'][1])} 体・3DS {len(outputs['iruruka3ds'][1])} 体・注意 {len(warnings)} 件", file=sys.stderr)


if __name__ == "__main__":
    main()
