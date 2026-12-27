#!/bin/zsh -l
# 双击启动：打开浏览器并运行本地程序。关闭这个窗口就会停止。
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "没有找到 Node.js，请先安装 Node 20.11 以上版本"; read -k1; exit 1; }
[ -d node_modules ] || npm install || exit 1
(sleep 1; open "http://localhost:4860") &
exec node server.js
