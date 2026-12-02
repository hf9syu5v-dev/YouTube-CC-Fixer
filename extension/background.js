'use strict';
if (typeof importScripts === 'function') {
    importScripts('subtitle_core.js');
}

const APP_VERSION = '6.2';
const CACHE_VERSION = 2;
const FIRST_CHUNK_CUES = 36;
const GOOGLE_BATCH = 12;
const GOOGLE_WORKERS = 3;
const MAX_CACHED_VIDEOS = 30;

const _JOBS = new Map();
const _PORTS = new Map();
const _LOGS = [];
let _LAST_VID = '';
let _REPAIR_STATUS = 'idle';
let _LAST_ERROR_REASON = '';
let _LAST_DONE = 0;
let _LAST_TOTAL = 0;
let _EFFECT_ID = 'emoji_3d_stone_off';
let _AVATAR_ID = 'imp_violet_angry';
let _GLOBAL_ENABLED = true;

function broadcastStateLog() {
    try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({
                type: 'LOG_UPDATE',
                logs: _LOGS,
                lastVid: _LAST_VID,
                repairStatus: _REPAIR_STATUS,
                lastErrorReason: _LAST_ERROR_REASON,
                doneCount: _LAST_DONE,
                totalCount: _LAST_TOTAL
            }).catch(() => {});
        }
    } catch (e) {}
}

function addLog(msg) {
    const d = new Date();
    const p2 = n => String(n).padStart(2, '0');
    const line = `[${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}] ${msg}`;
    _LOGS.push(line);
    if (_LOGS.length > 150) _LOGS.shift();
    broadcastStateLog();
}

async function saveLastErrorDump(vid, reason) {
    try {
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
        const dump = {
            vid: vid || _LAST_VID || 'unknown',
            reason: String(reason || 'Unknown error'),
            timestamp: new Date().toISOString(),
            lines: _LOGS.slice(-10)
        };
        await chrome.storage.local.set({ last_error_dump: dump });
    } catch (e) {}
}

function iconPaths(suffix) {
    const s = suffix || '';
    return {
        16: `icons/icon16${s}.png`,
        32: `icons/icon32${s}.png`,
        48: `icons/icon48${s}.png`,
        128: `icons/icon128${s}.png`
    };
}

function applyToolbarEffect(pulseOnFixed = false) {
    if (typeof chrome === 'undefined' || !chrome.action) return;
    const eff = _EFFECT_ID || 'emoji_3d_stone_off';
    const isOn = _GLOBAL_ENABLED;
    const st = _REPAIR_STATUS;
    const isWorking = Boolean(_LAST_VID && _JOBS.has(_LAST_VID));
    let suffix = '';
    let title = `YouTube CC Fixer 95 v${APP_VERSION}`;

    if (!isOn) {
        suffix = '_off';
        title += ' [\u5df2\u5173\u95ed]';
    } else if (st === 'failed') {
        suffix = '_err';
        title += ` [\u4fee\u590d\u5931\u8d25] ${_LAST_ERROR_REASON || ''}`.trim();
    } else if (isWorking) {
        suffix = '_work';
        title += ` [\u5df2\u4fee\u590d\u00b7\u7ffb\u8bd1\u4e2d] ${_LAST_VID} (${_LAST_DONE}/${_LAST_TOTAL})`;
    } else {
        suffix = '';
        if (st === 'fixed' && _LAST_VID) {
            title += ` [\u5df2\u4fee\u590d] ${_LAST_VID} (${_LAST_DONE}/${_LAST_TOTAL})`;
        } else {
            title += ' [\u5df2\u5f00\u542f]';
        }
    }

    try {
        chrome.action.setIcon({ path: iconPaths(suffix) }).catch(() => {});
        chrome.action.setBadgeText({ text: '' }).catch(() => {});
        chrome.action.setTitle({ title }).catch(() => {});
        if (pulseOnFixed && isOn && eff === 'connect_triple_flash') {
            setTimeout(() => { chrome.action.setIcon({ path: iconPaths('_err') }).catch(() => {}); }, 140);
            setTimeout(() => { chrome.action.setIcon({ path: iconPaths('') }).catch(() => {}); }, 280);
            setTimeout(() => { chrome.action.setIcon({ path: iconPaths('_err') }).catch(() => {}); }, 420);
            setTimeout(() => { chrome.action.setIcon({ path: iconPaths('') }).catch(() => {}); }, 560);
        }
    } catch (e) {}
}

