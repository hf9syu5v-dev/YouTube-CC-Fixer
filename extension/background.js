'use strict';
if (typeof importScripts === 'function') {
    importScripts('subtitle_core.js');
}

const APP_VERSION = '6.1';
const CACHE_VERSION = 2;
const FIRST_CHUNK_CUES = 36;
const GOOGLE_BATCH = 12;
const GOOGLE_WORKERS = 3;
const MAX_CACHED_VIDEOS = 30;

const _JOBS = new Map();
const _PORTS = new Map();
const _LOGS = [];
let _LAST_VID = '';

function addLog(msg) {
    const d = new Date();
    const p2 = n => String(n).padStart(2, '0');
    const line = `[${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}] ${msg}`;
    _LOGS.push(line);
    if (_LOGS.length > 150) _LOGS.shift();
    try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({ type: 'LOG_UPDATE', logs: _LOGS, lastVid: _LAST_VID }).catch(() => {});
        }
    } catch (e) {}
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
            addLog(`[${vid}] Google: ${job.done}/${job.total}`);
            notifyPorts(vid, jobSnapshot(job));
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

    const t0 = Date.now();
    addLog(`[${vid}] Priority chunk: ${firstPart.length}/${cues.length} cues...`);
    await translateSlice(cues, firstPart, job, vid);
    addLog(`[${vid}] First chunk ready in ${((Date.now() - t0) / 1000).toFixed(1)}s!`);

    if (restPart.length === 0) {
        job.status = 'done';
        await saveCache(vid, cues);
        _JOBS.delete(vid);
    } else {
        (async () => {
            try {
                await translateSlice(cues, restPart, job, vid);
                job.status = 'done';
                await saveCache(vid, cues);
                addLog(`[${vid}] Done! ${cues.length} cues cached in ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
                notifyPorts(vid, jobSnapshot(job));
            } catch (e) {
                job.status = 'error';
                addLog(`[${vid}] Background error: ${e.message}`);
            } finally {
                _JOBS.delete(vid);
            }
        })();
    }
    return jobSnapshot(job);
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onConnect) {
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
                _LAST_VID = msg.vid || '';
                addLog(`[Browser] Connected on EN video: ${_LAST_VID}`);
                sendResponse({ ok: true });
            } else if (msg.type === 'CHECK_CACHE') {
                const hit = await checkCache(msg.vid);
                addLog(`[Cache] ${msg.vid} -> ${hit ? 'HIT' : 'MISS'}`);
                sendResponse({ ok: true, data: hit });
            } else if (msg.type === 'START_SUBS') {
                _LAST_VID = msg.vid;
                addLog(`[Translate] ${msg.vid} (${(msg.rawSub || '').length} bytes)`);
                const data = await startOrGetProgressive(msg.vid, msg.rawSub, msg.currentMs || 0);
                sendResponse({ ok: true, data });
            } else if (msg.type === 'GET_STATE') {
                const res = await chrome.storage.local.get(['ccfixer_enabled', 'sub_index']);
                const enabled = res.ccfixer_enabled !== false;
                const count = Array.isArray(res.sub_index) ? res.sub_index.length : 0;
                sendResponse({ ok: true, version: APP_VERSION, enabled, cachedCount: count, lastVid: _LAST_VID, logs: _LOGS });
            } else if (msg.type === 'SET_ENABLED') {
                await chrome.storage.local.set({ ccfixer_enabled: !!msg.enabled });
                addLog(`[System] Global switch -> ${msg.enabled ? 'ON' : 'OFF'}`);
                sendResponse({ ok: true });
            } else if (msg.type === 'CLEAR_CACHE') {
                const res = await chrome.storage.local.get(['sub_index']);
                const keys = (Array.isArray(res.sub_index) ? res.sub_index : []).map(v => `sub_${v}`);
                keys.push('sub_index');
                await chrome.storage.local.remove(keys);
                _JOBS.clear();
                addLog('[System] Cleared local subtitle cache.');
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
