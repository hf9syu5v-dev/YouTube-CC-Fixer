'use strict';

let activeVid = '';
let activeTabId = null;
let isExpanded = false;

function renderLogs(logs) {
    const box = document.getElementById('log-box');
    if (!box) return;
    box.textContent = (logs || []).join('\n');
    box.scrollTop = box.scrollHeight;
}

function downloadTextFile(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updateSubPrefsUi(prefs) {
    const btnCn = document.getElementById('btn-lang-cn');
    const btnBi = document.getElementById('btn-lang-bi');
    const btnPreset = document.getElementById('btn-preset');
    const btnDown = document.getElementById('btn-scale-down');
    const btnUp = document.getElementById('btn-scale-up');
    if (!btnCn || !btnBi || !btnPreset) return;

    if (!prefs || !prefs.ok) {
        btnCn.classList.remove('pressed');
        btnBi.classList.remove('pressed');
        btnPreset.textContent = '\u6837\u5f0f: \u9700\u6253\u5f00YT';
        btnCn.disabled = true;
        btnBi.disabled = true;
        btnPreset.disabled = true;
        if (btnDown) btnDown.disabled = true;
        if (btnUp) btnUp.disabled = true;
        return;
    }

    btnCn.disabled = false;
    btnBi.disabled = false;
    btnPreset.disabled = false;
    if (btnDown) btnDown.disabled = false;
    if (btnUp) btnUp.disabled = false;

    btnCn.classList.toggle('pressed', !!prefs.pureChinese);
    btnBi.classList.toggle('pressed', !prefs.pureChinese);
    btnPreset.textContent = `\u6837\u5f0f: ${prefs.presetName || '--'}`;
}

async function syncActiveTabPrefs() {
    if (!activeTabId) {
        updateSubPrefsUi(null);
        return;
    }
    try {
        const resp = await chrome.tabs.sendMessage(activeTabId, { type: 'GET_SUB_PREFS' });
        updateSubPrefsUi(resp);
    } catch (e) {
        updateSubPrefsUi(null);
    }
}

async function sendSubPrefs(patch) {
    if (!activeTabId) return;
    try {
        const resp = await chrome.tabs.sendMessage(activeTabId, Object.assign({ type: 'SET_SUB_PREFS' }, patch));
        updateSubPrefsUi(resp);
    } catch (e) {
        updateSubPrefsUi(null);
    }
}

function updateUiState(state) {
    if (!state || !state.ok) return;
    if (!activeVid && state.lastVid) activeVid = state.lastVid;

    const btnToggle = document.getElementById('btn-toggle');
    const titleIcon = document.getElementById('title-icon');
    const titleMeta = document.getElementById('title-meta');
    const metaVid = document.getElementById('meta-vid');
    const metaProgress = document.getElementById('meta-progress');
    const repairSq = document.getElementById('repair-sq');
    const repairText = document.getElementById('repair-text');
    const footerCache = document.getElementById('footer-cache');
    const footerVer = document.getElementById('footer-ver');
    const btnErrLog = document.getElementById('btn-error-log');

    if (titleMeta) titleMeta.textContent = `v${state.version}`;
    if (metaVid) metaVid.textContent = `\u89c6\u9891: ${activeVid || '--'}`;
    if (metaProgress) metaProgress.textContent = `\u8fdb\u5ea6: ${state.doneCount || 0}/${state.totalCount || 0}`;
    if (footerCache) footerCache.textContent = `\u7f13\u5b58: ${state.cachedCount || 0} \u4e2a\u89c6\u9891`;
    if (footerVer) footerVer.textContent = `CC Fixer v${state.version} [\u6781\u7b80]`;

    if (btnErrLog) {
        if (state.hasErrorDump) {
            btnErrLog.disabled = false;
            btnErrLog.textContent = `\u4e0b\u8f7d\u5931\u8d25\u65e5\u5fd7 (${state.errorDumpCount || 10}\u884c)`;
        } else {
            btnErrLog.disabled = true;
            btnErrLog.textContent = '\u6682\u65e0\u5931\u8d25\u65e5\u5fd7';
        }
    }

    if (state.enabled) {
        btnToggle.classList.add('on');
        btnToggle.innerHTML = '<span class="dot-on"></span><span>\u5df2\u5f00\u542f</span>';
    } else {
        btnToggle.classList.remove('on');
        btnToggle.textContent = '\u25b6 \u5f00\u542f';
    }

    if (!state.enabled) {
        if (titleIcon) titleIcon.src = 'icons/icon32_off.png';
        repairSq.className = 'sq sq-off';
        repairText.className = 'status-off';
        repairText.textContent = '\u672a\u5f00\u542f';
    } else if (state.repairStatus === 'failed') {
        if (titleIcon) titleIcon.src = 'icons/icon32_err.png';
        repairSq.className = 'sq sq-failed';
        repairText.className = 'status-failed';
        repairText.textContent = '\u4fee\u590d\u5931\u8d25\uff08\u5df2\u81ea\u52a8\u4fdd\u5b58\u6700\u540e10\u884c\u65e5\u5fd7\uff09';
    } else if (state.repairStatus === 'fixed') {
        if (titleIcon) titleIcon.src = 'icons/icon32.png';
        repairSq.className = 'sq sq-fixed';
        repairText.className = 'status-fixed';
        repairText.textContent = `\u5df2\u4fee\u590d (${state.doneCount || 0}/${state.totalCount || 0} \u53e5)`;
    } else {
        if (titleIcon) titleIcon.src = 'icons/icon32.png';
        repairSq.className = 'sq sq-wait';
        repairText.className = 'status-wait';
        repairText.textContent = '\u5df2\u5f00\u542f \u00b7 \u7b49\u5f85\u63a5\u5165 YouTube \u82f1\u6587\u5b57\u5e55';
    }

    renderLogs(state.logs);
}

async function refreshState() {
    try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0]) {
            activeTabId = tabs[0].id || null;
            if (tabs[0].url && tabs[0].url.includes('youtube.com/watch')) {
                const v = new URL(tabs[0].url).searchParams.get('v');
                if (v) activeVid = v;
            }
        }
    } catch (e) {}
    const state = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    updateUiState(state);
    if (isExpanded) {
        await syncActiveTabPrefs();
    }
}

