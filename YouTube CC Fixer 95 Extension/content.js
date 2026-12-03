(function () {
    'use strict';

    const OPTIMAL_EN_ZH_RATIO = 0.69;
    const PRESETS = [
        { name: '\u732a\u732a', scale: 0.072, bottom: 0.035, bg: 'transparent', pad: '0 8px', radius: '0px', font: '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif', weight: '400', color: '#F2F2F2', spacing: '0.04em', outline: 'classic', enColor: '#FFE066' },
        { name: 'Netflix', scale: 0.062, bottom: 0.045, bg: 'transparent', pad: '0 8px', radius: '0px', font: '"Netflix Sans", "Microsoft YaHei", "Segoe UI", Arial, sans-serif', weight: '700', color: '#FFFFFF', spacing: '0.02em', outline: 'soft', enColor: '#E5E5E5' },
        { name: '\u7231\u5947\u827a', scale: 0.056, bottom: 0.045, bg: 'rgba(0, 0, 0, 0.68)', pad: '5px 14px', radius: '6px', font: '"Microsoft YaHei", "PingFang SC", sans-serif', weight: '500', color: '#FFFFFF', spacing: '0.02em', outline: 'none', enColor: '#D8D8D8' },
        { name: '\u817e\u8baf', scale: 0.058, bottom: 0.042, bg: 'transparent', pad: '0 8px', radius: '0px', font: '"Microsoft YaHei", "PingFang SC", sans-serif', weight: '600', color: '#FFFDF0', spacing: '0.03em', outline: 'medium', enColor: '#F5E6B3' },
        { name: '\u6296\u97f3', scale: 0.068, bottom: 0.065, bg: 'transparent', pad: '0 8px', radius: '0px', font: '"Microsoft YaHei", "SimHei", sans-serif', weight: '700', color: '#FFE600', spacing: '0.02em', outline: 'heavy', enColor: '#FFFFFF' },
        { name: 'HBO', scale: 0.058, bottom: 0.050, bg: 'rgba(0, 0, 0, 0.42)', pad: '4px 12px', radius: '3px', font: '"Segoe UI", "Microsoft YaHei", Arial, sans-serif', weight: '600', color: '#FFFFFF', spacing: '0.015em', outline: 'soft', enColor: '#CCCCCC' },
        { name: 'IMAX', scale: 0.075, bottom: 0.038, bg: 'transparent', pad: '0 10px', radius: '0px', font: '"Microsoft YaHei", "PingFang SC", sans-serif', weight: '500', color: '#F5F5F5', spacing: '0.08em', outline: 'heavy', enColor: '#D9D9D9' },
        { name: '\u4eba\u4eba', scale: 0.060, bottom: 0.038, bg: 'transparent', pad: '0 8px', radius: '0px', font: '"Microsoft YaHei", "SimHei", sans-serif', weight: '700', color: '#FFE066', spacing: '0.02em', outline: 'heavy', enColor: '#FFFFFF' }
    ];

    let globalEnabled = true;
    let currentVid = null;
    let videoIsEligible = false;
    let cues = [];
    let enabled = true;
    let pureChinese = localStorage.getItem('py_sub_pure_zh') !== '0';
    let ratioScale = parseFloat(localStorage.getItem('py_sub_ratio_scale') || '1.0');
    if (!Number.isFinite(ratioScale) || ratioScale < 0.6 || ratioScale > 1.6) ratioScale = 1.0;
    let bottomOffset = parseFloat(localStorage.getItem('py_sub_bottom_offset') || '0.0');
    if (!Number.isFinite(bottomOffset) || bottomOffset < -0.02 || bottomOffset > 0.50) bottomOffset = 0.0;
    let presetIdx = parseInt(localStorage.getItem('py_sub_preset_idx') || '0', 10);
    if (!Number.isFinite(presetIdx) || presetIdx < 0 || presetIdx >= PRESETS.length) presetIdx = 0;

    let lastCueIdx = -1;
    let lastShownZh = '';
    let lastShownEn = '';
    let boundVideo = null;
    let boundCcBtn = null;
    let autoClickingCc = false;
    let keepalivePort = null;
    let resizeObs = null;
    let measureCtx = null;

    const capturedSubs = {};
    const doneVids = {};
    const sendingVids = {};
    const pendingPlayerResolvers = {};

    function isAdPlaying() {
        const player = document.getElementById('movie_player');
        return !!(player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')));
    }

    function setFixerActive(active) {
        const show = !!(active && globalEnabled);
        const player = document.getElementById('movie_player');
        if (player) {
            if (show) player.classList.add('ytcc-active');
            else player.classList.remove('ytcc-active');
        }
        const bar = document.getElementById('py-sub-ctrl-bar');
        if (bar) bar.style.display = show ? 'flex' : 'none';
        const box = document.getElementById('py-bilingual-sub-box');
        if (!show && box) box.style.display = 'none';
    }

    function measureTextEst(text, px, fontStr, spacingEm) {
        if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
        measureCtx.font = `${px}px ${fontStr}`;
        return measureCtx.measureText(text).width + text.length * px * (spacingEm || 0);
    }

    function splitBalancedTwoLines(rawText, px, maxW, isCjk, fontStr, spacingEm) {
        const text = (rawText || '').trim();
        const n = text.length;
        if (n < 6) return [text];
        const puncts = '\uff0c\u3002\u3001\uff1b\uff1a\uff01\uff1f,.!?;: ';
        const noStartPunct = '\uff0c\u3002\u3001\uff1b\uff1a\uff01\uff1f,.!?;:';
        let bestK = -1, bestScore = -1e18;
        for (let k = 3; k < n - 2; k++) {
            if (!isCjk && text[k] !== ' ' && text[k - 1] !== ' ') continue;
            const l1 = text.slice(0, k).trim(), l2 = text.slice(k).trim();
            if (l1.length < 3 || l2.length < 3) continue;
            if (noStartPunct.indexOf(l2[0]) !== -1) continue;
            const w1 = measureTextEst(l1, px, fontStr, spacingEm);
            const w2 = measureTextEst(l2, px, fontStr, spacingEm);
            let score = -Math.abs(w1 - w2);
            if (w1 > maxW || w2 > maxW) score -= 10000 + Math.max(w1 - maxW, w2 - maxW) * 10;
            if (puncts.indexOf(text[k - 1]) !== -1) score += 220;
            if (score > bestScore) { bestScore = score; bestK = k; }
        }
        if (bestK === -1) return [text];
        return [text.slice(0, bestK).trim(), text.slice(bestK).trim()];
    }

    function fitElementIntoMaxWidth(el, startPx, minPx, maxW) {
        let px = startPx;
        el.style.fontSize = `${px}px`;
        let sw = el.scrollWidth;
        if (sw > maxW && sw > 0) {
            px = Math.max(minPx, Math.floor(px * (maxW / sw)));
            el.style.fontSize = `${px}px`;
            for (let step = 0; step < 5 && el.scrollWidth > maxW && px > minPx; step++) {
                px -= 1;
                el.style.fontSize = `${px}px`;
            }
        }
        return px;
    }

    function compactSubtitlePayload(rawText) {
        const s = (rawText || '').trim();
        if (!s.startsWith('{')) return rawText;
        try {
            const obj = JSON.parse(s);
            if (!Array.isArray(obj.events)) return rawText;
            const slim = [];
            for (const ev of obj.events) {
                if (!ev.segs || ev.tStartMs === undefined) continue;
                const segs = [];
                for (const sg of ev.segs) {
                    if (!sg.utf8) continue;
                    segs.push(sg.tOffsetMs ? { utf8: sg.utf8, tOffsetMs: sg.tOffsetMs } : { utf8: sg.utf8 });
                }
                if (segs.length) slim.push({ tStartMs: ev.tStartMs, dDurationMs: ev.dDurationMs || 0, segs });
            }
            return JSON.stringify({ events: slim });
        } catch (e) { return rawText; }
    }

    function injectStyles() {
        if (document.getElementById('py-sub-hide-native-css')) return;
        const style = document.createElement('style');
        style.id = 'py-sub-hide-native-css';
        style.textContent = `
            #movie_player.ytcc-active .ytp-caption-window-container,
            #movie_player.ytcc-active #ytp-caption-window-container,
            #movie_player.ytcc-active .caption-window {
                opacity: 0 !important;
                pointer-events: none !important;
            }
            #py-sub-ctrl-bar { opacity: 0.92; transition: opacity 0.2s ease; }
            #movie_player.ytp-autohide #py-sub-ctrl-bar { opacity: 0 !important; }
            #movie_player.ytp-autohide #py-sub-ctrl-bar:hover { opacity: 0.95 !important; }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function buildOutlineShadow(mode, px) {
        const d = Math.max(1, Math.round(px * 0.04));
        if (mode === 'none') return '0 1px 2px rgba(0,0,0,0.6)';
        if (mode === 'soft') return '0 2px 6px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)';
        if (mode === 'medium') return `0 0 ${d + 2}px rgba(0,0,0,0.95), 0 2px 4px rgba(0,0,0,0.95)`;
        if (mode === 'heavy') {
            const h = d + 1;
            return `0 0 ${h + 2}px #000, ${h}px ${h}px 2px #000, -${h}px -${h}px 2px #000, ${h}px -${h}px 2px #000, -${h}px ${h}px 2px #000, 0 ${h}px 4px #000`;
        }
        return `0 0 ${d + 1}px #000, ${d}px ${d}px 2px #000, -${d}px -${d}px 2px #000, ${d}px -${d}px 2px #000, -${d}px ${d}px 2px #000`;
    }

    function applyFontStyle(forceRelayout = true) {
        const player = document.getElementById('movie_player');
        const box = document.getElementById('py-bilingual-sub-box');
        const zhEl = document.getElementById('py-sub-zh');
        const enEl = document.getElementById('py-sub-en');
        if (!player || !box || !zhEl || !enEl) return;

        const p = PRESETS[presetIdx];
        const h = player.clientHeight || 480;
        const w = player.clientWidth || 854;
        const maxAllowedPx = Math.max(20, Math.round(h * 0.11));
        const basePx = Math.min(maxAllowedPx, Math.max(16, Math.round(h * p.scale * ratioScale)));
        const padX = (p.bg === 'transparent') ? 16 : 32;
        const maxW = Math.max(180, Math.round(w * 0.88) - padX);
        const bottomRatio = Math.max(0.015, Math.min(0.65, p.bottom + bottomOffset));

        box.style.bottom = `${Math.max(8, Math.round(h * bottomRatio))}px`;
        box.style.background = p.bg;
        box.style.padding = p.pad;
        box.style.borderRadius = p.radius;
        box.style.boxSizing = 'border-box';
        box.style.width = 'fit-content';
        box.style.maxWidth = '92%';
        box.style.textAlign = 'left';

        zhEl.style.fontFamily = p.font;
        zhEl.style.fontWeight = p.weight;
        zhEl.style.color = p.color;
        zhEl.style.letterSpacing = p.spacing;
        zhEl.style.whiteSpace = 'pre';
        zhEl.style.textAlign = 'left';

        const enFontStr = 'Arial, "Segoe UI", sans-serif';
        enEl.style.fontFamily = enFontStr;
        enEl.style.fontWeight = '400';
        enEl.style.color = p.enColor;
        enEl.style.whiteSpace = 'pre';
        enEl.style.textAlign = 'left';
        enEl.style.display = pureChinese ? 'none' : 'block';

        const styleBtn = document.getElementById('py-sub-style-name');
        if (styleBtn) styleBtn.textContent = p.name;
        const langBtn = document.getElementById('py-sub-lang-btn');
        if (langBtn) langBtn.textContent = pureChinese ? 'CN' : 'CN+EN';

        if (!forceRelayout || !lastShownZh) {
            zhEl.style.fontSize = `${basePx}px`;
            zhEl.style.textShadow = buildOutlineShadow(p.outline, basePx);
            return;
        }

        const wasNone = (box.style.display === 'none');
        if (wasNone) { box.style.visibility = 'hidden'; box.style.display = 'block'; }

        const zhRaw = lastShownZh.trim();
        zhEl.textContent = zhRaw;
        zhEl.style.fontSize = `${basePx}px`;
        const wZhReal = zhEl.scrollWidth;
        const minFitZhPx = Math.max(15, Math.round(basePx * 0.78));
        let finalZhPx = basePx;

        if (wZhReal <= maxW) {
            finalZhPx = basePx;
        } else if (Math.floor(basePx * (maxW / wZhReal)) >= minFitZhPx) {
            finalZhPx = fitElementIntoMaxWidth(zhEl, basePx, minFitZhPx, maxW);
        } else {
            const spacingRatio = parseFloat(p.spacing) || 0;
            const zhLines = splitBalancedTwoLines(zhRaw, basePx, maxW, true, `${p.weight} ${p.font}`, spacingRatio);
            zhEl.textContent = zhLines.join('\n');
            finalZhPx = fitElementIntoMaxWidth(zhEl, basePx, 15, maxW);
        }
        zhEl.style.textShadow = buildOutlineShadow(p.outline, finalZhPx);

        if (!pureChinese && lastShownEn) {
            const zhRenderedW = Math.max(60, zhEl.scrollWidth);
            const enRaw = lastShownEn.trim();
            const fixedEnPx = Math.max(12, Math.round(basePx * OPTIMAL_EN_ZH_RATIO));
            enEl.textContent = enRaw;
            enEl.style.fontSize = `${fixedEnPx}px`;
            const wEnReal = enEl.scrollWidth;
            let finalEnPx = fixedEnPx;
            if (wEnReal > maxW || (wEnReal > zhRenderedW * 1.35 && enRaw.length > 36)) {
                const targetWrapW = Math.min(maxW, Math.max(zhRenderedW * 1.15, wEnReal * 0.54));
                const enLines = splitBalancedTwoLines(enRaw, fixedEnPx, targetWrapW, false, enFontStr, 0);
                enEl.textContent = enLines.join('\n');
                finalEnPx = fitElementIntoMaxWidth(enEl, fixedEnPx, 12, maxW);
            }
            enEl.style.textShadow = buildOutlineShadow(p.outline === 'none' ? 'none' : 'soft', finalEnPx);
        }

        if (wasNone) { box.style.display = 'none'; box.style.visibility = 'visible'; }
    }

    function cyclePreset(delta) {
        if (!videoIsEligible || !globalEnabled) return;
        presetIdx = (presetIdx + delta + PRESETS.length) % PRESETS.length;
        localStorage.setItem('py_sub_preset_idx', String(presetIdx));
        applyFontStyle(true);
    }

    function adjustScale(delta) {
        if (!videoIsEligible || !globalEnabled) return;
        ratioScale = Math.min(1.6, Math.max(0.6, +(ratioScale + delta).toFixed(2)));
        localStorage.setItem('py_sub_ratio_scale', String(ratioScale));
        applyFontStyle(true);
    }

    function adjustBottom(delta) {
        if (!videoIsEligible || !globalEnabled) return;
        bottomOffset = Math.min(0.50, Math.max(-0.02, +(bottomOffset + delta).toFixed(2)));
        localStorage.setItem('py_sub_bottom_offset', String(bottomOffset));
        applyFontStyle(false);
    }

    function getVideoId() {
        return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
    }

    function syncCcButtonBinding() {
        const ccBtn = document.querySelector('.ytp-subtitles-button');
        if (!ccBtn || ccBtn === boundCcBtn) return;
        boundCcBtn = ccBtn;
        ccBtn.addEventListener('click', () => {
            if (!videoIsEligible || !globalEnabled || autoClickingCc || isAdPlaying()) return;
            setTimeout(() => {
                if (cues.length === 0) return;
                const pressed = ccBtn.getAttribute('aria-pressed') === 'true';
                enabled = pressed;
                const btn = document.getElementById('py-sub-toggle-btn');
                const box = document.getElementById('py-bilingual-sub-box');
                if (btn) btn.textContent = enabled ? 'Sub: ON' : 'Sub: OFF';
                if (!enabled && box) box.style.display = 'none';
                lastCueIdx = -1;
                renderCueAtCurrentTime();
            }, 60);
        });
    }

    function toggleSubEnabled() {
        if (!videoIsEligible || !globalEnabled) return;
        const ccBtn = document.querySelector('.ytp-subtitles-button');
        const btn = document.getElementById('py-sub-toggle-btn');
        const box = document.getElementById('py-bilingual-sub-box');
        if (cues.length === 0) {
            if (!isAdPlaying() && ccBtn) ccBtn.click();
            return;
        }
        enabled = !enabled;
        if (btn) btn.textContent = enabled ? 'Sub: ON' : 'Sub: OFF';
        if (ccBtn && !isAdPlaying()) {
            const pressed = ccBtn.getAttribute('aria-pressed') === 'true';
            if (pressed !== enabled) {
                autoClickingCc = true;
                ccBtn.click();
                setTimeout(() => { autoClickingCc = false; }, 100);
            }
        }
        if (!enabled && box) box.style.display = 'none';
        lastCueIdx = -1;
        renderCueAtCurrentTime();
    }

    function ensureOverlay() {
        injectStyles();
        syncCcButtonBinding();
        const player = document.getElementById('movie_player');
        if (!player) return null;

        let box = document.getElementById('py-bilingual-sub-box');
        if (!box) {
            box = document.createElement('div');
            box.id = 'py-bilingual-sub-box';
            Object.assign(box.style, {
                position: 'absolute', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
                zIndex: '60', pointerEvents: 'none', textAlign: 'left',
                lineHeight: '1.28', display: 'none', boxSizing: 'border-box',
            });
            const zhEl = document.createElement('div'); zhEl.id = 'py-sub-zh';
            const enEl = document.createElement('div'); enEl.id = 'py-sub-en'; enEl.style.marginTop = '3px';
            box.appendChild(zhEl); box.appendChild(enEl);
            player.appendChild(box);
            applyFontStyle(false);
            if (!resizeObs && typeof ResizeObserver !== 'undefined') {
                resizeObs = new ResizeObserver(() => applyFontStyle(true));
                resizeObs.observe(player);
            }
        }

        let bar = document.getElementById('py-sub-ctrl-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'py-sub-ctrl-bar';
            Object.assign(bar.style, {
                position: 'absolute', top: '14px', right: '14px', zIndex: '61',
                display: 'none', gap: '3px', alignItems: 'center',
            });
            const mkBtn = (text, title, fixedW) => {
                const b = document.createElement('button');
                b.textContent = text;
                if (title) b.title = title;
                Object.assign(b.style, {
                    padding: '4px 7px', fontSize: '12px', borderRadius: '4px',
                    border: '1px solid rgba(255,255,255,0.28)', background: 'rgba(0,0,0,0.62)',
                    color: '#fff', cursor: 'pointer', lineHeight: '1.1',
                    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    textAlign: 'center',
                });
                if (fixedW) b.style.minWidth = fixedW;
                return b;
            };
            const btn = mkBtn('Sub: Init', '\u5f00\u5173\u5b57\u5e55 (Alt+S)');
            btn.id = 'py-sub-toggle-btn';
            btn.onclick = (e) => { e.stopPropagation(); toggleSubEnabled(); };

            const btnPosUp = mkBtn('\u2191', '\u5b57\u5e55\u4e0a\u79fb (Alt+Up)', '24px');
            btnPosUp.onclick = (e) => { e.stopPropagation(); adjustBottom(0.02); };

            const btnPosDown = mkBtn('\u2193', '\u5b57\u5e55\u4e0b\u79fb (Alt+Down)', '24px');
            btnPosDown.onclick = (e) => { e.stopPropagation(); adjustBottom(-0.02); };

            const btnStyleName = mkBtn(PRESETS[presetIdx].name, '\u5207\u6362\u5b57\u5e55\u6837\u5f0f (Alt+P)');
            btnStyleName.id = 'py-sub-style-name';
            btnStyleName.onclick = (e) => { e.stopPropagation(); cyclePreset(1); };

            const btnMinus = mkBtn('A-', '\u7f29\u5c0f\u5b57\u5e55 (Alt+[)');
            btnMinus.onclick = (e) => { e.stopPropagation(); adjustScale(-0.1); };
            const btnPlus = mkBtn('A+', '\u653e\u5927\u5b57\u5e55 (Alt+])');
            btnPlus.onclick = (e) => { e.stopPropagation(); adjustScale(0.1); };
            const btnLang = mkBtn(pureChinese ? 'CN' : 'CN+EN', '\u7eaf\u4e2d\u6587/\u53cc\u8bed\u5207\u6362 (Alt+T)');
            btnLang.id = 'py-sub-lang-btn';
            btnLang.onclick = (e) => {
                e.stopPropagation();
                pureChinese = !pureChinese;
                localStorage.setItem('py_sub_pure_zh', pureChinese ? '1' : '0');
                btnLang.textContent = pureChinese ? 'CN' : 'CN+EN';
                applyFontStyle(true);
            };
            bar.appendChild(btn); bar.appendChild(btnPosUp); bar.appendChild(btnPosDown);
            bar.appendChild(btnStyleName); bar.appendChild(btnMinus); bar.appendChild(btnPlus); bar.appendChild(btnLang);
            player.appendChild(bar);
        }
        return { box, btn: document.getElementById('py-sub-toggle-btn') };
    }

    function findCueIndex(ms) {
        let lo = 0, hi = cues.length - 1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (ms < cues[mid].start_ms) hi = mid - 1;
            else if (ms > cues[mid].end_ms) lo = mid + 1;
            else return mid;
        }
        return -1;
    }

    function renderCueAtCurrentTime() {
        const box = document.getElementById('py-bilingual-sub-box');
        if (!box) return;
        if (!globalEnabled || !videoIsEligible || !enabled || cues.length === 0 || isAdPlaying()) {
            if (box.style.display !== 'none') {
                box.style.display = 'none'; lastCueIdx = -1; lastShownZh = ''; lastShownEn = '';
            }
            return;
        }
        const video = boundVideo || document.querySelector('video.html5-main-video');
        if (!video) return;
        const idx = findCueIndex(video.currentTime * 1000);
        if (idx === -1) {
            if (lastCueIdx !== -1) { box.style.display = 'none'; lastCueIdx = -1; lastShownZh = ''; lastShownEn = ''; }
            return;
        }
        const rawZh = cues[idx].zh || cues[idx].en || '';
        const rawEn = cues[idx].en || '';
        if (idx === lastCueIdx && rawZh === lastShownZh && rawEn === lastShownEn) return;
        lastCueIdx = idx; lastShownZh = rawZh; lastShownEn = rawEn;
        applyFontStyle(true);
        box.style.display = 'block';
    }

    function bindVideoEvents() {
        const video = document.querySelector('video.html5-main-video');
        if (!video || video === boundVideo) return;
        if (boundVideo) {
            boundVideo.removeEventListener('timeupdate', renderCueAtCurrentTime);
            boundVideo.removeEventListener('seeked', renderCueAtCurrentTime);
        }
        boundVideo = video;
        video.addEventListener('timeupdate', renderCueAtCurrentTime);
        video.addEventListener('seeked', renderCueAtCurrentTime);
    }

    function closeKeepalive() {
        if (keepalivePort) {
            try { keepalivePort.disconnect(); } catch (e) {}
            keepalivePort = null;
        }
    }

    function openKeepalive(vid) {
        closeKeepalive();
        try {
            keepalivePort = chrome.runtime.connect({ name: `ytcc_${vid}` });
            keepalivePort.onMessage.addListener((msg) => {
                if (msg && msg.type === 'PROGRESS' && msg.payload) {
                    applyServerPayload(vid, msg.payload);
                }
            });
        } catch (e) {}
    }

    function applyServerPayload(vid, data) {
        if (vid !== currentVid || !videoIsEligible) return;
        cues = data.cues || [];
        const ui = ensureOverlay();
        if (data.status === 'done') {
            doneVids[vid] = true;
            closeKeepalive();
            if (ui) ui.btn.textContent = enabled ? 'Sub: ON' : 'Sub: OFF';
        } else {
            if (ui) ui.btn.textContent = enabled ? `Sub: ${data.done || 0}/${data.total || cues.length}` : 'Sub: OFF';
        }
        bindVideoEvents();
        renderCueAtCurrentTime();
    }

    async function sendRawSubToBg(vid, rawSub) {
        if (!vid || !rawSub || !videoIsEligible || !globalEnabled || doneVids[vid] || sendingVids[vid]) return;
        sendingVids[vid] = true;
        const ui = ensureOverlay();
        if (ui && vid === currentVid) ui.btn.textContent = 'Sub: Starting...';
        openKeepalive(vid);
        try {
            const video = document.querySelector('video.html5-main-video');
            const curMs = (video && !isAdPlaying()) ? Math.round(video.currentTime * 1000) : 0;
            const compactSub = compactSubtitlePayload(rawSub);
            const resp = await chrome.runtime.sendMessage({ type: 'START_SUBS', vid, rawSub: compactSub, currentMs: curMs });
            if (vid !== currentVid) return;
            if (!resp || !resp.ok || !resp.data) {
                if (ui) ui.btn.textContent = 'Sub: Failed';
                chrome.runtime.sendMessage({ type: 'REPORT_FAILURE', vid, reason: (resp && resp.error) || 'Empty response from background' }).catch(() => {});
                closeKeepalive();
                return;
            }
            applyServerPayload(vid, resp.data);
        } catch (err) {
            if (vid === currentVid && ui) ui.btn.textContent = 'Sub: Error';
            chrome.runtime.sendMessage({ type: 'REPORT_FAILURE', vid, reason: (err && err.message) || 'sendRawSubToBg exception' }).catch(() => {});
            closeKeepalive();
        } finally {
            sendingVids[vid] = false;
        }
    }

    function requestPlayerTracks(vid) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => { delete pendingPlayerResolvers[vid]; resolve(null); }, 1200);
            pendingPlayerResolvers[vid] = (tracks) => { clearTimeout(timer); resolve(tracks); };
            window.postMessage({ source: 'YTCC_FIXER_95_CONTENT', type: 'REQ_PLAYER', vid }, '*');
        });
    }

    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.source !== 'YTCC_FIXER_95_HOOK') return;
        if (e.data.type === 'PLAYER_RESP') {
            const fn = pendingPlayerResolvers[e.data.vid];
            if (fn) { delete pendingPlayerResolvers[e.data.vid]; fn(e.data.tracks); }
        } else if (e.data.type === 'TIMEDTEXT') {
            if (isAdPlaying()) return;
            try {
                const u = new URL(e.data.url);
                const urlVid = u.searchParams.get('v');
                const pageVid = getVideoId();
                if (urlVid && pageVid && urlVid !== pageVid) return;
                const vid = urlVid || pageVid;
                if (!vid) return;
                capturedSubs[vid] = e.data.text;
                if (vid === currentVid && videoIsEligible && globalEnabled && !doneVids[vid]) {
                    sendRawSubToBg(vid, e.data.text);
                }
            } catch (err) {}
        }
    });

    async function resolvePlayerEligibility(vid) {
        for (let i = 0; i < 6; i++) {
            const tracks = await requestPlayerTracks(vid);
            if (Array.isArray(tracks) && tracks.length > 0) {
                return SubtitleCore.inspectVideoTrackEligibility(tracks);
            }
            await new Promise(r => setTimeout(r, 400));
        }
        return { eligible: false, track: null };
    }

    async function fetchTrackDirect(track) {
        if (!track || !track.baseUrl) return null;
        const u = new URL(track.baseUrl);
        u.searchParams.set('fmt', 'json3'); u.searchParams.delete('tlang');
        const resp = await fetch(u.toString(), { credentials: 'include' });
        if (!resp.ok) return null;
        const text = await resp.text();
        return (text && text.trim().length > 20) ? text : null;
    }

    async function loadSubtitlesForCurrentVideo(retryCount = 0) {
        const vid = getVideoId();
        if (!vid) { videoIsEligible = false; setFixerActive(false); closeKeepalive(); return; }
        if (!document.getElementById('movie_player')) {
            if (retryCount < 8) setTimeout(() => loadSubtitlesForCurrentVideo(retryCount + 1), 500);
            return;
        }
        if (vid === currentVid) return;
        currentVid = vid; videoIsEligible = false; cues = []; lastCueIdx = -1; lastShownZh = ''; lastShownEn = '';
        closeKeepalive();

        const st = await chrome.storage.local.get(['ccfixer_enabled']);
        globalEnabled = st.ccfixer_enabled !== false;

        const ui = ensureOverlay();
        setFixerActive(false);

        const info = await resolvePlayerEligibility(vid);
        if (vid !== currentVid) return;
        if (!info.eligible) {
            videoIsEligible = false;
            setFixerActive(false);
            return;
        }

        videoIsEligible = true;
        setFixerActive(true);
        bindVideoEvents();
        if (!globalEnabled) return;
        if (ui) { ui.box.style.display = 'none'; ui.btn.textContent = 'Sub: Checking...'; }

        try {
            chrome.runtime.sendMessage({ type: 'PING', vid }).catch(() => {});
            const cResp = await chrome.runtime.sendMessage({ type: 'CHECK_CACHE', vid });
            if (vid !== currentVid) return;
            if (cResp && cResp.ok && cResp.data) {
                applyServerPayload(vid, cResp.data);
                return;
            }
            if (capturedSubs[vid]) { await sendRawSubToBg(vid, capturedSubs[vid]); return; }
            const directRaw = await fetchTrackDirect(info.track);
            if (vid !== currentVid || doneVids[vid]) return;
            if (directRaw) {
                await sendRawSubToBg(vid, directRaw);
            } else if (!isAdPlaying()) {
                const ccBtn = document.querySelector('.ytp-subtitles-button');
                if (ccBtn && ccBtn.getAttribute('aria-pressed') === 'false') {
                    autoClickingCc = true;
                    ccBtn.click();
                    setTimeout(() => { autoClickingCc = false; }, 100);
                    if (ui) ui.btn.textContent = 'Sub: Fetching...';
                } else if (ui) {
                    ui.btn.textContent = 'Sub: Turn ON CC';
                }
            }
        } catch (err) {
            if (vid === currentVid && ui) ui.btn.textContent = 'Sub: Error';
            chrome.runtime.sendMessage({ type: 'REPORT_FAILURE', vid, reason: (err && err.message) || 'loadSubtitles exception' }).catch(() => {});
        }
    }

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
            if (!msg || !msg.type) return;
            if (msg.type === 'GET_SUB_PREFS') {
                sendResponse({
                    ok: true,
                    eligible: videoIsEligible,
                    pureChinese,
                    presetIdx,
                    presetName: PRESETS[presetIdx].name,
                    ratioScale
                });
                return true;
            }
            if (msg.type === 'SET_SUB_PREFS') {
                if (typeof msg.pureChinese === 'boolean') {
                    pureChinese = msg.pureChinese;
                    localStorage.setItem('py_sub_pure_zh', pureChinese ? '1' : '0');
                }
                if (typeof msg.presetDelta === 'number') {
                    presetIdx = (presetIdx + msg.presetDelta + PRESETS.length) % PRESETS.length;
                    localStorage.setItem('py_sub_preset_idx', String(presetIdx));
                }
                if (typeof msg.scaleDelta === 'number') {
                    ratioScale = Math.min(1.6, Math.max(0.6, +(ratioScale + msg.scaleDelta).toFixed(2)));
                    localStorage.setItem('py_sub_ratio_scale', String(ratioScale));
                }
                applyFontStyle(true);
                sendResponse({
                    ok: true,
                    eligible: videoIsEligible,
                    pureChinese,
                    presetIdx,
                    presetName: PRESETS[presetIdx].name,
                    ratioScale
                });
                return true;
            }
        });
    }

    chrome.storage.onChanged.addListener((changes) => {
        if (changes.ccfixer_enabled) {
            globalEnabled = changes.ccfixer_enabled.newValue !== false;
            setFixerActive(videoIsEligible);
            if (globalEnabled && videoIsEligible && cues.length === 0) {
                const vid = currentVid; currentVid = null;
                if (vid) loadSubtitlesForCurrentVideo(0);
            } else {
                renderCueAtCurrentTime();
            }
        }
    });

    window.addEventListener('keydown', (e) => {
        if (!globalEnabled || !videoIsEligible || !e.altKey || e.ctrlKey || e.metaKey) return;
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        const k = e.key.toLowerCase();
        if (k === 's') { e.preventDefault(); toggleSubEnabled(); }
        else if (k === 'p') { e.preventDefault(); cyclePreset(1); }
        else if (k === '[') { e.preventDefault(); adjustScale(-0.1); }
        else if (k === ']') { e.preventDefault(); adjustScale(0.1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); adjustBottom(0.02); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); adjustBottom(-0.02); }
        else if (k === 't') {
            e.preventDefault();
            const lb = document.getElementById('py-sub-lang-btn');
            if (lb) lb.click();
        }
    });

    window.addEventListener('yt-navigate-finish', () => setTimeout(() => loadSubtitlesForCurrentVideo(0), 350));
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(() => loadSubtitlesForCurrentVideo(0), 600));
    } else {
        setTimeout(() => loadSubtitlesForCurrentVideo(0), 600);
    }
})();
