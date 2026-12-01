'use strict';

let activeVid = '';

function renderLogs(logs) {
    const box = document.getElementById('log-box');
    if (!box) return;
    box.textContent = (logs || []).join('\n');
    box.scrollTop = box.scrollHeight;
}

function updateUiState(state) {
    if (!state || !state.ok) return;
    if (!activeVid && state.lastVid) activeVid = state.lastVid;
    const btn = document.getElementById('btn-toggle');
    const st = document.getElementById('status-bar');
    if (state.enabled) {
        btn.textContent = '\u5f00\u5173\uff1a\u5df2\u542f\u7528 [ON]';
        btn.style.color = '#006600';
        st.textContent = `STATUS: v${state.version} ON | Cached: ${state.cachedCount} videos`;
    } else {
        btn.textContent = '\u5f00\u5173\uff1a\u5df2\u505c\u7528 [OFF]';
        btn.style.color = '#800000';
        st.textContent = `STATUS: v${state.version} OFF | Cached: ${state.cachedCount} videos`;
    }
    renderLogs(state.logs);
}

async function refreshState() {
    try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0] && tabs[0].url && tabs[0].url.includes('youtube.com/watch')) {
            const v = new URL(tabs[0].url).searchParams.get('v');
            if (v) activeVid = v;
        }
    } catch (e) {}
    const state = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    updateUiState(state);
}

document.getElementById('btn-toggle').addEventListener('click', async () => {
    const state = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    await chrome.runtime.sendMessage({ type: 'SET_ENABLED', enabled: !state.enabled });
    await refreshState();
});

document.getElementById('btn-export').addEventListener('click', async () => {
    const resp = await chrome.runtime.sendMessage({ type: 'EXPORT_SRT', vid: activeVid });
    if (!resp || !resp.ok) {
        document.getElementById('status-bar').textContent = 'WARN: ' + ((resp && resp.error) || 'No cached video');
        return;
    }
    const blob = new Blob([resp.srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${resp.vid}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.getElementById('btn-clear').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    await refreshState();
});

chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'LOG_UPDATE') {
        if (msg.lastVid && !activeVid) activeVid = msg.lastVid;
        renderLogs(msg.logs);
    }
});

refreshState();
