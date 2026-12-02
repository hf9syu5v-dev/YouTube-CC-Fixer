import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const app = express();
app.use(express.json());
const PORT = 3000;

const EXTENSION_FILES = [
  { name: 'manifest.json', role: 'MV3 扩展配置与权限声明 (v6.2)' },
  { name: 'icon_config.json', role: '当前选中的像素头像与工具栏亮灭模式配置' },
  { name: 'subtitle_core.js', role: 'JSON3 / XML / VTT 解析、智能断句与 SRT 导出核心' },
  { name: 'hook.js', role: 'MAIN 世界 fetch / XHR 与播放器轨道拦截' },
  { name: 'background.js', role: '并发翻译、失败10行日志静默留存与零开销图标切换' },
  { name: 'content.js', role: 'ISOLATED 世界双语浮层、8 套预设、失败上报与弹窗同步' },
  { name: 'popup.html', role: 'Hysteria95 极简 Win95 控制面板与高级抽屉布局' },
  { name: 'popup.js', role: '开启/高级交互、已修复/失败状态展示与错误日志下载' },
  { name: 'make_assets.py', role: '8 款苹果风 3D 紫魔/猩红小恶魔超采样渲染与 128px 生成器' },
  { name: 'verify_all.py', role: '纯 ASCII 扫描、JS 语法检查、核心单测与 8 头像/16 PNG 校验' },
] as const;

const ICON_SIZES = [16, 32, 48, 128] as const;
const ICON_VARIANTS = ['', '_work', '_off', '_err'] as const;

function wrapBase64(b64: string, width = 76): string {
  const clean = b64.replace(/\s+/g, '');
  const parts: string[] = [];
  for (let i = 0; i < clean.length; i += width) {
    parts.push(clean.slice(i, i + width));
  }
  return parts.join('\n');
}

function buildMacInstallScript(
  files: Array<{ name: string; content: string }>,
  icons: Array<{ filename: string; b64: string }>,
  handoff: string,
  version: string,
): string {
  const lines: string[] = [
    '(',
    '  set -e',
    '  EXT="$HOME/Downloads/YouTube CC Fixer 95 Extension"',
    '  mkdir -p "$EXT/icons"',
    '  ytcc_b64d() {',
    '    if [ "$(printf \'QQ==\' | base64 -D 2>/dev/null)" = "A" ]; then',
    '      base64 -D',
    '    elif [ "$(printf \'QQ==\' | base64 -d 2>/dev/null)" = "A" ]; then',
    '      base64 -d',
    '    elif [ "$(printf \'QQ==\\n\' | openssl base64 -d 2>/dev/null)" = "A" ]; then',
    '      openssl base64 -d',
    '    else',
    '      echo "[ERR] No working base64 decoder found (base64/openssl)." >&2',
    '      return 1',
    '    fi',
    '  }',
    '  ytcc_chk_png() {',
    '    [ -s "$1" ] || { echo "[ERR] Empty icon file: $1" >&2; return 1; }',
    '    [ "$(dd if="$1" bs=1 skip=1 count=3 2>/dev/null)" = "PNG" ] || { echo "[ERR] Invalid PNG header: $1" >&2; return 1; }',
    '  }',
    '',
  ];

  for (const f of files) {
    lines.push(`  cat <<'__YTCC_EOF__' > "$EXT/${f.name}"`);
    lines.push(f.content.replace(/\n$/, ''));
    lines.push('__YTCC_EOF__');
  }

  lines.push('');
  for (const ic of icons) {
    lines.push(`  ytcc_b64d <<'__YTCC_ICON_EOF__' > "$EXT/icons/${ic.filename}"`);
    lines.push(wrapBase64(ic.b64));
    lines.push('__YTCC_ICON_EOF__');
    lines.push(`  ytcc_chk_png "$EXT/icons/${ic.filename}"`);
  }

  lines.push('');
  lines.push('  cat <<\'__YTCC_EOF__\' > "$EXT/HANDOFF.md"');
  lines.push(handoff.replace(/\n$/, ''));
  lines.push('__YTCC_EOF__');
  lines.push('');
  lines.push(`  echo "[PASS] YouTube CC Fixer 95 v${version} ready at: $EXT (${files.length + 1} files + ${icons.length} PNGs verified)"`);
  lines.push(')');
  return lines.join('\n');
}

