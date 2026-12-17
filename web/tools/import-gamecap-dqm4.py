# Game-Cap（ゲーム攻略.com の DQM4 攻略）のページから、DQM4 じてんのデータを作る。
#
# 使い方:  python -I -X utf8 tools/import-gamecap-dqm4.py <取ってきたHTMLのフォルダ> <説明文の書き出し先.json>
#          （-I: 外から取ってきた HTML を読むので、作業フォルダの .py を読み込まない形で動かす）
# 入力:    <フォルダ>/skills.html abilities.html traits.html monsters.html accessory-upgrade.html
#          expedition.html field-items.html
#          <フォルダ>/monster/<slug>.html（573体）  <フォルダ>/skill/<slug>.html（318件）
#          tools/sources/dqm4/summaries.tsv（特技・特性の効果を、このアプリの言葉で短く書いたもの）
# 出力:    src/data/dqm4/{monsters,skills,moves,traits,expeditions}.json
#          docs/DQM4じてんデータの取り込みレポート.md（件数・つながらない名前・読めなかった箇所）
#          <説明文の書き出し先.json>（出典の説明文。summaries.tsv を書くときの下書き用。リポジトリには入れない）
#
# 方針（README「DQM4 じてん」）:
# - 使うのは事実だけ（名前・ポイント・消費MP・対象・属性・耐性値・出現場所・配合の組み合わせ）。
#   出典の説明文や図鑑の文章は写さない。効果の説明は summaries.tsv（自分の言葉）から入れる
# - 1件ごとに出典ページの slug を持たせ、画面から元のページへ飛べるようにする
# - 読めない形に出会ったら黙って捨てず、レポートに書く
import html
import json
import re
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE.parent
OUT_DIR = WEB / "src" / "data" / "dqm4"
REPORT = WEB / "docs" / "DQM4じてんデータの取り込みレポート.md"
SUMMARIES = HERE / "sources" / "dqm4" / "summaries.tsv"
SOURCE_URL = "https://game-cap.com/dqm4/"

FAMILY_ID = {
    "スライム系": "slime",
    "ドラゴン系": "dragon",
    "自然系": "nature",
    "魔獣系": "beast",
    "物質系": "material",
    "悪魔系": "demon",
    "ゾンビ系": "zombie",
    "？？？系": "unknown",
}
RANKS = ["G", "F", "E", "D", "C", "B", "A", "S", "X"]
# 耐性の項目（出典の表の並び）。データを小さくするため、この順の配列で持つ（src/lib/dqm4/types.ts の RESIST_KEYS と同じ）
RESIST_KEYS = ["火", "水", "風", "地", "爆発", "氷結", "電撃", "光", "闇", "弱体化", "幻惑", "封じ", "MP吸収", "混乱", "眠り", "マヒ", "休み", "毒", "即死"]
# L サイズで S より50高くなる項目（状態異常）
RESIST_STATUS = {"混乱", "眠り", "マヒ", "休み", "毒", "即死"}
# 効き方の名前 → 1文字（types.ts の RESIST_LABEL と同じ）
RESIST_CODE = {"弱点": "弱", "普通": "普", "軽減": "軽", "激減": "激", "無効": "無", "回復": "回"}

warnings: list[str] = []
# 耐性の効き方の名前と数値の組（画面で数値から名前を出すので、組がぶれないか確かめる）
res_labels: dict[str, set[int]] = {}
# 入手方法の見出しと配合の種類の数（レポート用）
get_titles: dict[str, int] = {}
recipe_kinds: dict[str, int] = {}


def warn(msg: str) -> None:
    warnings.append(msg)
    sys.stderr.write(f"  ! {msg}\n")


def text(h: str) -> str:
    """タグを外して、空白（全角の空白も）を1つにまとめる"""
    t = re.sub(r"<br\s*/?>", " ", h)
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t).replace("　", " ")
    return re.sub(r"\s+", " ", t).strip()


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def between(s: str, start: str, end: str, pos: int = 0) -> str:
    i = s.find(start, pos)
    if i < 0:
        return ""
    j = s.find(end, i + len(start))
    return s[i + len(start) : j if j >= 0 else len(s)]


# ---------------------------------------------------------------- 一覧ページ


def parse_moves(raw: Path, descs: dict) -> list[dict]:
    s = read(raw / "abilities.html")
    out = []
    for art in re.findall(r"<article class=\"catalog-item\"[^>]*>(.*?)</article>", s, re.S):
        m = re.search(r'href="/dqm4/ability/([^"]+)\.html">(.*?)</a>', art)
        if not m:
            warn("特技一覧: 名前のない項目")
            continue
        slug, name = m.group(1), text(m.group(2))
        cat = text(between(art, '<span class="catalog-category">', "</span>"))
        mp = text(between(art, "<strong>", "</strong>"))
        target = text(between(art, 'abil-chip-r">', "</span>"))
        element = text(between(art, 'abil-chip-e">', "</span>"))
        desc = text(between(art, '<p class="catalog-description">', "</p>"))
        # 威力の段階（小・中・大…）は説明文の「ダメージ（中）」から読む。数値ではなく段階だけ持つ
        power = re.search(r"（(小|中|大|特大|極大|超特大)）", desc)
        out.append(
            {
                "slug": slug,
                "name": name,
                "cat": cat,
                "mp": mp,
                **({"target": target} if target else {}),
                **({"el": element} if element else {}),
                **({"power": power.group(1)} if power else {}),
            }
        )
        descs.setdefault("move", {})[name] = desc
    return out


