import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FolderOpen,
  Play,
  RefreshCw,
  Terminal,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Cpu,
} from 'lucide-react';

type ExtensionFile = {
  name: string;
  role: string;
  bytes: number;
  lines: number;
  pureAscii: boolean;
  content: string;
};

type AvatarPack = {
  id: string;
  name: string;
  en: string;
  paletteLabel?: string;
  expr?: string;
  tag: string;
};

type ToolbarEffect = {
  id: string;
  name: string;
  cpu: string;
  summary: string;
};

type WorkspaceData = {
  ok: boolean;
  version: string;
  packVersion?: string;
  name: string;
  handoff: string;
  files: ExtensionFile[];
  iconConfig: {
    avatarId: string;
    effectId: string;
  };
  avatars: AvatarPack[];
  effects: ToolbarEffect[];
  macInstallScript: string;
  macRunScript: string;
};

type SectionKey = 'overview' | 'icon-lab' | 'mac-scripts' | 'handoff' | 'mac-guide';
type SimState = 'fixed' | 'translating' | 'failed' | 'off';

const NAV_ITEMS: Array<{ key: SectionKey; label: string }> = [
  { key: 'overview', label: '项目总览' },
  { key: 'icon-lab', label: '图标实验室' },
  { key: 'mac-scripts', label: 'Mac 脚本' },
  { key: 'handoff', label: '接手文档' },
  { key: 'mac-guide', label: 'Mac 指南' },
];

const WINDOWS_TO_MAC_ROWS = [
  {
    topic: '命令行工具',
    windows: 'CMD / PowerShell',
    mac: 'Terminal（终端，默认 zsh）',
    note: '按 Cmd + Space 输入 Terminal 回车即可打开',
  },
  {
    topic: '下载目录路径',
    windows: 'C:\\Users\\用户名\\Downloads',
    mac: '~/Downloads（即 $HOME/Downloads）',
    note: 'Finder 左侧边栏的「下载」就是同一个文件夹',
  },
  {
    topic: 'Python 命令',
    windows: 'python make_assets.py',
    mac: 'python3 make_assets.py',
    note: '新 Mac 无需安装 Python 也能用 1.1 / 1.2 零依赖完成部署',
  },
  {
    topic: '快捷键复制粘贴',
    windows: 'Ctrl + C / Ctrl + V',
    mac: 'Cmd + C / Cmd + V（终端内同样适用）',
    note: '插件页内字幕快捷键 Alt+S 在 Mac 上是 Option+S',
  },
  {
    topic: '加载本地扩展',
    windows: 'chrome://extensions -> 加载已解压的扩展程序',
    mac: 'chrome://extensions -> 开发者模式 -> 加载已解压的扩展程序',
    note: '选中 ~/Downloads/YouTube CC Fixer 95 Extension 即可',
  },
];

type BakedState = 'on' | 'work' | 'off' | 'err';

function computeToolbarPreview(
  effectId: string,
  simState: SimState,
  version: string,
): {
  iconVariant: BakedState;
  tooltip: string;
} {
  let iconVariant: BakedState = 'on';
  let tooltip = `YouTube CC Fixer 95 v${version}`;

  if (simState === 'off') {
    iconVariant = 'off';
    tooltip += ' [已关闭]';
  } else if (simState === 'failed') {
    iconVariant = 'err';
    tooltip += ' [修复失败] Timedtext track timeout';
  } else if (simState === 'translating') {
    iconVariant = 'work';
    tooltip += ' [已修复·翻译中] dQw4w9WgXcQ (18/72)';
  } else {
    iconVariant = 'on';
    tooltip += ' [已修复] dQw4w9WgXcQ (72/72)';
  }
  return { iconVariant, tooltip };
}