function buildMacRunScript(version: string): string {
  return [
    '(',
    '  set -e',
    '  EXT="$HOME/Downloads/YouTube CC Fixer 95 Extension"',
    '  cd "$EXT"',
    '  REAL_PY=""',
    '  for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/Current/bin/python3; do',
    '    [ -x "$p" ] && REAL_PY="$p" && break',
    '  done',
    '  if [ -z "$REAL_PY" ] && xcode-select -p >/dev/null 2>&1 && [ -x /usr/bin/python3 ]; then',
    '    REAL_PY="/usr/bin/python3"',
    '  fi',
    '  if [ -n "$REAL_PY" ]; then',
    '    "$REAL_PY" make_assets.py && "$REAL_PY" verify_all.py',
    '  else',
    '    for f in manifest.json icon_config.json subtitle_core.js hook.js background.js content.js popup.html popup.js; do',
    '      [ -s "$f" ] || { echo "[ERR] Missing file: $f" >&2; exit 1; }',
    '    done',
    '    for sz in 16 32 48 128; do',
    '      for var in "" "_work" "_off" "_err"; do',
    '        ic="icons/icon${sz}${var}.png"',
    '        [ -s "$ic" ] || { echo "[ERR] Empty icon: $ic" >&2; exit 1; }',
    '        [ "$(dd if="$ic" bs=1 skip=1 count=3 2>/dev/null)" = "PNG" ] || { echo "[ERR] Invalid PNG: $ic" >&2; exit 1; }',
    '      done',
    '    done',
    `    ZIP_OUT="$HOME/Downloads/YouTube-CC-Fixer-95-v${version}.zip"`,
    '    rm -f "$ZIP_OUT"',
    '    /usr/bin/zip -rq "$ZIP_OUT" manifest.json icon_config.json subtitle_core.js hook.js background.js content.js popup.html popup.js icons/',
    '    echo "[PASS] Zero-dep verified (16 PNGs + manifest) & ZIP built: $ZIP_OUT"',
    '  fi',
    '  open "$EXT"',
    ')',
  ].join('\n');
}

function isPureAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) >= 128) return false;
  }
  return true;
}

function readWorkspacePayload() {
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

  const icons: Array<{ filename: string; b64: string }> = [];
  for (const size of ICON_SIZES) {
    for (const variant of ICON_VARIANTS) {
      const filename = `icon${size}${variant}.png`;
      const iconPath = path.join(extDir, 'icons', filename);
      if (fs.existsSync(iconPath)) {
        icons.push({ filename, b64: fs.readFileSync(iconPath).toString('base64') });
      }
    }
  }

  const packsDir = path.join(extDir, 'icons', 'packs');
  const catalogPath = path.join(packsDir, 'catalog.json');
  let avatars: Array<{ id: string; name: string; en: string; paletteLabel: string; expr: string; tag: string }> = [];
  let effects: Array<{ id: string; name: string; cpu: string; summary: string }> = [];
  let packVersion = '0';
  if (fs.existsSync(catalogPath)) {
    packVersion = String(Math.floor(fs.statSync(catalogPath).mtimeMs));
    const cat = JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as {
      avatars: Array<{ id: string; name: string; en: string; paletteLabel?: string; expr?: string; tag: string }>;
      effects: Array<{ id: string; name: string; cpu: string; summary: string }>;
    };
    avatars = (cat.avatars || []).map((av) => ({
      id: av.id,
      name: av.name,
      en: av.en,
      paletteLabel: av.paletteLabel || '',
      expr: av.expr || '',
      tag: av.tag,
    }));
    effects = cat.effects || [];
  }

  const iconConfigContent = files.find((f) => f.name === 'icon_config.json')?.content || '{}';
  const iconConfig = JSON.parse(iconConfigContent) as { avatarId?: string; effectId?: string };
  const manifestObj = JSON.parse(files.find((f) => f.name === 'manifest.json')?.content || '{}');
  const version = manifestObj.version || '6.2';

  return {
    ok: true,
    version,
    packVersion,
    name: manifestObj.name || 'YouTube CC Fixer 95',
    handoff,
    files,
    iconConfig: {
      avatarId: iconConfig.avatarId || 'imp_violet_angry',
      effectId: iconConfig.effectId || 'emoji_3d_stone_off',
    },
    avatars,
    effects,
    macInstallScript: buildMacInstallScript(files, icons, handoff, version),
    macRunScript: buildMacRunScript(version),
  };
}