def parse_traits(raw: Path, descs: dict) -> list[dict]:
    s = read(raw / "traits.html")
    out = []
    for art in re.findall(r"<article class=\"catalog-item\"[^>]*>(.*?)</article>", s, re.S):
        m = re.search(r'href="/dqm4/trait/([^"]+)\.html">(.*?)</a>', art)
        if not m:
            warn("特性一覧: 名前のない項目")
            continue
        slug, name = m.group(1), text(m.group(2))
        cat = text(between(art, '<span class="catalog-category">', "</span>"))
        desc = text(between(art, '<p class="catalog-description">', "</p>"))
        out.append({"slug": slug, "name": name, "cat": cat})
        descs.setdefault("trait", {})[name] = desc
    return out


def parse_skill_list(raw: Path) -> tuple[list[dict], dict]:
    """スキル一覧（分類・最大pt・証で覚えるか）と、進化の表（進化後 ← 進化に使うスキル）"""
    s = read(raw / "skills.html")
    skills = []
    for row in re.findall(r"<tr data-skill-row[^>]*>(.*?)</tr>", s, re.S):
        m = re.search(r'href="/dqm4/skill/([^"]+)\.html">(.*?)</a>', row)
        if not m:
            warn("スキル一覧: 名前のない行")
            continue
        tds = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        maxpt = re.search(r"(\d+)pt", text(tds[2]) if len(tds) > 2 else "")
        skills.append(
            {
                "slug": m.group(1),
                "name": text(m.group(2)),
                "cat": text(tds[1]) if len(tds) > 1 else "",
                "max": int(maxpt.group(1)) if maxpt else None,
                "shou": "skill-shou-mini" in row,
            }
        )
    evo = {}
    table = between(s, '<table class="data-table evo-table">', "</table>")
    for row in re.findall(r"<tr>(.*?)</tr>", table, re.S):
        th = re.search(r'<th scope="row">.*?href="/dqm4/skill/([^"]+)\.html"', row, re.S)
        td = between(row, "<td>", "</td>")
        if not th or not td:
            continue
        # リンクの無い名前（中身を確認中の「竜の片鱗」のような）も進化に使うので、名前で拾う
        srcs = [text(n) for n in re.findall(r'class="skill-ref[^"]*"[^>]*>(.*?)</(?:a|span)>', td)]
        how = text(between(td, '<small class="evo-how-mini">', "</small>"))
        if how == "1つだけ":
            need = 1
        elif how == "2つとも":
            need = len(srcs)
        elif how == "このうちどれか2つ":
            need = 2
        else:
            need = None
            warn(f"スキルの進化: 条件が読めない「{how}」（{th.group(1)}）")
        evo.setdefault(th.group(1), []).append({"from": srcs, "need": need})
    return skills, evo


def parse_monster_list(raw: Path) -> list[dict]:
    s = read(raw / "monsters.html")
    out = []
    for attrs, row in re.findall(r"<tr data-row([^>]*)>(.*?)</tr>", s, re.S):
        a = dict(re.findall(r'data-([a-z-]+)="([^"]*)"', attrs))
        # 名前の書き方: 2026-12-16 は <span class="ml-nn">、2026-12-10 までは <span>
        m = re.search(r'href="/dqm4/monster/([^"]+)\.html".*?<span(?: class="ml-nn")?>([^<]+)</span>', row, re.S)
        if not m:
            warn("モンスター一覧: 名前のない行")
            continue
        fam = a.get("family", "")
        if fam not in FAMILY_ID:
            warn(f"モンスター一覧: 知らない系統「{fam}」（{text(m.group(2))}）")
        if a.get("rank") not in RANKS:
            warn(f"モンスター一覧: 知らないランク「{a.get('rank')}」（{text(m.group(2))}）")
        # 能力の値: data-s="HP,MP,攻撃,守備,素早さ,賢さ,合計"（2026-12-10 までは data-s-hp などに分かれていた）
        keys = ("hp", "mp", "attack", "defense", "speed", "wisdom")
        nums = [int(x) for x in a.get("s", "").split(",") if x.isdigit()] or [int(a.get(f"s-{k}", 0) or 0) for k in keys]
        if len(nums) < 6 or 0 in nums[:6] or (len(nums) > 6 and sum(nums[:6]) != nums[6]):
            warn(f"モンスター一覧: 能力の値が読めない・合計が合わない（{text(m.group(2))}）{nums}")
        out.append(
            {
                "no": int(a["no"]),
                "slug": m.group(1),
                "name": text(m.group(2)),
                "kana": a.get("key", ""),
                "rank": a.get("rank"),
                "fam": FAMILY_ID.get(fam),
                "size": a.get("size"),
                # 基礎値（種族ごとの能力の上限のもと。性格・＋値・系統ボーナス・行動回数の特性の補正を入れる前）
                "cap": dict(zip(keys, nums)),
            }
        )
    return out


