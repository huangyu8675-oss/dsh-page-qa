#!/usr/bin/env bash
# DSH SameSite cookie 补丁：https 下会话 cookie 由 SameSite=Strict 改为 SameSite=None（保留 Secure），
# 使 chrome-extension:// sidepanel iframe 跨站携带 DSH 会话 cookie；http 保持 Strict 不变。
# 用法：bash scripts/patch-dsh-samesite-none.sh   （生效需重启 dsh web，重启前先征得用户批准）
set -euo pipefail

FILE="${DSH_FILE:-/usr/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-connection/lib/index.js}"
BACKUP_DIR="${DSH_PATCH_BACKUP_DIR:-${HOME}/.dsh/patches}"
TS=$(date +%Y%m%d-%H%M%S)

if [ ! -f "$FILE" ]; then
  echo "错误：找不到 $FILE（DSH 升级/路径变化？）"; exit 1
fi

# 已打过补丁则幂等退出
if grep -q 'SameSite=\${secure ? "None" : "Strict"}' "$FILE"; then
  echo "补丁已存在，无需重复。"; exit 0
fi

mkdir -p "$BACKUP_DIR"
BAK="$BACKUP_DIR/dsh-client-connection-index.js.bak-$TS"
cp -a "$FILE" "$BAK"
echo "已备份 → $BAK"

# 目标片段（index.js:348 附近）：
#   const attributes = `${name}=${value}; Max-Age=...; HttpOnly; SameSite=Strict`;
#   return secure ? `${attributes}; Secure` : attributes;
# 替换为：SameSite 由 secure 决定；https 下 None（配合现有 ; Secure），http 下保持 Strict。
node - "$FILE" <<'NODE'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
if (!/SameSite=Strict/.test(s)) { console.error('错误：未找到 SameSite=Strict 标记，中止。'); process.exit(1); }
if (s.includes('SameSite=${secure ? "None" : "Strict"}')) { console.log('已打过补丁。'); process.exit(0); }
if (!/const attributes = `\$\{name\}=\$\{value\};/.test(s)) { console.error('错误：未匹配到 sessionCookie attributes 行，中止（请人工检查 index.js）。'); process.exit(1); }
// 全局唯一一处 SameSite=Strict（sessionCookie）；https 分支由 return 行追加 "; Secure" 保证 None+Secure
s = s.replace(/(SameSite=)Strict/, '$1${secure ? "None" : "Strict"}');
fs.writeFileSync(p, s);
console.log('已替换 SameSite=Strict → ${secure ? "None" : "Strict"}（https 生效）。');
NODE

node --check "$FILE"
echo "node --check 通过。"
echo
echo "⚠️  补丁已写入，但 dsh web（PID $(pgrep -f 'dsh.*--port 3084' | head -1 || echo 未知)）需重启才生效。"
echo "   重启方式：kill <PID>（systemd 会自动拉起；systemctl restart 在本机不可用）。"
echo "   按约定：重启 dsh web 前必须先征得用户批准。"
echo "   回滚：cp $BAK $FILE && kill <PID>"