async function startServer() {
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/pack/:filename', (req, res) => {
    const fname = String(req.params.filename || '');
    if (!/^[a-z0-9_]+\.png$/.test(fname)) {
      res.status(400).send('Invalid filename');
      return;
    }
    const target = path.join(process.cwd(), 'extension', 'icons', 'packs', fname);
    if (!fs.existsSync(target)) {
      res.status(404).send('Not found');
      return;
    }
    res.type('image/png').sendFile(target);
  });

  app.get('/api/workspace', (_req, res) => {
    try {
      res.json(readWorkspacePayload());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/select-icon', async (req, res) => {
    try {
      const root = process.cwd();
      const extDir = path.join(root, 'extension');
      const catalogPath = path.join(extDir, 'icons', 'packs', 'catalog.json');
      const cat = JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as {
        avatars: Array<{ id: string }>;
        effects: Array<{ id: string }>;
      };
      const validAvatars = new Set(cat.avatars.map((a) => a.id));
      const validEffects = new Set(cat.effects.map((e) => e.id));

      const avatarId = String(req.body?.avatarId || '');
      const effectId = String(req.body?.effectId || '');
      if (!validAvatars.has(avatarId) || !validEffects.has(effectId)) {
        res.status(400).json({ ok: false, error: 'Invalid avatarId or effectId' });
        return;
      }

      const cfgPath = path.join(extDir, 'icon_config.json');
      fs.writeFileSync(cfgPath, JSON.stringify({ avatarId, effectId }, null, 2) + '\n', 'utf-8');
      await execFileAsync('python3', [path.join(extDir, 'make_assets.py')], { cwd: root, timeout: 15000 });

      res.json(readWorkspacePayload());
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/verify', async (_req, res) => {
    const tmpBase = `/tmp/ytcc_sim_${process.pid}_${Date.now()}`;
    try {
      const root = process.cwd();
      const scriptPath = path.join(root, 'extension', 'verify_all.py');
      const ws = readWorkspacePayload();

      fs.mkdirSync(path.join(tmpBase, 'home', 'Downloads'), { recursive: true });
      const sh1Path = path.join(tmpBase, 'install_1_1.sh');
      const sh2Path = path.join(tmpBase, 'run_1_2.sh');
      fs.writeFileSync(sh1Path, ws.macInstallScript, 'utf-8');
      fs.writeFileSync(sh2Path, ws.macRunScript, 'utf-8');

      // 1. Strict source + manifest + PNG + zsh no-word-split lint on generated scripts
      const r1 = await execFileAsync(
        'python3',
        [scriptPath, '--strict', '--verify-sh', sh1Path, '--verify-sh', sh2Path],
        { cwd: root, timeout: 15000 },
      );

      // 2. Dry-run Mac 1.1 script in isolated HOME
      const dryEnv = { ...process.env, HOME: path.join(tmpBase, 'home') };
      const r2 = await execFileAsync('bash', [sh1Path], {
        cwd: root,
        env: dryEnv,
        timeout: 15000,
      });

      // 3. Re-verify extracted extension directory as Chrome would load it
      const extractedExt = path.join(tmpBase, 'home', 'Downloads', 'YouTube CC Fixer 95 Extension');
      const r3 = await execFileAsync(
        'python3',
        [path.join(extractedExt, 'verify_all.py'), '--strict', '--extracted-only'],
        { cwd: extractedExt, timeout: 15000 },
      );

      const output = [
        '=== [1/3] Source & zsh Script Simulation ===',
        r1.stdout.trim(),
        '=== [2/3] Mac 1.1 Dry-Run Installer Output ===',
        r2.stdout.trim(),
        '=== [3/3] Extracted Chrome Folder & 16-PNG Header/Dimension Re-Check ===',
        r3.stdout.trim(),
      ]
        .filter(Boolean)
        .join('\n');

      res.json({ ok: true, output });
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      res.status(500).json({
        ok: false,
        output: [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').trim(),
      });
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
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