def parse_accessory(raw: Path) -> dict[str, dict]:
    """アクセサリー強化でつけられる特性（必要なゴールドと素材）"""
    s = read(raw / "accessory-upgrade.html")
    out = {}
    for card in re.findall(r'<article class="au-card"[^>]*>(.*?)</article>', s, re.S):
        name = text(between(card, "<h4>", "</h4>"))
        gold = re.search(r'class="au-gold">([\d,]+)G', card)
        mats = re.findall(r'data-filter-set="([^"]+)".*?<b>×(\d+)</b>', card, re.S)
        if not name or not gold or not mats:
            warn(f"アクセサリー強化: 読めない特性「{name or text(card)[:30]}」")
            continue
        out[name] = {"gold": int(gold.group(1).replace(",", "")), "mats": [[html.unescape(m), int(n)] for m, n in mats]}
    total = re.search(r"つけられる特性（(\d+)種）", s)
    if not total or int(total.group(1)) != len(out):
        warn(f"アクセサリー強化: ページの表記 {total.group(1) if total else '?'}種 と読めた {len(out)}種 が合わない")
    return out


def parse_expedition(raw: Path) -> list[dict]:
    """モンスター探検隊の探検先と、そこでもらえる素材（アクセサリー強化に使う）"""
    s = read(raw / "expedition.html")
    rewards = between(s, 'id="rewards"', "</section>")
    out = []
    for part in re.split(r'(?=<h3 class="ex-region-title">)', rewards)[1:]:
        region = text(between(part, '<h3 class="ex-region-title">', "</h3>"))
        for card in re.findall(r'<article class="ex-dest-card"[^>]*>(.*?)</article>', part, re.S):
            place = text(between(card, "<h4>", "</h4>"))
            mats = [text(m) for m in re.findall(r'<a class="ex-mat-chip"[^>]*>(.*?)</a>', card)]
            count = re.search(r"追加報酬 (\d+)種", text(card))
            if not place or not count or int(count.group(1)) != len(mats):
                warn(f"探検隊: {place or '?'} の素材の数が、ページの表記と合わない（読めた {len(mats)}種）")
            out.append({"place": place, "region": region, "mats": mats})
    if not out:
        warn("探検隊: 探検先が1つも読めない")
    return out


def parse_proof_chests(raw: Path) -> dict[str, list[str]]:
    """スキルの証が入っている宝箱の場所（スキルの名前 → 場所）"""
    t = text(read(raw / "field-items.html"))
    out: dict[str, list[str]] = {}
    for name, place in re.findall(r"(\S+)の証 \d+エリア・宝箱など\d+ いちばん多い：(.+?)（1回だけ）", t):
        out.setdefault(name, []).append(place)
    return out


# ---------------------------------------------------------------- 1件ごとのページ


def parse_power(h: str) -> str:
    """威力・成功率の数値（「ダメージ 90〜220（かしこさ100〜699）」「通常攻撃の1.2倍」「成功率80%」）"""
    parts = []
    for p in re.findall(r'<span class="abp-p"[^>]*>(.*?)</span></span>|<span class="abp-p"[^>]*>(.*?)</span>(?=<span class="abp-p"|</span>)', h, re.S):
        seg = p[0] or p[1]
        label = text(between(seg, '<span class="abp-l">', "</span>"))
        value = text(between(seg, '<b class="abp-v">', "</b>"))
        sub = text(between(seg, '<small class="abp-s">', "</small>"))
        if not value:
            continue
        parts.append(f"{label}{value}" + (f"（{sub}）" if sub else ""))
    return " ".join(parts)


def parse_skill_page(path: Path, name: str) -> list[dict]:
    """スキルのページ: 何ptで何を覚えるか（特技・効果）"""
    s = read(path)
    rows = re.split(r'<div class="skill-point-row">', between(s, '<div class="skill-point-list">', "</section>"))[1:]
    stages = []
    for row in rows:
        pt = re.search(r'<span class="skill-point-num">(\d+)', row)
        link = re.search(r'href="/dqm4/(ability|trait)/([^"]+)\.html">(.*?)</a>', row)
        kind = text(between(row, 'class="move-kind', "</span>").split(">", 1)[-1])
        strong = between(row, "<strong>", "</strong>")
        plain = text(re.sub(r'<span class="move-kind[^"]*">.*?</span>', "", strong))
        if pt and not link and kind == "効果" and plain:
            # 「攻撃力+16」のように、特性の一覧に無い能力アップ（リンクが無い）。名前だけ持つ
            stages.append({"pt": int(pt.group(1)), "kind": kind, "type": "effect", "name": plain})
            continue
        if not pt or not link:
            label = text(row)[:40]
            warn(f"スキル「{name}」: 読めない段「{label}」")
            continue
        stage = {"pt": int(pt.group(1)), "kind": kind, "type": "move" if link.group(1) == "ability" else "trait", "name": text(link.group(3))}
        power = parse_power(between(row, '<span class="abp-brief', "</div>"))
        if power:
            stage["power"] = power
        stages.append(stage)
    if not stages:
        warn(f"スキル「{name}」: 覚える特技・効果が1つも読めない（確認中のスキル？）")
    return stages


