#!/bin/sh
# 攻略サイトのページを、間隔をあけて1枚ずつ取ってくる（取り込みスクリプトの入力にする）。
#
# 使い方:  sh tools/fetch-pages.sh <URL一覧.txt> <保存先フォルダ> [間隔の秒数=1.5]
# 入力:    URL一覧（1行1URL）
# 出力:    <保存先>/<URLの最後の部分>（取ってある分は飛ばすので、途中で止めても続きから再開できる）
#          <保存先>/_failed.txt（取れなかった URL）
#
# 相手のサーバーに負担をかけないよう、1枚ずつ・間隔をあけて取る。robots.txt で禁止されたパスは一覧に入れないこと。
# 保存先は tools/.cache/ の下にする（git に入れない。.gitignore 済み）。
set -u
list="$1"
out="$2"
delay="${3:-1.5}"
mkdir -p "$out"
: > "$out/_failed.txt"
total=$(grep -c . "$list")
i=0
grep . "$list" | while IFS= read -r url; do
  i=$((i + 1))
  name=$(basename "${url%%\?*}")
  if [ -s "$out/$name" ]; then
    continue
  fi
  printf '▶ 取得中 [%d/%d] %s\n' "$i" "$total" "$name" >&2
  if ! curl -sS --fail -m 60 --retry 2 --retry-delay 5 -A "Mozilla/5.0 (personal fan-site data import)" -o "$out/$name.part" "$url"; then
    echo "$url" >> "$out/_failed.txt"
    rm -f "$out/$name.part"
  else
    mv "$out/$name.part" "$out/$name"
  fi
  sleep "$delay"
done
printf '✓ 完了 %s（失敗 %d 件）\n' "$out" "$(grep -c . "$out/_failed.txt")" >&2
