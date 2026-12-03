(function () {
    'use strict';
    if (window.__ytccFixer95Hooked) return;
    window.__ytccFixer95Hooked = true;

    function postHook(type, payload) {
        try {
            window.postMessage(Object.assign({ source: 'YTCC_FIXER_95_HOOK', type }, payload), '*');
        } catch (e) {}
    }

    function maybeEmitTimedtext(urlStr, text) {
        if (!urlStr || !text || text.trim().length < 20) return;
        if (!urlStr.includes('/api/timedtext') || urlStr.includes('tlang=')) return;
        try {
            const u = new URL(urlStr, location.origin);
            const lang = (u.searchParams.get('lang') || '').toLowerCase();
            if (!/^en(-|$)/i.test(lang)) return;
            postHook('TIMEDTEXT', { url: u.toString(), text });
        } catch (e) {}
    }

    const origFetch = window.fetch;
    window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        const resp = await origFetch.apply(this, arguments);
        if (url && url.includes('/api/timedtext') && !url.includes('tlang=')) {
            try { resp.clone().text().then(t => maybeEmitTimedtext(url, t)).catch(() => {}); } catch (e) {}
        }
        return resp;
    };

    const origOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = function (method, url) {
        this._ytccUrl = typeof url === 'string' ? url : (url ? String(url) : '');
        return origOpen.apply(this, arguments);
    };
    const origSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.send = function () {
        if (this._ytccUrl && this._ytccUrl.includes('/api/timedtext') && !this._ytccUrl.includes('tlang=')) {
            this.addEventListener('load', function () {
                try {
                    const rt = this.responseType;
                    let text = '';
                    if (rt === '' || rt === 'text') text = this.responseText || '';
                    else if (rt === 'json' && this.response) text = JSON.stringify(this.response);
                    else if (rt === 'arraybuffer' && this.response) text = new TextDecoder('utf-8').decode(new Uint8Array(this.response));
                    maybeEmitTimedtext(this._ytccUrl, text);
                } catch (e) {}
            });
        }
        return origSend.apply(this, arguments);
    };

    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.source !== 'YTCC_FIXER_95_CONTENT') return;
        if (e.data.type === 'REQ_PLAYER') {
            const vid = e.data.vid;
            let tracks = null;
            const mp = document.getElementById('movie_player');
            const pr1 = (mp && typeof mp.getPlayerResponse === 'function') ? mp.getPlayerResponse() : null;
            if (pr1 && pr1.videoDetails && pr1.videoDetails.videoId === vid) {
                tracks = pr1.captions && pr1.captions.playerCaptionsTracklistRenderer ? pr1.captions.playerCaptionsTracklistRenderer.captionTracks : [];
            } else if (window.ytInitialPlayerResponse && window.ytInitialPlayerResponse.videoDetails && window.ytInitialPlayerResponse.videoDetails.videoId === vid) {
                const pr2 = window.ytInitialPlayerResponse;
                tracks = pr2.captions && pr2.captions.playerCaptionsTracklistRenderer ? pr2.captions.playerCaptionsTracklistRenderer.captionTracks : [];
            }
            postHook('PLAYER_RESP', { vid, tracks });
        }
    });
})();