def parse_skill_ways(path: Path, name: str) -> tuple[list[dict], list[str]]:
    """スキルの手に入れ方（証の入手元・タマゴなど）と、図鑑でこのスキルを持つモンスターの名前"""
    s = read(path)
    ways = []
    for sec in re.findall(r"<section[^>]*>(.*?)</section>", s, re.S):
        title = text(between(sec, "<h2>", "</h2>"))
        if title == "このスキルの入手方法":
            # 「タマゴ」「スカウトパーク」などの見出しだけ使う（説明の文は出典の言葉なので写さない）
            ways += [{"how": text(t)} for t in re.findall(r'<span class="kind-tag[^"]*">(.*?)</span>', sec, re.S)]
        elif title == "証から覚える":
            for part in re.split(r"(?=<h3>)", sec)[1:]:
                how = {"通信ショップで買う": "証：通信ショップ", "他国マスターからもらう": "証：他国マスター", "強敵を倒してもらう": "証：強敵"}.get(
                    text(between(part, "<h3>", "</h3>"))
                )
                if not how:
                    warn(f"スキル「{name}」: 知らない証の入手方法「{text(between(part, '<h3>', '</h3>'))}」")
                    continue
                for li in re.findall(r"<li>(.*?)</li>", between(part, '<ul class="skill-shou-list">', "</ul>"), re.S):
                    at, note = text(between(li, '">', "</a>")), text(between(li, "<span>", "</span>")).removeprefix("出た場所：")
                    ways.append({"how": how, "at": at, **({"note": note} if note else {})})
    held = re.search(r"<h2>このスキルを持つモンスター（\d+種）</h2>(.*?)</section>", s, re.S)
    return ways, [text(n) for n in re.findall(r"<span>(.*?)</span>", held.group(1))] if held else []


def parse_monster_page(path: Path, name: str) -> dict:
    s = read(path)
    out: dict = {}

    # 入手方法
    get = between(s, '<section class="panel mon-get"', "</section>")
    blocks = re.split(r'<div class="get-block">', get)[1:]
    ways = []
    for b in blocks:
        title = text(between(b, "<h3>", "</h3>"))
        get_titles[title] = get_titles.get(title, 0) + 1
        if title == "フィールドで出会う":
            places = []
            for region_html in re.split(r'<div class="get-region">', b)[1:]:
                region = text(between(region_html, "<h4>", "</h4>"))
                for li in re.findall(r'<li class="get-loc">(.*?)</li>', region_html, re.S):
                    place = text(between(li, "<b>", "</b>"))
                    time = [t for t in ("昼", "夜") if f'class="t-{"day" if t == "昼" else "night"}"' in li]
                    tags = [text(t) for t in re.findall(r'<span class="sp-tag"[^>]*>(.*?)</span>', li)]
                    places.append({"region": region, "place": place, "time": time, **({"tags": tags} if tags else {})})
            scout2 = [text(n) for n in re.findall(r'<ul class="get-wild-list">(.*?)</ul>', b, re.S)[0:1] for n in re.findall(r'<a [^>]*>(.*?)</a>', n)] if '<ul class="get-wild-list">' in b else []
            # 「フィールドには出現しません」の欄は見出しだけあって場所が無い。そのときは入れない
            if places:
                ways.append({"how": "field", "places": places})
            elif "get-none" not in b:
                warn(f"{name}: フィールドの出現場所が読めない")
            if scout2:
                out["scout2"] = scout2
        elif title == "配合で作る":
            recipes = []
            for li in re.findall(r"<li>(.*?)</li>", between(b, '<ul class="bt-sum">', "</ul>"), re.S):
                kind = text(between(li, '<span class="kind-tag', "</span>").split(">", 1)[-1])
                recipe_kinds[re.sub(r"（.ランク）", "", kind)] = recipe_kinds.get(re.sub(r"（.ランク）", "", kind), 0) + 1
                if "bt-sum-four" in li:
                    # 4体配合: 親1 = A × B の子、親2 = C × D の子（親の種族は自由）
                    pairs = []
                    for pair in re.findall(r'<span class="bt-sum-pair">(.*?)</span></span>', li + "</span>", re.S):
                        names = [text(n) for n in re.findall(r'<a class="bt-mini"[^>]*>(.*?)</a>', pair)]
                        if len(names) != 2:
                            warn(f"{name}: 4体配合の組が読めない「{text(pair)}」")
                            continue
                        pairs.append(names)
                    recipes.append({"kind": kind, "grand": pairs})
                    continue
                formula = between(li, '<span class="bt-sum-f">', "</span></li>") or li
                parts = []
                for part in re.split(r'<span class="bt-sum-x">×</span>', formula):
                    mon = re.search(r'href="/dqm4/monster/[^"]+\.html".*?<span>(.*?)</span>', part, re.S)
                    if mon:
                        parts.append({"m": text(mon.group(1))})
                    elif "bt-sum-fam" in part:
                        parts.append({"fam": FAMILY_ID.get(text(part), text(part))})
                    else:
                        parts.append({"text": text(part)})
                recipes.append({"kind": kind, "parents": parts})
            ways.append({"how": "breed", "recipes": recipes})
        else:
            # フィールド・配合のほかの入手方法（見出しだけ持つ。中身の文は出典の言葉なので写さない）
            ways.append({"how": "other", "title": title})
    out["get"] = ways

    # スキル（このモンスターが最初から持つスキル）
    sk = re.search(r'<h2 id="skill-h">.*?href="/dqm4/skill/[^"]+\.html">(.*?)</a>', s, re.S)
    if sk:
        out["skill"] = text(sk.group(1))
    else:
        warn(f"{name}: スキルが読めない")

    # 特性（使える条件: はじめから・Lv.20 など。L は L サイズのときだけ）
    traits = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", between(s, '<table class="data-table trait-table">', "</table>"), re.S):
        when = re.search(r'<td class="c-when">(.*?)</td>', row, re.S)
        link = re.search(r'href="/dqm4/trait/[^"]+\.html">(.*?)</a>', row)
        if not when or not link:
            continue
        w = text(re.sub(r'<span class="l-mark".*?</span>', "", when.group(1)))
        lv = 0 if w == "はじめから" else int(w.removeprefix("Lv.")) if re.fullmatch(r"Lv\.\d+", w) else None
        if lv is None:
            warn(f"{name}: 特性の条件が読めない「{w}」")
            continue
        t = {"name": text(link.group(1)), "lv": lv}
        if 'class="l-mark"' in when.group(1):
            t["l"] = True
        traits.append(t)
    out["traits"] = traits

    # 能力の上限（S・L サイズ。性格・＋値・系統ボーナスなし）。基礎値にサイズと行動回数の特性の倍率を掛けた値だが、
    # 端数の切り方で1ずれることがあるので、計算せずにページの値を使う
    caps = re.search(r"data-sz-caps([^>]*)>", s)
    nums = {k: json.loads(html.unescape(v)) for k, v in re.findall(r'data-(s|l|fb)="(\[.*?\])"(?=[ >]|$)', caps.group(1))} if caps else {}
    if {"s", "l", "fb"} <= nums.keys():
        out["base"], out["capS"], out["capL"] = nums["fb"][0], nums["s"], nums["l"]
        # 行動回数の特性などで下がる倍率（能力ごと）。1倍だけなら持たない
        for key, rate in (("rateS", nums["fb"][1]), ("rateL", nums["fb"][2])):
            if any(r != 1 for r in rate):
                out[key] = [round(r, 6) for r in rate]
    else:
        warn(f"{name}: S・L サイズの能力の上限が読めない")

    # 耐性（Sサイズ・Lサイズ。名前・効き方・数値）
    res = {}
    for size in ("s", "l"):
        # ふだん L サイズのモンスターは L の欄が先、S の欄が後に並ぶ。どちらが先でも、次の欄の手前までで切る
        # （欄をまたいで読むと、後の欄の値で上書きしてしまう）
        pane = between(between(s, 'id="resist"', "</section>"), f'<div class="res-pane res-pane-{size}">', '<div class="res-pane ')
        vals = {}
        # L サイズの状態異常は値の後ろに「+50」の印（<small>）が付く。
        # 効き方の名前は数値だけでは決まらない（125 が「無効」のことも「回復」のこともある）ので、両方持つ
        for item in re.findall(r'<span class="rv-name">(.*?)</span>.*?<span class="rv-badge">(.*?)</span><span class="rv-val">(-?\d+)', pane, re.S):
            vals[text(item[0])] = [text(item[1]), int(item[2])]
            res_labels.setdefault(text(item[1]), set()).add(int(item[2]))
        if vals:
            res[size.upper()] = vals
    if not res:
        warn(f"{name}: 耐性が読めない")
        return out
    out["res"] = pack_resist(res, name)
    return out


