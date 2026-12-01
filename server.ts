import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const app = express();
const PORT = 3000;

const EXTENSION_FILES = [
  { name: 'manifest.json', role: 'MV3 扩展配置与权限声明' },
  { name: 'subtitle_core.js', role: 'JSON3 / XML / VTT 解析、智能断句与 SRT 导出核心' },
  { name: 'hook.js', role: 'MAIN 世界 fetch / XHR 与播放器轨道拦截' },
  { name: 'background.js', role: 'Service Worker 并发翻译、长连接保活与 LRU 缓存' },
  { name: 'content.js', role: 'ISOLATED 世界双语浮层、8 套字幕预设与快捷键' },
  { name: 'popup.html', role: 'Win95 控制面板页面（已修正 HTML 实体编码）' },
  { name: 'popup.js', role: '控制面板状态同步、SRT 导出与日志流' },
  { name: 'make_assets.py', role: '零依赖生成 Win95 像素图标并打包商店 ZIP' },
  { name: 'verify_all.py', role: '纯 ASCII 扫描、JS 语法检查、核心单测与 ZIP 校验' },
] as const;

const ICON_SIZES = [16, 32, 48, 128] as const;

function buildMacInstallScript(
  files: Array<{ name: string; content: string }>,
  icons: Array<{ size: number; b64: string }>,
  handoff: string,
): string {
  const lines: string[] = [
    'EXT="$HOME/Downloads/YouTube CC Fixer 95 Extension"',
    'mkdir -p "$EXT/icons"',
    'if base64 -D </dev/null >/dev/null 2>&1; then B64_DEC="base64 -D"; else B64_DEC="base64 -d"; fi',
    '',
  ];

  for (const f of files) {
    lines.push(`cat <<'__YTCC_EOF__' > "$EXT/${f.name}"`);
    lines.push(f.content.replace(/\n$/, ''));
    lines.push('__YTCC_EOF__');
    lines.push('');
  }

  for (const ic of icons) {
    lines.push(`$B64_DEC <<'__YTCC_ICON_EOF__' > "$EXT/icons/icon${ic.size}.png"`);
    lines.push(ic.b64);
    lines.push('__YTCC_ICON_EOF__');
    lines.push('');
  }

  lines.push('cat <<\'__YTCC_EOF__\' > "$EXT/HANDOFF.md"');
  lines.push(handoff.replace(/\n$/, ''));
  lines.push('__YTCC_EOF__');
  lines.push('');
  lines.push('echo "Installed to: $EXT"');
  lines.push('ls -lh "$EXT" "$EXT/icons"');
  return lines.join('\n');
}

function buildMacRunScript(version: string): string {
  return [
    'EXT="$HOME/Downloads/YouTube CC Fixer 95 Extension"',
    'cd "$EXT" || exit 1',
    'REAL_PY=""',
    'for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/Current/bin/python3; do',
    '  [ -x "$p" ] && REAL_PY="$p" && break',
    'done',
    'if [ -z "$REAL_PY" ] && xcode-select -p >/dev/null 2>&1 && [ -x /usr/bin/python3 ]; then',
    '  REAL_PY="/usr/bin/python3"',
    'fi',
    'if [ -n "$REAL_PY" ]; then',
    '  echo "[Mac] Found Python: $REAL_PY"',
    '  "$REAL_PY" make_assets.py && "$REAL_PY" verify_all.py',
    'else',
    '  echo "[Mac] Fresh macOS detected (no Xcode CLT yet) -> running zero-dependency mode (no popup)."',
    '  for f in manifest.json subtitle_core.js hook.js background.js content.js popup.html popup.js icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png; do',
    '    [ -s "$f" ] || { echo "[ERR] Missing file: $f"; exit 1; }',
    '  done',
    `  ZIP_OUT="$HOME/Downloads/YouTube-CC-Fixer-95-v${version}.zip"`,
    '  rm -f "$ZIP_OUT"',
    '  /usr/bin/zip -rq "$ZIP_OUT" manifest.json subtitle_core.js hook.js background.js content.js popup.html popup.js icons/',
    '  echo "[PASS] Extension ready & ZIP built cleanly: $ZIP_OUT"',
    'fi',
    'open "$EXT"',
  ].join('\n');
}

function isPureAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) >= 128) return false;
  }
  return true;
}

async function startServer() {
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/workspace', (_req, res) => {
    try {
      const root = process.cwd();
      const extDir = path.join(root, 'extension');
      const handoffPath = path.join(root, 'HANDOFF.md');
      const handoff = fs.existsSync(handoffPath) ? fs.readFileSync(handoffPath, 'utf-8') : '';

      const files = EXTENSION_FILES.map((meta) => {
        const filePath = path.join(extDir, meta.name);
        const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
        const isCode = meta.name.endsWith('.js') || meta.name.endsWith('.py');
        return {
          name: meta.name,
          role: meta.role,
          bytes: Buffer.byteLength(content, 'utf-8'),
          lines: content ? content.split('\n').length : 0,
          pureAscii: isCode ? isPureAscii(content) : true,
          content,
        };
      });

      const icons = ICON_SIZES.map((size) => {
        const iconPath = path.join(extDir, 'icons', `icon${size}.png`);
        const buf = fs.existsSync(iconPath) ? fs.readFileSync(iconPath) : Buffer.alloc(0);
        return {
          size,
          b64: buf.toString('base64'),
        };
      }).filter((ic) => ic.b64.length > 0);

      const manifestObj = JSON.parse(files.find((f) => f.name === 'manifest.json')?.content || '{}');
      const version = manifestObj.version || '6.1';

      res.json({
        ok: true,
        version,
        name: manifestObj.name || 'YouTube CC Fixer 95',
        handoff,
        files,
        macInstallScript: buildMacInstallScript(files, icons, handoff),
        macRunScript: buildMacRunScript(version),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/verify', async (_req, res) => {
    try {
      const scriptPath = path.join(process.cwd(), 'extension', 'verify_all.py');
      const { stdout, stderr } = await execFileAsync('python3', [scriptPath, '--strict'], {
        cwd: process.cwd(),
        timeout: 15000,
      });
      res.json({
        ok: true,
        output: [stdout, stderr].filter(Boolean).join('\n').trim(),
      });
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      res.status(500).json({
        ok: false,
        output: [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').trim(),
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
