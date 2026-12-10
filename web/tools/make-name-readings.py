# 漢字を含むモンスター名の読みがな表を作る（名前の対応表で「大王イカ」と「だいおうイカ」を突き合わせるため）。
#
# 使い方:  python -X utf8 tools/make-name-readings.py
#          （pykakasi が要る。プロジェクトの依存にはしないので、作業用の仮想環境に入れて実行する:
#            python -m venv <作業フォルダ>/kakasi-venv && <作業フォルダ>/kakasi-venv/Scripts/python -m pip install pykakasi）
# 入力:    src/data/titles/*.json, src/data/dqm4-monsters.json
# 出力:    tools/sources/aliases/readings.json（名前 → ひらがなの読み。漢字を含む名前だけ）
#
# 読みは機械の推定なので固有名詞で外れることがある。外れても対応表の「候補」が漏れるだけで、
# まとめる判断は人が judgments.csv で行う。直したい読みは readings.json を手で直してよいが、
# 再実行すると上書きされるので、直したものは MANUAL に足す。
import json
import re
from pathlib import Path

import pykakasi

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "src" / "data"
OUT = HERE / "sources" / "aliases" / "readings.json"

# 機械の読みが外れるときの手直し（名前 → 読み）
MANUAL: dict[str, str] = {}

KANJI = re.compile(r"[一-鿿々]")


def all_names() -> set[str]:
    names: set[str] = set()
    for f in sorted((DATA / "titles").glob("*.json")):
        names.update(m["name"] for m in json.loads(f.read_text(encoding="utf-8"))["monsters"])
    dqm4 = json.loads((DATA / "dqm4-monsters.json").read_text(encoding="utf-8"))
    names.update(m["name"] for m in dqm4["monsters"])
    return names


def main() -> None:
    kks = pykakasi.kakasi()
    readings = {}
    for name in sorted(n for n in all_names() if KANJI.search(n)):
        readings[name] = MANUAL.get(name) or "".join(part["hira"] for part in kks.convert(name))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(readings, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(readings)} 件の読みを {OUT} に書きました")


if __name__ == "__main__":
    main()