def pack_resist(res: dict, name: str) -> dict:
    """耐性を小さく持つ: S は「効き方の1文字×19」と「値×19」。L は S と違う項目だけ（項目の番号 → [1文字, 値]）"""
    packed = {}
    s = res.get("S", {})
    if list(s) != RESIST_KEYS:
        warn(f"{name}: 耐性の項目・並びが想定と違う {list(s)}")
        return {}
    for label, _ in s.values():
        if label not in RESIST_CODE:
            warn(f"{name}: 知らない効き方「{label}」")
            return {}
    packed["s"] = "".join(RESIST_CODE[label] for label, _ in s.values())
    packed["v"] = [v for _, v in s.values()]
    diff = {}
    for i, key in enumerate(RESIST_KEYS):
        lv = res.get("L", {}).get(key)
        if lv and lv != s[key]:
            if lv[0] not in RESIST_CODE:
                warn(f"{name}: 知らない効き方「{lv[0]}」")
                continue
            diff[str(i)] = [RESIST_CODE[lv[0]], lv[1]]
    # L サイズは状態異常6種だけが S より50高い。違っていたら読み間違いを疑う
    for i, key in enumerate(RESIST_KEYS):
        lv = res.get("L", {}).get(key)
        want = s[key][1] + (50 if key in RESIST_STATUS else 0)
        if not lv or lv[1] != want:
            warn(f"{name}: L サイズの{key}の耐性が想定と違う（S {s[key][1]}・L {lv[1] if lv else 'なし'}）")
    if diff:
        packed["l"] = diff
    return packed


# ---------------------------------------------------------------- 読みがな（検索用）

