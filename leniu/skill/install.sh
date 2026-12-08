#!/bin/bash
# 安装「安卓设备调试平台」的 AI skill（leniu-device-pool）
# 用法：bash install.sh <你的接口令牌>
# 接口令牌：登录 http://192.168.10.201:7100 → 设置 → 密钥 → 接口令牌 → 新建
set -e
TOKEN="$1"
URL="${LENIU_STF_URL:-http://192.168.10.201:7100}"
RAW="https://raw.githubusercontent.com/zhaoliangnew/stf/leniu/leniu/skill/leniu-device-pool"
if [ -z "$TOKEN" ]; then
  echo "用法：bash install.sh <接口令牌>（在平台 设置 → 密钥 → 接口令牌 里生成）"; exit 1
fi
installed=""
for dir in "$HOME/.claude/skills" "$HOME/.codex/skills"; do
  [ -d "$(dirname "$dir")" ] || continue
  mkdir -p "$dir/leniu-device-pool/scripts"
  curl -fsSL "$RAW/SKILL.md" -o "$dir/leniu-device-pool/SKILL.md"
  curl -fsSL "$RAW/scripts/pool.py" -o "$dir/leniu-device-pool/scripts/pool.py"
  installed="$installed $dir/leniu-device-pool"
done
[ -n "$installed" ] || { echo "没找到 ~/.claude 或 ~/.codex，先装 Claude Code 或 Codex"; exit 1; }
mkdir -p "$HOME/.config/leniu-stf"
umask 077
printf '{"url": "%s", "token": "%s"}\n' "$URL" "$TOKEN" > "$HOME/.config/leniu-stf/config.json"
echo "已安装到：$installed"
python3 "$(echo $installed | awk '{print $1}')/scripts/pool.py" list | head -3
