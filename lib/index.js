// dsh-page-qa host 侧入口：dsh web 每次启动时幂等拉起桥与（可选）pageqa-server。
// 桥进程独立于 dsh web 生命周期，崩溃不拖垮 dsh；由 bridge-server.cjs / pageqa-server.cjs 自持。
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = path.resolve(__dirname, "..");

// 部署模式：auto（插件自带 TLS 反代+桥，接管 3083）/ nginx（沿用既有反向代理，不拉起 pageqa）。
// 默认 auto；若 3083 已被占用（如 nginx 仍在工作），pageqa-server 会幂等退出，不冲突、不破坏环境。
const MODE_FILE = path.join(PLUGIN_DIR, "server-mode.json");
function getMode() {
  try {
    const j = JSON.parse(fs.readFileSync(MODE_FILE, "utf8"));
    if (j && (j.mode === "nginx" || j.mode === "auto")) return j.mode;
  } catch {}
  return "auto";
}

// nginx 统一入口拓扑下，pageqa-server 退居内部口（保持桥挂载与 /pageqa 设置页可用）：
// server-mode.json 可带 {"mode":"auto","port":13083,"bind":"127.0.0.1"}，
// 端口/绑定经环境变量传给 pageqa-server.cjs（spawn 继承本进程 env）。
function getServerConf() {
  try {
    const j = JSON.parse(fs.readFileSync(MODE_FILE, "utf8"));
    if (j && typeof j === "object") return j;
  } catch {}
  return {};
}

function launch(script, label) {
  try {
    const child = spawn("node", [path.join(__dirname, script)], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  } catch (err) {
    console.error(`[dsh-page-qa] ${label} 拉起失败:`, err?.message || err);
  }
}

function apply() {
  // 1) 桥：始终拉起（pageqa 与 nginx 模式都依赖它）。
  launch("bridge-server.cjs", "PageBridge");
  // 2) pageqa-server：仅 auto 模式拉起；占用 3083 时自退，安全。
  if (getMode() === "auto") {
    const conf = getServerConf();
    if (Number.isInteger(conf.port)) process.env.PAGEQA_PORT = String(conf.port);
    if (typeof conf.bind === "string" && conf.bind.trim()) process.env.PAGEQA_BIND = conf.bind.trim();
    launch("pageqa-server.cjs", "pageqa-server");
  }
}

export { apply };
