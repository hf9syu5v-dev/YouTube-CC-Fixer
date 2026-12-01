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
} from 'lucide-react';

type ExtensionFile = {
  name: string;
  role: string;
  bytes: number;
  lines: number;
  pureAscii: boolean;
  content: string;
};

type WorkspaceData = {
  ok: boolean;
  version: string;
  name: string;
  handoff: string;
  files: ExtensionFile[];
  macInstallScript: string;
  macRunScript: string;
};

type SectionKey = 'overview' | 'mac-scripts' | 'handoff' | 'mac-guide';

const NAV_ITEMS: Array<{ key: SectionKey; label: string }> = [
  { key: 'overview', label: '项目总览' },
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
    note: 'macOS 系统自带或 Xcode CLT 均使用 python3',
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

export default function App() {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SectionKey>('overview');
  const [selectedFile, setSelectedFile] = useState<string>('subtitle_core.js');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyOutput, setVerifyOutput] = useState<string>('');
  const [verifyPassed, setVerifyPassed] = useState<boolean | null>(null);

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

  const currentFile = data?.files.find((f) => f.name === selectedFile) || data?.files[0] || null;
  const totalBytes = data?.files.reduce((acc, f) => acc + f.bytes, 0) || 0;
  const allAscii = data ? data.files.every((f) => f.pureAscii) : true;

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
              {activeTab === 'overview' && data && (
                <div className="space-y-8">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
                    <div className="space-y-2 max-w-2xl">
                      <div className="text-xs text-slate-500 flex items-center gap-2">
                        <span>Chrome MV3 扩展基线</span>
                        <span aria-hidden="true">·</span>
                        <span>旧项目文件已彻底清空</span>
                        <span aria-hidden="true">·</span>
                        <span>HANDOFF.md 已建立</span>
                      </div>
                      <h1 className="font-display text-2xl font-bold text-slate-900">
                        01. 插件代码体检与沙盒校验台
                      </h1>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        已从您的 RTF 源码包完整提取并整理为标准工程结构，所有 .js / .py 文件均通过纯 ASCII（\uXXXX）校验与核心字幕解析单测；同时修复了原 popup.html 按钮字面量显示 \uXXXX 的界面瑕疵。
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
                      在 Mac 上打开「终端（Terminal）」，依次粘贴下面两段脚本并按回车键，即可自动写入下载目录、生成图标、通过校验并打包为 Chrome 扩展 ZIP。
                    </p>
                  </div>

                  {/* Step 1.1 */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                          <Terminal className="w-4 h-4 text-blue-700" />
                          <span>步骤 1.1：一键写入下载目录（含 4 张现成 PNG 图标，*.sh）</span>
                        </h2>
                        <p className="text-xs text-slate-500">
                          粘贴进 Mac Terminal 回车，自动写入全部源码、HANDOFF.md 并用系统自带 base64 解码生成 icons/ 图标，执行完即可直接加载进 Chrome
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
                      <p className="font-semibold">关于刚才屏幕弹出的「需要安装命令行开发者工具」提示框：</p>
                      <p>
                        新买或刚重置的 Mac 默认没有安装 Python 实体，系统里的 <code className="bg-white px-1 py-0.5 rounded border border-blue-200">/usr/bin/python3</code> 只是一个触发安装弹窗的占位符。
                        如果您今天只想立刻加载插件试用，<strong>直接点弹窗里的「取消」即可</strong>，新生成的 1.1 / 1.2 脚本已经改为零依赖方案，不会再弹出该窗口。
                      </p>
                    </div>
                    <ol className="space-y-4 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
                      <li>
                        <span className="font-semibold text-slate-900">粘贴 1.1 脚本同步代码与图标：</span>
                        切换到「Mac 脚本」标签，复制 1.1 脚本，按 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">Cmd + Space</code> 打开 Terminal 粘贴回车，源码和 4 张 PNG 图标会立即写入 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">~/Downloads/YouTube CC Fixer 95 Extension</code>。
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">粘贴 1.2 脚本校验与打包：</span>
                        复制 1.2 脚本回车，会自动跳过系统 Python 占位符，用 macOS 原生工具完成完整性检查、生成 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">YouTube-CC-Fixer-95-v6.1.zip</code> 并自动弹出 Finder 目录。
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">在 Mac Chrome 立即加载试用：</span>
                        打开 Chrome 地址栏输入 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">chrome://extensions/</code>，右上角打开「开发者模式」，点击左上角「加载已解压的扩展程序」，选中下载目录中的 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">YouTube CC Fixer 95 Extension</code>，打开任意带英文字幕的 YouTube 视频即可体验。
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">（可选）日后想在 Mac 本机装齐开发工具：</span>
                        若以后想在自己电脑本地跑 Python / Node 单测，可在空闲时在终端运行 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">xcode-select --install</code>（约几分钟完成，以后 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">python3</code> 和 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">git</code> 就都可以直接用了）。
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