function RawIconPreview({
  avatarId,
  effectId,
  state,
  packVersion,
  sizeClass,
  alt,
}: {
  avatarId: string;
  effectId: string;
  state: BakedState;
  packVersion?: string;
  sizeClass: string;
  alt: string;
}) {
  const ver = packVersion || '0';
  const src = `/api/pack/${avatarId}__${effectId}__${state}.png?v=${ver}`;
  return (
    <span className={`relative inline-block shrink-0 ${sizeClass}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        className="w-full h-full block object-contain"
      />
    </span>
  );
}

export default function App() {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SectionKey>('icon-lab');
  const [selectedFile, setSelectedFile] = useState<string>('popup.html');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyOutput, setVerifyOutput] = useState<string>('');
  const [verifyPassed, setVerifyPassed] = useState<boolean | null>(null);

  // Icon & ON/OFF Lab state
  const [draftAvatarId, setDraftAvatarId] = useState<string>('imp_violet_angry');
  const [draftEffectId, setDraftEffectId] = useState<string>('emoji_3d_stone_off');
  const [simState, setSimState] = useState<SimState>('fixed');
  const [pulseFrame, setPulseFrame] = useState<'normal' | 'err'>('normal');
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyNotice, setApplyNotice] = useState<string | null>(null);

  const loadWorkspace = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/workspace');
      const json = (await resp.json()) as WorkspaceData;
      if (!resp.ok || !json.ok) {
        throw new Error('无法读取工作区文件');
      }
      setData(json);
      if (json.iconConfig) {
        setDraftAvatarId(json.iconConfig.avatarId);
        setDraftEffectId(json.iconConfig.effectId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载工作区失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, []);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      setError('剪贴板写入失败，请手动选中文本按 Cmd + C 复制');
    }
  };

  const runSandboxVerify = async () => {
    setVerifyBusy(true);
    try {
      const resp = await fetch('/api/verify', { method: 'POST' });
      const json = (await resp.json()) as { ok: boolean; output: string };
      setVerifyPassed(Boolean(json.ok));
      setVerifyOutput(json.output || (json.ok ? 'All checks passed.' : 'Verification failed.'));
    } catch (err) {
      setVerifyPassed(false);
      setVerifyOutput(err instanceof Error ? err.message : '验证请求失败');
    } finally {
      setVerifyBusy(false);
    }
  };

  const applyIconAndEffect = async () => {
    setApplyBusy(true);
    setApplyNotice(null);
    setError(null);
    try {
      const resp = await fetch('/api/select-icon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarId: draftAvatarId, effectId: draftEffectId }),
      });
      const json = (await resp.json()) as WorkspaceData & { error?: string };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || '切换图标组合失败');
      }
      setData(json);
      setApplyNotice('已写入 icon_config.json，重新烘焙全部 PNG 并刷新 Mac 1.1 部署脚本。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换失败');
    } finally {
      setApplyBusy(false);
    }
  };

  const triggerTriplePulse = () => {
    setSimState('fixed');
    setPulseFrame('err');
    setTimeout(() => setPulseFrame('normal'), 160);
    setTimeout(() => setPulseFrame('err'), 320);
    setTimeout(() => setPulseFrame('normal'), 480);
  };

  const currentFile = data?.files.find((f) => f.name === selectedFile) || data?.files[0] || null;
  const totalBytes = data?.files.reduce((acc, f) => acc + f.bytes, 0) || 0;
  const allAscii = data ? data.files.every((f) => f.pureAscii) : true;

  const activeAvatar =
    data?.avatars.find((a) => a.id === draftAvatarId) || data?.avatars[0] || null;
  const activeEffect =
    data?.effects.find((e) => e.id === draftEffectId) || data?.effects[0] || null;

  const previewSpec = computeToolbarPreview(
    draftEffectId,
    simState,
    data?.version || '6.2',
  );
  const resolvedVariant: BakedState =
    pulseFrame === 'err' ? 'err' : previewSpec.iconVariant;
  const suffixStr = resolvedVariant === 'on' ? '' : `_${resolvedVariant}`;
  const isDirtyChoice =
    Boolean(data?.iconConfig) &&
    (data?.iconConfig.avatarId !== draftAvatarId || data?.iconConfig.effectId !== draftEffectId);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-6">
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('overview');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          YouTube CC Fixer 95
        </a>

        <nav className="flex items-center gap-6 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-blue-700 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={!data}
            onClick={() => data && copyText('header-install', data.macInstallScript)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copiedId === 'header-install' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedId === 'header-install' ? '已复制 1.1 脚本' : '复制 Mac 部署脚本'}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Canvas */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex flex-col lg:flex-row">
        {/* Left Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white p-6 space-y-8">
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-3">工作区状态</p>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">扩展版本</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {data ? `v${data.version}` : '--'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">当前头像</span>
                <span className="font-medium text-slate-900 truncate max-w-[116px]">
                  {data?.avatars.find((a) => a.id === data.iconConfig.avatarId)?.name || '--'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">源码文件</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {data ? `${data.files.length} 个` : '--'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">总代码体积</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {(totalBytes / 1024).toFixed(1)} KB
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">纯 ASCII 规范</span>
                <span className={`font-medium ${allAscii ? 'text-emerald-700' : 'text-red-600'}`}>
                  {allAscii ? '通过 (100%)' : '存在异常'}
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6">
            <p className="text-xs font-semibold text-slate-500 mb-3">扩展核心文件</p>
            <div className="space-y-1">
              {(data?.files || []).map((f) => {
                const isSelected = currentFile?.name === f.name && activeTab === 'overview';
                return (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => {
                      setSelectedFile(f.name);
                      setActiveTab('overview');
                    }}
                    className={`w-full text-left px-3 py-2 rounded-md text-xs font-mono flex items-center justify-between transition-colors ${
                      isSelected
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">{f.name}</span>
                    <span className="text-slate-400 tabular-nums ml-2 shrink-0">{f.lines}L</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 p-6 lg:p-10 space-y-8 min-w-0">
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
              <div className="h-40 w-full bg-slate-200 rounded animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'icon-lab' && data && (
                <div className="space-y-8">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
                    <div className="space-y-2 max-w-2xl">
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span>仿苹果 3D 矢量超采样引擎</span>
                        <span aria-hidden="true">·</span>
                        <span>Chrome 最大 128x128 + Retina 32/48px</span>
                        <span aria-hidden="true">·</span>
                        <span>8 款小恶魔原型</span>
                      </div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">
                        图标与工具栏亮灭实验室
                      </h1>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        以苹果输入法紫色小恶魔为光学原型，采用 3x3 超采样有向距离场（SDF）直出球体高光、尖角、加粗五官与外轮廓线：提供「经典紫魔」与「H95 猩红」两套核心配色 × 4 种表情（怒眉 / 坏笑 / 霓虹电眼 / 墨镜酷魔）共 8 款，默认搭配「开启立体亮色 / 关闭整颗变石雕暗灰（零遮挡）」。
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={applyIconAndEffect}
                        disabled={applyBusy}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {applyBusy
                            ? '正在写入图标包...'
                            : isDirtyChoice
                              ? '应用此组合并更新 1.1 脚本'
                              : '已同步当前组合 (点此重生成)'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {applyNotice && (
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between gap-4 text-xs text-emerald-900">
                      <div className="flex items-center gap-2 font-medium">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>{applyNotice}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText('apply-notice-1-1', data.macInstallScript)}
                        className="px-3 py-1.5 bg-white border border-emerald-300 rounded-md font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                      >
                        {copiedId === 'apply-notice-1-1' ? '已复制 1.1 脚本' : '直接复制 1.1 脚本'}
                      </button>
                    </div>
                  )}

                  {/* Interactive Chrome Toolbar Simulator */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                          Chrome 浏览器工具栏真实效果模拟
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          当前预览：{activeAvatar?.name} ({activeAvatar?.en}) + {activeEffect?.name}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            { key: 'fixed', label: '已开启 · 已修复' },
                            { key: 'translating', label: '翻译中 (18/72)' },
                            { key: 'failed', label: '修复失败' },
                            { key: 'off', label: '已关闭 (熄灭)' },
                          ] as Array<{ key: SimState; label: string }>
                        ).map((st) => (
                          <button
                            key={st.key}
                            type="button"
                            onClick={() => setSimState(st.key)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              simState === st.key
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={triggerTriplePulse}
                          className="px-3 py-1.5 text-xs font-medium rounded-md border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                        >
                          模拟接入闪烁
                        </button>
                      </div>
                    </div>

                    <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                      {/* Simulated 1:1 16px Light & Dark Chrome Bars */}
                      <div className="lg:col-span-6 space-y-4">
                        <div className="text-xs text-slate-500 flex items-center justify-between">
                          <span>Chrome 工具栏 1:1 真实尺寸预览（16 DIP · Retina 加载 32/48px 高清原画）</span>
                          <span className="font-mono">禁用原生文字角标</span>
                        </div>
                        {/* Light Chrome Toolbar */}
                        <div className="border border-slate-200 rounded-lg bg-[#DFE1E5] px-4 py-2 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono truncate">
                            <span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-400" />
                            <span className="truncate bg-white border border-slate-200 rounded-full px-3 py-1 text-slate-700">
                              youtube.com/watch?v=dQw4w9WgXcQ
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div
                              title={previewSpec.tooltip}
                              className="w-7 h-7 rounded-full hover:bg-black/5 flex items-center justify-center cursor-default"
                            >
                              {activeAvatar && (
                                <RawIconPreview
                                  avatarId={activeAvatar.id}
                                  effectId={draftEffectId}
                                  state={resolvedVariant}
                                  packVersion={data.packVersion}
                                  sizeClass="w-4 h-4"
                                  alt={activeAvatar.name}
                                />
                              )}
                            </div>
                            <span className="text-[11px] text-slate-600">浅色栏 16 DIP</span>
                          </div>
                        </div>

                        {/* Dark Chrome Toolbar */}
                        <div className="border border-slate-800 rounded-lg bg-[#202124] px-4 py-2 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono truncate">
                            <span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-600" />
                            <span className="truncate bg-[#292A2D] border border-slate-700 rounded-full px-3 py-1 text-slate-200">
                              youtube.com/watch?v=dQw4w9WgXcQ
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div
                              title={previewSpec.tooltip}
                              className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center cursor-default"
                            >
                              {activeAvatar && (
                                <RawIconPreview
                                  avatarId={activeAvatar.id}
                                  effectId={draftEffectId}
                                  state={resolvedVariant}
                                  packVersion={data.packVersion}
                                  sizeClass="w-4 h-4"
                                  alt={activeAvatar.name}
                                />
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400">深色栏 16 DIP</span>
                          </div>
                        </div>
                      </div>

                      {/* 4-State Chrome 128px Max Blowup & API Output */}
                      <div className="lg:col-span-6 border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">Chrome 最大规格 128x128 四态原画实拍校验</span>
                          <span className="font-mono text-slate-500">128 / 48 / 32 / 16</span>
                        </div>
                        {activeAvatar && (
                          <div className="grid grid-cols-4 gap-2.5 text-center">
                            <div className="bg-white border border-slate-200 rounded p-2 flex flex-col items-center gap-1.5">
                              <RawIconPreview
                                avatarId={activeAvatar.id}
                                effectId={draftEffectId}
                                state="on"
                                packVersion={data.packVersion}
                                sizeClass="w-12 h-12"
                                alt="ON"
                              />
                              <span className="text-[11px] font-mono text-emerald-700 font-semibold">开启/修复</span>
                            </div>
                            <div className="bg-white border border-slate-200 rounded p-2 flex flex-col items-center gap-1.5">
                              <RawIconPreview
                                avatarId={activeAvatar.id}
                                effectId={draftEffectId}
                                state="work"
                                packVersion={data.packVersion}
                                sizeClass="w-12 h-12"
                                alt="WORK"
                              />
                              <span className="text-[11px] font-mono text-amber-700 font-semibold">翻译中</span>
                            </div>
                            <div className="bg-white border border-slate-200 rounded p-2 flex flex-col items-center gap-1.5">
                              <RawIconPreview
                                avatarId={activeAvatar.id}
                                effectId={draftEffectId}
                                state="off"
                                packVersion={data.packVersion}
                                sizeClass="w-12 h-12"
                                alt="OFF"
                              />
                              <span className="text-[11px] font-mono text-slate-500 font-semibold">熄灭</span>
                            </div>
                            <div className="bg-white border border-slate-200 rounded p-2 flex flex-col items-center gap-1.5">
                              <RawIconPreview
                                avatarId={activeAvatar.id}
                                effectId={draftEffectId}
                                state="err"
                                packVersion={data.packVersion}
                                sizeClass="w-12 h-12"
                                alt="ERR"
                              />
                              <span className="text-[11px] font-mono text-red-700 font-semibold">失败</span>
                            </div>
                          </div>
                        )}
                        <div className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200 rounded p-2.5 space-y-1">
                          <div>setIcon: icons/icon&#123;16,32,48,128&#125;{suffixStr}.png</div>
                          <div>setBadgeText: &quot;&quot; (全禁用 Chrome 原生遮脸角标)</div>
                          <div className="truncate">setTitle: {previewSpec.tooltip}</div>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* 8 Apple-style 3D Devil Avatars Grid */}
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <img
                          src="/assets/aistudio/___2026-12-01___8.22.00_fd8ccd13.png"
                          alt="苹果输入法紫色小恶魔参考原图"
                          referrerPolicy="no-referrer"
                          className="h-11 w-auto max-w-[140px] object-contain rounded border border-slate-300 bg-white px-2 py-1 shrink-0"
                        />
                        <div>
                          <h2 className="text-base font-semibold text-slate-900">
                            步骤 1：挑选 3D 小恶魔配色与表情（8 款 · 点击对比）
                          </h2>
                          <p className="text-xs text-slate-500">
                            经典紫魔 &amp; Hysteria 95 猩红 × 怒眉 / 坏笑 / 发光眼 / 墨镜酷魔 · 均生成至 Chrome 最大 128x128px
                          </p>
                        </div>
                      </div>
                      <span className="text-xs text-slate-500 font-mono">3x3 SDF 超采样 → 128 / 48 / 32 / 16</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {data.avatars.map((av) => {
                        const selected = draftAvatarId === av.id;
                        const applied = data.iconConfig.avatarId === av.id;
                        return (
                          <button
                            key={av.id}
                            type="button"
                            onClick={() => setDraftAvatarId(av.id)}
                            className={`text-left p-4 rounded-lg border transition-colors flex flex-col gap-3 ${
                              selected
                                ? 'bg-blue-50/70 border-blue-700'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="w-12 h-12 bg-[#DFE1E5] p-1 rounded border border-slate-300 flex items-center justify-center shrink-0">
                                  <RawIconPreview
                                    avatarId={av.id}
                                    effectId={draftEffectId}
                                    state="on"
                                    packVersion={data.packVersion}
                                    sizeClass="w-10 h-10"
                                    alt={av.name}
                                  />
                                </div>
                                <div className="w-12 h-12 bg-[#202124] p-1 rounded border border-slate-700 flex items-center justify-center shrink-0">
                                  <RawIconPreview
                                    avatarId={av.id}
                                    effectId={draftEffectId}
                                    state="on"
                                    packVersion={data.packVersion}
                                    sizeClass="w-10 h-10"
                                    alt={`${av.name} dark`}
                                  />
                                </div>
                                <div className="w-10 h-10 bg-slate-100 p-1 rounded border border-slate-200 flex items-center justify-center shrink-0">
                                  <RawIconPreview
                                    avatarId={av.id}
                                    effectId={draftEffectId}
                                    state="off"
                                    packVersion={data.packVersion}
                                    sizeClass="w-8 h-8"
                                    alt={`${av.name} off`}
                                  />
                                </div>
                              </div>
                              {applied && (
                                <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                                  当前应用
                                </span>
                              )}
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-slate-900 truncate">{av.name}</span>
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5">
                                <span>{av.paletteLabel || av.en}</span>
                                {av.expr && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{av.expr}</span>
                                  </>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 leading-snug">{av.tag}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* 4 ON/OFF Effects */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                      <h2 className="text-sm font-semibold text-slate-900">
                        步骤 2：挑选亮灭模式（石雕暗灰关闭 · 半透灰化 · 实验性 ON/OFF）
                      </h2>
                      <span className="text-xs text-slate-500">点击任意一行，上方模拟器与 8 张小恶魔卡片立即联动展示效果</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-5 w-12">选择</th>
                            <th className="py-2.5 px-5">亮灭方案名称</th>
                            <th className="py-2.5 px-5">空闲 CPU</th>
                            <th className="py-2.5 px-5">触发与显示机制</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {data.effects.map((eff) => {
                            const selected = draftEffectId === eff.id;
                            const applied = data.iconConfig.effectId === eff.id;
                            return (
                              <tr
                                key={eff.id}
                                onClick={() => setDraftEffectId(eff.id)}
                                className={`cursor-pointer transition-colors ${
                                  selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="py-3 px-5">
                                  <span
                                    className={`inline-block w-3.5 h-3.5 rounded-full border ${
                                      selected
                                        ? 'border-blue-700 bg-blue-700'
                                        : 'border-slate-300 bg-white'
                                    }`}
                                  />
                                </td>
                                <td className="py-3 px-5 font-semibold text-slate-900 whitespace-nowrap">
                                  <span>{eff.name}</span>
                                  {applied && (
                                    <span className="ml-2 text-[10px] font-semibold text-emerald-700">
                                      [当前已应用]
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-5 font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                                  {eff.cpu}
                                </td>
                                <td className="py-3 px-5 text-slate-600">{eff.summary}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Architecture & Optical Clarity Principle */}
                  <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-blue-700" />
                      <h2 className="text-sm font-semibold text-slate-900">
                        光学原理揭秘：为什么苹果小恶魔在极小尺寸下依然无比清晰？
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-700 leading-relaxed">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-slate-900">1. 高对比 3D 实心球体 + 粗五官</div>
                        <p>
                          手绘细线条缩到 16 DIP 会断裂发虚，而苹果小恶魔用高饱和紫红立体渐变圆球填满近 90% 槽位，并用极粗的怒眉、高光眼白与深色外轮廓线锁定识别度，在浅/深色栏都能一眼跳出来。
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-slate-900">2. Mac Retina 多阶平滑抗锯齿</div>
                        <p>
                          Mac 工具栏在 Retina 屏上实际渲染的是{' '}
                          <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">32x32 / 48x48px</code>
                          （而非锯齿 16px）。我们以 128px 3x3 超采样 SDF 母版平滑下采样到四挡 Chrome 最大规格（128/48/32/16）。
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-slate-900">3. 石雕暗灰关闭 · 0% 空闲 CPU</div>
                        <p>
                          开启时保留全饱和立体光泽；关闭时整颗变为冷调石雕暗灰（零文字角标遮脸）。全部{' '}
                          <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">ON / WORK / OFF / ERR</code>{' '}
                          16 张 PNG 预先烘焙，纯事件切换，后台 0% 功耗。
                        </p>
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'overview' && data && (
                <div className="space-y-8">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
                    <div className="space-y-2 max-w-2xl">
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span>Chrome MV3 扩展 v{data.version}</span>
                        <span aria-hidden="true">·</span>
                        <span>Hysteria95 Win95 界面重构</span>
                        <span aria-hidden="true">·</span>
                        <span>翻译核心严格冻结</span>
                      </div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">
                        01. 插件代码体检与沙盒校验台
                      </h1>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        v6.2 已按您的 Hysteria95 截图重绘 Win95 主弹窗，并强化虚拟机预检：除了 100% 纯 ASCII 与字幕解析单测外，还会模拟 Mac zsh 无分词规范、干跑 1.1 安装脚本并逐一核查 Chrome 清单与 16 张四态 PNG 图标的魔数头及像素尺寸（16/32/48/128）。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={runSandboxVerify}
                      disabled={verifyBusy}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifyBusy ? 'animate-spin' : ''}`} />
                      <span>{verifyBusy ? '正在沙盒测试...' : '运行沙盒校验'}</span>
                    </button>
                  </div>

                  {verifyOutput && (
                    <div
                      className={`p-4 rounded-lg border text-xs font-mono whitespace-pre-wrap ${
                        verifyPassed
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-red-50 border-red-200 text-red-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-semibold mb-2">
                        {verifyPassed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-red-700" />
                        )}
                        <span>{verifyPassed ? '沙盒自动化校验全部通过' : '沙盒校验发现异常'}</span>
                      </div>
                      {verifyOutput}
                    </div>
                  )}

                  {/* Extension Audit Table */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">扩展文件清单与体检结果</h2>
                      <span className="text-xs text-slate-500">点击任意行可在下方查看完整源码</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-5">文件名</th>
                            <th className="py-2.5 px-5">核心职责</th>
                            <th className="py-2.5 px-5 text-right">行数</th>
                            <th className="py-2.5 px-5 text-right">大小</th>
                            <th className="py-2.5 px-5">编码检查</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {data.files.map((f) => (
                            <tr
                              key={f.name}
                              onClick={() => setSelectedFile(f.name)}
                              className={`cursor-pointer transition-colors ${
                                currentFile?.name === f.name ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 px-5 font-mono text-xs font-medium text-slate-900">{f.name}</td>
                              <td className="py-2.5 px-5 text-xs text-slate-600">{f.role}</td>
                              <td className="py-2.5 px-5 font-mono text-xs tabular-nums text-right text-slate-700">
                                {f.lines}
                              </td>
                              <td className="py-2.5 px-5 font-mono text-xs tabular-nums text-right text-slate-700">
                                {f.bytes} B
                              </td>
                              <td className="py-2.5 px-5 text-xs">
                                <span className={f.pureAscii ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                                  {f.pureAscii ? '纯 ASCII 合规' : '非 ASCII'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Selected Source Viewer */}
                  {currentFile && (
                    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                      <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" />
                          <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                            extension/{currentFile.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(`file-${currentFile.name}`, currentFile.content)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
                        >
                          {copiedId === `file-${currentFile.name}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === `file-${currentFile.name}` ? '已复制' : '复制源码'}</span>
                        </button>
                      </div>
                      <pre className="p-5 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 overflow-x-auto max-h-[420px]">
                        {currentFile.content}
                      </pre>
                    </section>
                  )}
                </div>
              )}

              {activeTab === 'mac-scripts' && data && (
                <div className="space-y-8">
                  <div className="space-y-2 border-b border-slate-200 pb-6">
                    <div className="text-xs text-slate-500">
                      目标路径：~/Downloads/YouTube CC Fixer 95 Extension · Shell：Mac zsh
                    </div>
                    <h1 className="font-display text-2xl font-bold text-slate-900">
                      02. Mac 终端一键写入与运行脚本
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      在「图标实验室」选好头像和亮灭效果并应用后，直接复制下方 1.1 脚本粘贴到 Mac Terminal 回车，即可将新版插件与 16 张四态 PNG 图标覆盖写入下载目录；再去 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">chrome://extensions</code> 点一下刷新图标即可生效。
                    </p>
                  </div>

                  {/* Step 1.1 */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                          <Terminal className="w-4 h-4 text-blue-700" />
                          <span>步骤 1.1：一键写入下载目录（含 16 张四态 PNG 图标，*.sh）</span>
                        </h2>
                        <p className="text-xs text-slate-500">
                          采用 zsh 安全的函数式多工具解码（base64 -D / -d / openssl）+ 76 列标准 Base64 与逐张 PNG 头文件自检，正常仅输出一行汇总，出错立即中断提示
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText('script-1-1', data.macInstallScript)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
                      >
                        {copiedId === 'script-1-1' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'script-1-1' ? '已复制 1.1 脚本' : '复制 1.1 脚本'}</span>
                      </button>
                    </div>
                    <pre className="p-5 text-xs font-mono leading-relaxed text-slate-100 bg-slate-900 overflow-x-auto max-h-96">
                      {data.macInstallScript}
                    </pre>
                  </section>

                  {/* Step 1.2 */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                          <Play className="w-4 h-4 text-emerald-700" />
                          <span>步骤 1.2：零依赖校验、打包 ZIP 并打开文件夹（*.sh）</span>
                        </h2>
                        <p className="text-xs text-slate-500">
                          先安全检测本地是否有真实 Python；新 Mac 没装 Xcode 工具时绝不触发弹窗，直接用 macOS 原生 /usr/bin/zip 打包并弹出 Finder 窗口
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText('script-1-2', data.macRunScript)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
                      >
                        {copiedId === 'script-1-2' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'script-1-2' ? '已复制 1.2 脚本' : '复制 1.2 脚本'}</span>
                      </button>
                    </div>
                    <pre className="p-5 text-xs font-mono leading-relaxed text-slate-100 bg-slate-900 overflow-x-auto">
                      {data.macRunScript}
                    </pre>
                  </section>
                </div>
              )}

              {activeTab === 'handoff' && data && (
                <div className="space-y-6">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
                    <div className="space-y-2 max-w-2xl">
                      <div className="text-xs text-slate-500">
                        工作区根目录：HANDOFF.md · 每次修改功能均累计追加记录
                      </div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">
                        03. AI 累计接手文档（HANDOFF.md）
                      </h1>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        任何接手本项目的 AI 在修改代码前都会先读取此文档，确保严格遵守您的纯 ASCII 规范、Mac zsh 交付规范以及插件既有架构契约。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('handoff-md', data.handoff)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {copiedId === 'handoff-md' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'handoff-md' ? '已复制文档' : '复制 HANDOFF.md'}</span>
                    </button>
                  </div>

                  <section className="bg-white border border-slate-200 rounded-lg p-6">
                    <pre className="text-xs font-mono leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {data.handoff}
                    </pre>
                  </section>
                </div>
              )}

              {activeTab === 'mac-guide' && (
                <div className="space-y-8">
                  <div className="space-y-2 border-b border-slate-200 pb-6">
                    <div className="text-xs text-slate-500">
                      Windows 迁移到 macOS + Google AI Studio 操作指南
                    </div>
                    <h1 className="font-display text-2xl font-bold text-slate-900">
                      04. Mac 与 Google AI Studio 新手快速上手
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      如果您以前一直用 Windows，第一次在 Mac 上配合 Google AI Studio 开发 Chrome 插件，记住下面几个核心差异即可顺畅上手。
                    </p>
                  </div>

                  {/* Windows vs Mac Table */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-blue-700" />
                      <h2 className="text-sm font-semibold text-slate-900">Windows 与 Mac 操作对照表</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 px-5">使用场景</th>
                            <th className="py-2.5 px-5">Windows 习惯</th>
                            <th className="py-2.5 px-5">Mac 对应操作</th>
                            <th className="py-2.5 px-5">新手提示</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {WINDOWS_TO_MAC_ROWS.map((row) => (
                            <tr key={row.topic}>
                              <td className="py-3 px-5 font-semibold text-slate-900 whitespace-nowrap">{row.topic}</td>
                              <td className="py-3 px-5 font-mono text-slate-500">{row.windows}</td>
                              <td className="py-3 px-5 font-mono text-blue-800 font-medium">{row.mac}</td>
                              <td className="py-3 px-5 text-slate-600">{row.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Step-by-step workflow */}
                  <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                    <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-blue-700" />
                      <span>日常开发与今天立刻试用（4 步指南）</span>
                    </h2>
                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-md text-xs text-blue-950 leading-relaxed space-y-1.5">
                      <p className="font-semibold">关于新 Mac「需要安装命令行开发者工具」提示框：</p>
                      <p>
                        新 Mac 默认的 <code className="bg-white px-1 py-0.5 rounded border border-blue-200">/usr/bin/python3</code> 只是弹窗占位符。现在的 1.1 / 1.2 脚本已经做到全零依赖：直接跑完 1.1 就能去 Chrome 加载或点刷新生效。
                      </p>
                    </div>
                    <ol className="space-y-4 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
                      <li>
                        <span className="font-semibold text-slate-900">粘贴 1.1 脚本覆盖写入：</span>
                        在「图标实验室」选好喜欢的头像和亮灭效果，切到「Mac 脚本」复制 1.1 脚本，打开 Terminal 粘贴回车，新版代码和 16 张四态 PNG 图标会立即写入 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">~/Downloads/YouTube CC Fixer 95 Extension</code>。
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">粘贴 1.2 脚本校验与打包：</span>
                        复制 1.2 脚本回车，会自动跳过系统 Python 占位符，生成 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">YouTube-CC-Fixer-95-v{data?.version || '6.2'}.zip</code> 并弹出 Finder 目录。
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">在 Mac Chrome 一键刷新体验：</span>
                        打开 Chrome 的 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">chrome://extensions/</code>，如果您之前加载过本插件，只需点插件卡片右下角的「刷新」小圆箭头；首次加载则点「加载已解压的扩展程序」选中下载目录中的 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">YouTube CC Fixer 95 Extension</code>。
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">Mac 老鸟常用小技巧：</span>
                        终端里按 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">Cmd + K</code> 一键清屏；在任意命令后面加 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">| pbcopy</code> 可以把命令输出直接拷进系统剪贴板；按 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">上方向键</code> 可快速翻出上一条跑过的脚本。
                      </li>
                    </ol>
                  </section>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