async function initConfigAndState() {
    try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
            const resp = await fetch(chrome.runtime.getURL('icon_config.json'));
            if (resp.ok) {
                const cfg = await resp.json();
                if (cfg && cfg.avatarId) _AVATAR_ID = cfg.avatarId;
                if (cfg && cfg.effectId) _EFFECT_ID = cfg.effectId;
            }
        }
    } catch (e) {}
    try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            const res = await chrome.storage.local.get(['ccfixer_enabled']);
            _GLOBAL_ENABLED = res.ccfixer_enabled !== false;
        }
    } catch (e) {}
    applyToolbarEffect(false);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function googleTranslateSingle(text) {
    const q = encodeURIComponent(text);
    const clients = ['dict-chrome-ex', 'gtx'];
    let lastErr = null;
    for (const client of clients) {
        const url = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=en&tl=zh-CN&dt=t&q=${q}`;
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const resp = await fetch(url);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const data = await resp.json();
                return SubtitleCore.parseGoogleTranslateJson(data);
            } catch (e) {
                lastErr = e;
                await sleep(250 * (attempt + 1));
            }
        }
    }
    throw lastErr || new Error('Google Translate failed');
}

async function googleTranslateBatch(lines) {
    const cleaned = lines.map(l => l.replace(/\n/g, ' ').trim());
    const joined = cleaned.join('\n');
    if (joined.length <= 950) {
        try {
            const tr = await googleTranslateSingle(joined);
            const parts = tr.split(/\r?\n/).map(p => p.trim()).filter(Boolean);
            if (parts.length === cleaned.length) return parts;
        } catch (e) {}
    }
    const out = [];
    for (const l of cleaned) {
        try { out.push((await googleTranslateSingle(l)).trim() || l); }
        catch (e) { out.push(l); }
    }
    return out;
}

async function translateSlice(cues, indices, job, vid) {
    if (!indices.length) return;
    const batches = [];
    for (let i = 0; i < indices.length; i += GOOGLE_BATCH) batches.push(indices.slice(i, i + GOOGLE_BATCH));
    let cursor = 0;
    async function worker() {
        while (cursor < batches.length) {
            const b = batches[cursor++];
            const zhList = await googleTranslateBatch(b.map(k => cues[k].en));
            for (let i = 0; i < b.length; i++) cues[b[i]].zh = zhList[i];
            job.done += b.length;
            if (vid === _LAST_VID) {
                _LAST_DONE = job.done;
                _LAST_TOTAL = job.total;
                _REPAIR_STATUS = 'fixed';
            }
            addLog(`[${vid}] Google: ${job.done}/${job.total}`);
            notifyPorts(vid, jobSnapshot(job));
            applyToolbarEffect(false);
        }
    }
    const workers = [];
    const nW = Math.min(GOOGLE_WORKERS, batches.length);
    for (let w = 0; w < nW; w++) workers.push(worker());
    await Promise.all(workers);
}

function jobSnapshot(job) {
    return {
        video_id: job.video_id, status: job.status, done: job.done, total: job.total,
        cues: job.cues.map(c => ({ start_ms: c.start_ms, end_ms: c.end_ms, en: c.en, zh: c.zh }))
    };
}

function notifyPorts(vid, snapshot) {
    const set = _PORTS.get(vid);
    if (!set) return;
    for (const port of set) {
        try { port.postMessage({ type: 'PROGRESS', payload: snapshot }); } catch (e) {}
    }
}

async function saveCache(vid, cues) {
    try {
        const key = `sub_${vid}`;
        const obj = { v: CACHE_VERSION, video_id: vid, status: 'done', done: cues.length, total: cues.length, cues };
        const res = await chrome.storage.local.get(['sub_index']);
        let idx = Array.isArray(res.sub_index) ? res.sub_index.filter(x => x !== vid) : [];
        idx.push(vid);
        const toRemove = [];
        while (idx.length > MAX_CACHED_VIDEOS) toRemove.push(`sub_${idx.shift()}`);
        if (toRemove.length) await chrome.storage.local.remove(toRemove);
        await chrome.storage.local.set({ [key]: obj, sub_index: idx });
    } catch (e) {
        addLog(`[${vid}] Cache save warn: ${e.message}`);
    }
}

async function checkCache(vid) {
    if (_JOBS.has(vid)) return jobSnapshot(_JOBS.get(vid));
    const res = await chrome.storage.local.get([`sub_${vid}`]);
    const d = res[`sub_${vid}`];
    if (d && (d.v || 1) >= CACHE_VERSION) {
        return { video_id: vid, status: 'done', done: d.cues.length, total: d.cues.length, cues: d.cues };
    }
    return null;
}

async function startOrGetProgressive(vid, rawSub, currentMs) {
    const cached = await checkCache(vid);
    if (cached) return cached;

    const cues = SubtitleCore.parseAnySubtitle(rawSub);
    if (!cues || cues.length === 0) throw new Error('Empty subtitle track');

    let startIdx = cues.findIndex(c => c.end_ms >= (currentMs || 0));
    if (startIdx < 0) startIdx = 0;
    const ordered = [];
    for (let i = startIdx; i < cues.length; i++) ordered.push(i);
    for (let i = 0; i < startIdx; i++) ordered.push(i);

    const firstPart = ordered.slice(0, FIRST_CHUNK_CUES);
    const restPart = ordered.slice(FIRST_CHUNK_CUES);
    const job = { video_id: vid, cues, total: cues.length, done: 0, status: 'translating' };
    _JOBS.set(vid, job);
    _REPAIR_STATUS = 'fixed';
    _LAST_ERROR_REASON = '';
    _LAST_DONE = 0;
    _LAST_TOTAL = cues.length;

    const t0 = Date.now();
    addLog(`[${vid}] Priority chunk: ${firstPart.length}/${cues.length} cues...`);
    await translateSlice(cues, firstPart, job, vid);
    addLog(`[${vid}] First chunk ready in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);

    if (restPart.length === 0) {
        job.status = 'done';
        await saveCache(vid, cues);
        _JOBS.delete(vid);
        applyToolbarEffect(true);
    } else {
        (async () => {
            try {
                await translateSlice(cues, restPart, job, vid);
                job.status = 'done';
                await saveCache(vid, cues);
                addLog(`[${vid}] Done! ${cues.length} cues cached in ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
                notifyPorts(vid, jobSnapshot(job));
                applyToolbarEffect(true);
            } catch (e) {
                job.status = 'error';
                _REPAIR_STATUS = 'failed';
                _LAST_ERROR_REASON = e.message || String(e);
                addLog(`[${vid}] Background error: ${_LAST_ERROR_REASON}`);
                await saveLastErrorDump(vid, _LAST_ERROR_REASON);
                applyToolbarEffect(false);
            } finally {
                _JOBS.delete(vid);
            }
        })();
    }
    return jobSnapshot(job);
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onConnect) {
    initConfigAndState();

    chrome.runtime.onConnect.addListener((port) => {
        if (!port.name.startsWith('ytcc_')) return;
        const vid = port.name.slice(5);
        if (!_PORTS.has(vid)) _PORTS.set(vid, new Set());
        _PORTS.get(vid).add(port);
        port.onDisconnect.addListener(() => {
            const s = _PORTS.get(vid);
            if (s) { s.delete(port); if (s.size === 0) _PORTS.delete(vid); }
        });
    });

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        (async () => {
            if (msg.type === 'PING') {
                if (msg.vid && msg.vid !== _LAST_VID) {
                    _REPAIR_STATUS = 'idle';
                    _LAST_ERROR_REASON = '';
                    _LAST_DONE = 0;
                    _LAST_TOTAL = 0;
                }
                _LAST_VID = msg.vid || '';
                addLog(`[Browser] Connected on EN video: ${_LAST_VID}`);
                applyToolbarEffect(false);
                sendResponse({ ok: true });
            } else if (msg.type === 'CHECK_CACHE') {
                const hit = await checkCache(msg.vid);
                addLog(`[Cache] ${msg.vid} -> ${hit ? 'HIT' : 'MISS'}`);
                if (hit) {
                    _LAST_VID = msg.vid;
                    _REPAIR_STATUS = 'fixed';
                    _LAST_ERROR_REASON = '';
                    _LAST_DONE = hit.done || 0;
                    _LAST_TOTAL = hit.total || 0;
                    applyToolbarEffect(true);
                }
                sendResponse({ ok: true, data: hit });
            } else if (msg.type === 'START_SUBS') {
                _LAST_VID = msg.vid;
                addLog(`[Translate] ${msg.vid} (${(msg.rawSub || '').length} bytes)`);
                try {
                    const data = await startOrGetProgressive(msg.vid, msg.rawSub, msg.currentMs || 0);
                    _REPAIR_STATUS = 'fixed';
                    _LAST_ERROR_REASON = '';
                    _LAST_DONE = data.done || 0;
                    _LAST_TOTAL = data.total || 0;
                    applyToolbarEffect(false);
                    sendResponse({ ok: true, data });
                } catch (err) {
                    const reason = err.message || String(err);
                    _REPAIR_STATUS = 'failed';
                    _LAST_ERROR_REASON = reason;
                    addLog(`[${msg.vid}] Repair failed: ${reason}`);
                    await saveLastErrorDump(msg.vid, reason);
                    applyToolbarEffect(false);
                    throw err;
                }
            } else if (msg.type === 'REPORT_FAILURE') {
                const fVid = msg.vid || _LAST_VID;
                const reason = msg.reason || 'Subtitle repair failed';
                _REPAIR_STATUS = 'failed';
                _LAST_ERROR_REASON = reason;
                addLog(`[${fVid || 'unknown'}] Repair failed: ${reason}`);
                await saveLastErrorDump(fVid, reason);
                applyToolbarEffect(false);
                sendResponse({ ok: true });
            } else if (msg.type === 'GET_STATE') {
                const res = await chrome.storage.local.get(['ccfixer_enabled', 'sub_index', 'last_error_dump']);
                const enabled = res.ccfixer_enabled !== false;
                _GLOBAL_ENABLED = enabled;
                const count = Array.isArray(res.sub_index) ? res.sub_index.length : 0;
                const dump = res.last_error_dump || null;
                sendResponse({
                    ok: true,
                    version: APP_VERSION,
                    enabled,
                    cachedCount: count,
                    lastVid: _LAST_VID,
                    logs: _LOGS,
                    repairStatus: _REPAIR_STATUS,
                    lastErrorReason: _LAST_ERROR_REASON,
                    doneCount: _LAST_DONE,
                    totalCount: _LAST_TOTAL,
                    hasErrorDump: !!(dump && Array.isArray(dump.lines) && dump.lines.length > 0),
                    errorDumpCount: (dump && Array.isArray(dump.lines)) ? dump.lines.length : 0,
                    avatarId: _AVATAR_ID,
                    effectId: _EFFECT_ID
                });
            } else if (msg.type === 'GET_ERROR_DUMP') {
                const res = await chrome.storage.local.get(['last_error_dump']);
                sendResponse({ ok: true, dump: res.last_error_dump || null });
            } else if (msg.type === 'SET_ENABLED') {
                _GLOBAL_ENABLED = !!msg.enabled;
                await chrome.storage.local.set({ ccfixer_enabled: _GLOBAL_ENABLED });
                addLog(`[System] Global switch -> ${_GLOBAL_ENABLED ? 'ON' : 'OFF'}`);
                applyToolbarEffect(false);
                sendResponse({ ok: true });
            } else if (msg.type === 'CLEAR_CACHE') {
                const res = await chrome.storage.local.get(['sub_index']);
                const keys = (Array.isArray(res.sub_index) ? res.sub_index : []).map(v => `sub_${v}`);
                keys.push('sub_index');
                await chrome.storage.local.remove(keys);
                _JOBS.clear();
                _REPAIR_STATUS = 'idle';
                _LAST_DONE = 0;
                _LAST_TOTAL = 0;
                addLog('[System] Cleared local subtitle cache.');
                applyToolbarEffect(false);
                sendResponse({ ok: true });
            } else if (msg.type === 'EXPORT_SRT') {
                const vid = msg.vid || _LAST_VID;
                const d = vid ? await checkCache(vid) : null;
                if (!d || !d.cues || !d.cues.length) {
                    sendResponse({ ok: false, error: 'Current video has no cached subtitles yet.' });
                } else {
                    sendResponse({ ok: true, vid, srt: SubtitleCore.cuesToSrt(d.cues) });
                }
            }
        })().catch(err => sendResponse({ ok: false, error: err.message || String(err) }));
        return true;
    });
    addLog(`YouTube CC Fixer 95 v${APP_VERSION} service worker ready.`);
}