ROMA = {}
for row in """a i u e o:あ い う え お
ka ki ku ke ko:か き く け こ
ga gi gu ge go:が ぎ ぐ げ ご
sa shi su se so:さ し す せ そ
za ji zu ze zo:ざ じ ず ぜ ぞ
ta chi tsu te to:た ち つ て と
da di du de do:だ ぢ づ で ど
na ni nu ne no:な に ぬ ね の
ha hi fu he ho:は ひ ふ へ ほ
ba bi bu be bo:ば び ぶ べ ぼ
pa pi pu pe po:ぱ ぴ ぷ ぺ ぽ
ma mi mu me mo:ま み む め も
ya yu yo:や ゆ よ
ra ri ru re ro:ら り る れ ろ
wa wo:わ を
kya kyu kyo:きゃ きゅ きょ
gya gyu gyo:ぎゃ ぎゅ ぎょ
sha shu sho she:しゃ しゅ しょ しぇ
ja ju jo je:じゃ じゅ じょ じぇ
cha chu cho che:ちゃ ちゅ ちょ ちぇ
nya nyu nyo:にゃ にゅ にょ
hya hyu hyo:ひゃ ひゅ ひょ
bya byu byo:びゃ びゅ びょ
pya pyu pyo:ぴゃ ぴゅ ぴょ
mya myu myo:みゃ みゅ みょ
rya ryu ryo:りゃ りゅ りょ
fa fi fe fo:ふぁ ふぃ ふぇ ふぉ
ti di tyu:てぃ でぃ てゅ
si zi tu hu ci:し じ つ ふ ち""".splitlines():
    keys, vals = row.split(":")
    for k, v in zip(keys.split(), vals.split()):
        ROMA.setdefault(k, v)
ROMA_KEYS = sorted(ROMA, key=len, reverse=True)


def romaji_to_kana(r: str) -> str | None:
    out, i = [], 0
    while i < len(r):
        c = r[i]
        if c == "n" and (i + 1 == len(r) or r[i + 1] not in "aiueoy"):
            out.append("ん")
            i += 1
            continue
        if i + 1 < len(r) and c == r[i + 1] and c not in "aiueon":
            out.append("っ")
            i += 1
            continue
        for k in ROMA_KEYS:
            if r.startswith(k, i):
                out.append(ROMA[k])
                i += len(k)
                break
        else:
            return None
    return "".join(out)


KANJI = re.compile(r"[一-鿿々]")

# slug がローマ字読みになっていない（attack-plus8・action2 など）か、つづりがゲームの読みと違う名前の読み
READINGS = {
    "マホトラ攻撃": "まほとらこうげき",
    "マホトラ踊り": "まほとらおどり",
    "息をすいこむ": "いきをすいこむ",
    "必中拳": "ひっちゅうけん",
    "ランディオル大帝": "らんでぃおるたいてい",
    "邪竜軍王ガリンガ": "じゃりゅうぐんおうがりんが",
    "覇海軍王ジャコラ": "はかいぐんおうじゃこら",
    "鉄鬼軍王キラゴルド": "てっきぐんおうきらごるど",
    "妖魔軍王ブギー": "ようまぐんおうぶぎー",
    "屍騎軍王ゾルデ": "しきぐんおうぞるで",
    "魔軍司令ホメロス": "まぐんしれいほめろす",
    "放浪パンダ": "ほうろうぱんだ",
    "邪神の子": "じゃしんのこ",
    "黄泉のほのお": "よみのほのお",
    "ほうらい大王": "ほうらいだいおう",
    "くもの大王": "くものだいおう",
    "わかめ王子": "わかめおうじ",
    "王のはかもり": "おうのはかもり",
    "デンデン竜": "でんでんりゅう",
    "竜王": "りゅうおう",
    "竜神王": "りゅうじんおう",
    "一番槍": "いちばんやり",
    "電撃の心": "でんげきのこころ",
    "会心封じ": "かいしんふうじ",
}
# 「攻撃力+8」「2回行動」のように、slug が英語の名前に使う言葉の読み
WORDS = {"攻撃力": "こうげきりょく", "守備力": "しゅびりょく", "最大": "さいだい", "回行動": "かいこうどう"}


def reading(name: str, slug: str) -> str | None:
    """漢字を含む名前の読み。出典の slug がローマ字読みなのでかなに戻す（戻せない・名前と合わないときは None）"""
    if not KANJI.search(name):
        return None
    if name in READINGS:
        return READINGS[name]
    words = name
    for k, v in WORDS.items():
        words = words.replace(k, v)
    if not KANJI.search(words):
        return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in words).lower()
    # 名前の中の英字（HP・MP・SP）と末尾の数字はそのまま残し、間だけをかなに戻す
    plain = slug.replace("-", "").replace("_", "")
    keep = "|".join(sorted({x.lower() for x in re.findall(r"[A-Z]+|\d+", name)}, key=len, reverse=True))
    parts = re.split(f"({keep})", plain) if keep else [plain]
    out = [p if i % 2 else romaji_to_kana(p) for i, p in enumerate(parts)]
    if None in out:
        return None
    r = "".join(x or "" for x in out)
    if not r:
        return None
    # 名前に含まれるかな（ひらがな・カタカナをひらがなにして）が、読みに順に現れるか確かめる
    kana = [chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in name if "ぁ" <= c <= "ゖ" or "ァ" <= c <= "ヶ"]
    pos = 0
    for c in kana:
        pos = r.find(c, pos)
        if pos < 0:
            return None
        pos += 1
    # かなの部分は名前のとおりに戻す（ローマ字では「ラプソーン」が「らぷそおん」になってしまう）
    hira = "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in name).lower()
    pattern = "".join(
        f"({'.+?'})" if KANJI.match(p) else "".join("." if c == "ー" else re.escape(c) for c in p)
        for p in re.findall(r"[一-鿿々]+|[^一-鿿々]+", hira)
    )
    m = re.fullmatch(pattern, r)
    if m:
        yomi = iter(m.groups())
        r = re.sub(r"[一-鿿々]+", lambda _: next(yomi), hira)
    return r


