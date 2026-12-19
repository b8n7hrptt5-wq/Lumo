#!/bin/zsh -f
set -eu
pack="${0:A:h}/课程.lumopack"
if [[ ! -d "$pack" || -L "$pack" ]]; then
  print -u2 '找不到同目录的「课程.lumopack」。请先解压整个文件夹。'
  exit 1
fi
print '正在打开 Lumo，请在应用内查看校验与写入进度。'
/usr/bin/open -a Lumo "$pack" || { print -u2 '请先安装并运行一次 Lumo 1.0.14 或更新版本。'; exit 1; }
