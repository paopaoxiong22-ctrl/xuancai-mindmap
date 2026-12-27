#!/bin/sh
# 用法：先在任意空文件夹里 npm i simple-mind-map@0.14.0-fix.3 esbuild@0.25，再把那个文件夹作为参数传进来。
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
LAB=${1:?请给出装有 simple-mind-map 和 esbuild 的文件夹}
cp "$HERE/entry.js" "$LAB/entry.mjs"
cd "$LAB"
npx esbuild entry.mjs --bundle --format=esm --minify --legal-comments=eof --outfile="$HERE/../vendor/mindmap-engine.js"