document.getElementById('btn-toggle').addEventListener('click', async () => {
    const state = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    await chrome.runtime.sendMessage({ type: 'SET_ENABLED', enabled: !state.enabled });
    await refreshState();
});

document.getElementById('btn-advanced').addEventListener('click', async () => {
    isExpanded = !isExpanded;
    document.body.classList.toggle('expanded', isExpanded);
    const btnAdv = document.getElementById('btn-advanced');
    btnAdv.textContent = isExpanded ? '\u25b2 \u6536\u8d77' : '\u2261 \u9ad8\u7ea7';
    if (isExpanded) {
        await syncActiveTabPrefs();
    }
});

document.getElementById('btn-lang-cn').addEventListener('click', () => sendSubPrefs({ pureChinese: true }));
document.getElementById('btn-lang-bi').addEventListener('click', () => sendSubPrefs({ pureChinese: false }));
document.getElementById('btn-preset').addEventListener('click', () => sendSubPrefs({ presetDelta: 1 }));
document.getElementById('btn-scale-down').addEventListener('click', () => sendSubPrefs({ scaleDelta: -0.1 }));
document.getElementById('btn-scale-up').addEventListener('click', () => sendSubPrefs({ scaleDelta: 0.1 }));

document.getElementById('btn-export').addEventListener('click', async () => {
    const resp = await chrome.runtime.sendMessage({ type: 'EXPORT_SRT', vid: activeVid });
    if (!resp || !resp.ok) {
        const repairText = document.getElementById('repair-text');
        if (repairText) repairText.textContent = (resp && resp.error) || '\u5f53\u524d\u89c6\u9891\u6682\u65e0\u5df2\u7f13\u5b58\u5b57\u5e55';
        return;
    }
    downloadTextFile(`${resp.vid}.srt`, resp.srt);
});

document.getElementById('btn-error-log').addEventListener('click', async () => {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_ERROR_DUMP' });
    if (!resp || !resp.ok || !resp.dump) return;
    const d = resp.dump;
    const text = [
        `Video ID: ${d.vid || 'unknown'}`,
        `Time: ${d.timestamp || ''}`,
        `Reason: ${d.reason || ''}`,
        '--- Last 10 Logs ---',
        ...(Array.isArray(d.lines) ? d.lines : [])
    ].join('\n');
    downloadTextFile(`ytcc-error-${d.vid || 'log'}.txt`, text);
});

document.getElementById('btn-clear').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    await refreshState();
});

chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'LOG_UPDATE') {
        if (msg.lastVid && !activeVid) activeVid = msg.lastVid;
        renderLogs(msg.logs);
        refreshState();
    }
});

refreshState();
