#!/bin/zsh
# 双击启动。关闭这个窗口，程序就会停止。
cd "$(dirname "$0")/app" || exit 1
if ! ./node -v >/dev/null 2>&1; then
  echo "这个版本和你的电脑不匹配。"
  echo "点屏幕左上角苹果图标 →「关于本机」：芯片写 Apple M 开头的用「M系列」版，写 Intel 的用「英特尔」版。"
  echo "系统需要 macOS 11 或更新。"
  read -k1 "?按任意键关闭"
  exit 1
fi
./node launcher.mjs || read -k1 "?按任意键关闭"