# ---------------------------------------------------------------- 組み立て


def main() -> None:
    raw = Path(sys.argv[1])
    desc_out = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    descs: dict = {}
    moves = parse_moves(raw, descs)
    traits = parse_traits(raw, descs)
    skills, evo = parse_skill_list(raw)
    mons = parse_monster_list(raw)
    slug_to_skill = {s["slug"]: s["name"] for s in skills}
    move_names = {m["name"] for m in moves}
    trait_names = {t["name"] for t in traits}
    skill_names = {s["name"] for s in skills}
    mon_names = {m["name"] for m in mons}

    # スキル: 覚える特技・効果と、進化のしかた
    missing_pages = []
    holders: dict[str, list[str]] = {}
    for i, sk in enumerate(skills, 1):
        page = raw / "skill" / f"{sk['slug']}.html"
        if i % 50 == 0:
            sys.stderr.write(f"▶ 実行中 スキル [{i}/{len(skills)}]\n")
        if not page.exists():
            missing_pages.append(f"skill/{sk['slug']}")
            continue
        sk["stages"] = parse_skill_page(page, sk["name"])
        ways, holders[sk["name"]] = parse_skill_ways(page, sk["name"])
        if ways:
            sk["ways"] = ways
        if sk["slug"] in evo:
            sk["from"] = evo[sk["slug"]]
        r = reading(sk["name"], sk["slug"])
        if r:
            sk["kana"] = r
    for slug in evo:
        if slug not in slug_to_skill:
            warn(f"進化の表: 一覧に無いスキル {slug}")

    # モンスター（一覧の読みは、漢字がそのまま残っている）
    for i, m in enumerate(mons, 1):
        if KANJI.search(m["kana"]):
            m["kana"] = reading(m["name"], m["slug"]) or m["kana"]
        if i % 100 == 0:
            sys.stderr.write(f"▶ 実行中 モンスター [{i}/{len(mons)}]\n")
        page = raw / "monster" / f"{m['slug']}.html"
        if not page.exists():
            missing_pages.append(f"monster/{m['slug']}")
            continue
        m.update(parse_monster_page(page, m["name"]))
        base = list(m["cap"].values())
        if m.pop("base", base) != base:
            warn(f"{m['name']}: 基礎値が一覧とモンスターのページで違う")
        # S の上限が基礎値と同じなら持たない（違うのは S でも行動回数の特性を持つモンスターと、HP の低いメタル系だけ）
        if m.get("capS") == base:
            del m["capS"]

    for x in moves + traits:
        r = reading(x["name"], x["slug"])
        if r:
            x["kana"] = r

    # 名前のつながりを確かめる（つながらないものはレポートへ）
    dangling = []
    # スキルのページの「持つモンスター」と、モンスターのページの「スキル」が同じか
    for name, listed in holders.items():
        mine = {m["name"] for m in mons if m.get("skill") == name}
        if listed and mine and set(listed) != mine:
            dangling.append(f"スキル「{name}」を持つモンスターが、スキルのページとモンスターのページで違う: {sorted(set(listed) ^ mine)}")
    # どこからも手に入らないスキル
    scout2 = {x for m in mons for x in m.get("scout2", [])}
    for sk in skills:
        if not any(m.get("skill") == sk["name"] for m in mons) and sk["name"] not in scout2 and not sk.get("from") and not sk.get("ways"):
            dangling.append(f"スキル「{sk['name']}」の手に入れ方が出典に載っていない")
    # アクセサリー強化でつけられる特性
    accessory = parse_accessory(raw)
    for t in traits:
        if t["name"] in accessory:
            t["acc"] = accessory[t["name"]]
    for name in accessory:
        if name not in trait_names:
            dangling.append(f"アクセサリー強化の特性「{name}」が一覧に無い")
    # 証の宝箱
    for name, places in parse_proof_chests(raw).items():
        sk = next((s for s in skills if s["name"] == name), None)
        if not sk:
            dangling.append(f"宝箱の「{name}の証」のスキルが一覧に無い")
            continue
        sk["ways"] = [{"how": "証：宝箱", "at": p} for p in places] + sk.get("ways", [])
    # 探検隊でもらえる素材。強化に使う素材が全部どこかでもらえるか
    expeditions = parse_expedition(raw)
    given = {m for e in expeditions for m in e["mats"]}
    for m in sorted({m for a in accessory.values() for m, _ in a["mats"]} - given):
        dangling.append(f"強化の素材「{m}」は、探検隊のどこでももらえない")
    # どのモンスターも持たず、スキルでも覚えず、アクセサリーにも付かない特性は、読み落としを疑う
    used = {t["name"] for m in mons for t in m.get("traits", [])} | {st["name"] for sk in skills for st in sk.get("stages", []) if st["type"] == "trait"}
    for t in traits:
        if t["name"] not in used and "acc" not in t:
            dangling.append(f"特性「{t['name']}」の手に入れ方が無い（モンスター・スキル・アクセサリーのどれにも出てこない）")
    for sk in skills:
        for st in sk.get("stages", []):
            if st["type"] == "effect":
                continue
            if st["name"] not in (move_names if st["type"] == "move" else trait_names):
                dangling.append(f"スキル「{sk['name']}」{st['pt']}pt → {'特技' if st['type'] == 'move' else '特性'}「{st['name']}」が一覧に無い")
        for e in sk.get("from", []):
            for src in e["from"]:
                if src not in skill_names:
                    dangling.append(f"スキル「{sk['name']}」の進化元「{src}」が一覧に無い（出典で確認中）")
    for m in mons:
        if m.get("skill") and m["skill"] not in skill_names:
            dangling.append(f"{m['name']}: スキル「{m['skill']}」が一覧に無い")
        for s2 in m.get("scout2", []):
            if s2 not in skill_names:
                dangling.append(f"{m['name']}: スカウト時の2つ目のスキル「{s2}」が一覧に無い")
        for t in m.get("traits", []):
            if t["name"] not in trait_names:
                dangling.append(f"{m['name']}: 特性「{t['name']}」が一覧に無い")
        for w in m.get("get", []):
            for rcp in w.get("recipes", []):
                for p in rcp.get("parents", []):
                    if "m" in p and p["m"] not in mon_names:
                        dangling.append(f"{m['name']}: 配合の親「{p['m']}」が一覧に無い")
                for pair in rcp.get("grand", []):
                    for g in pair:
                        if g not in mon_names:
                            dangling.append(f"{m['name']}: 4体配合の祖父母「{g}」が一覧に無い")

    # 効果の説明（このアプリの言葉で書いたもの）
    sums = {}
    if SUMMARIES.exists():
        for line in SUMMARIES.read_text(encoding="utf-8").splitlines():
            if not line.strip() or line.startswith("#"):
                continue
            kind, name, summary = line.split("\t")
            sums[(kind, name)] = summary
    for kind, items in (("move", moves), ("trait", traits)):
        for x in items:
            if (kind, x["name"]) in sums:
                x["sum"] = sums[(kind, x["name"])]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    meta = {"source": SOURCE_URL, "fetched": date.today().isoformat()}

    def dump(name: str, items: list) -> None:
        (OUT_DIR / f"{name}.json").write_text(json.dumps({**meta, name: items}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    dump("moves", moves)
    dump("traits", traits)
    dump("skills", skills)
    dump("monsters", mons)
    dump("expeditions", expeditions)
    if desc_out:
        desc_out.write_text(json.dumps(descs, ensure_ascii=False, indent=1), encoding="utf-8")

    no_sum = {k: [x["name"] for x in items if "sum" not in x] for k, items in (("特技", moves), ("特性", traits))}
    lines = [
        "# DQM4 じてんデータの取り込みレポート",
        "",
        f"`tools/import-gamecap-dqm4.py` が出力。出典: {SOURCE_URL}（取得 {meta['fetched']}）",
        "",
        "| 種類 | 件数 |",
        "|---|---|",
        f"| 探検隊の探検先 | {len(expeditions)}（素材 {len(given)}種） |",
        f"| モンスター | {len(mons)} |",
        f"| スキル | {len(skills)}（覚える段 {sum(len(s.get('stages', [])) for s in skills)}） |",
        f"| 特技 | {len(moves)}（効果の説明なし {len(no_sum['特技'])}） |",
        f"| 特性 | {len(traits)}（効果の説明なし {len(no_sum['特性'])}・アクセサリーに付けられる {len(accessory)}） |",
        "",
        f"## 取れなかったページ（{len(missing_pages)}）",
        "",
        *[f"- {p}" for p in missing_pages],
        "",
        f"## つながらない名前（{len(dangling)}）",
        "",
        *[f"- {d}" for d in dangling],
        "",
        "## 入手方法の見出し",
        "",
        *[f"- {k}: {v}体" for k, v in sorted(get_titles.items(), key=lambda kv: -kv[1])],
        "",
        "## 配合の種類（配合で作る欄）",
        "",
        *[f"- {k}: {v}" for k, v in sorted(recipe_kinds.items(), key=lambda kv: -kv[1])],
        "",
        "## 耐性の効き方と数値",
        "",
        *[f"- {k}: {', '.join(str(v) for v in sorted(vs))}" for k, vs in sorted(res_labels.items(), key=lambda kv: min(kv[1]))],
        "",
        f"## 読めなかった箇所（{len(warnings)}）",
        "",
        *[f"- {w}" for w in warnings],
        "",
    ]
    REPORT.write_text("\n".join(lines), encoding="utf-8")
    sys.stderr.write(
        f"✓ 完了 モンスター{len(mons)} スキル{len(skills)} 特技{len(moves)} 特性{len(traits)}"
        f" ／ 取れなかったページ{len(missing_pages)} つながらない名前{len(dangling)} 読めなかった箇所{len(warnings)}\n"
    )


if __name__ == "__main__":
    main()
