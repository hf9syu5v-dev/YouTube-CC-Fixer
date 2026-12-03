(function (root) {
    'use strict';

    const SOUND_TAG_RE = /[\[\(]\s*(?:music|applause|laughter|cheering|sighs?|gasps?|groans?|silence|inaudible|foreign|singing|beeps?|bell|clapping|background\s+noise|sound|audio)\s*[\]\)]/gi;
    const ABBREV_RE = /^(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K|a\.m|p\.m)\.$/i;
    const CONJ_BREAK_WORDS = new Set([
        'and', 'but', 'so', 'because', 'when', 'while', 'where', 'which', 'who',
        'that', 'although', 'though', 'before', 'after', 'if', 'since', 'until', 'unless'
    ]);

    function decodeHtmlEntities(s) {
        return String(s || '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;|&apos;/g, "'")
            .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
            .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    }

    function cleanText(text) {
        let s = decodeHtmlEntities(text);
        s = s.replace(/<[^>]+>/g, '');
        s = s.replace(SOUND_TAG_RE, '');
        s = s.replace(/[\u266a\u266b]+/g, '');
        s = s.replace(/(?:^|(?<=[.!?\s]))>>+\s*/g, '');
        return s.replace(/\s+/g, ' ').trim();
    }

    function joinTokens(tokens) {
        const out = [];
        for (const t of tokens) {
            if (!t) continue;
            if (out.length === 0) out.push(t);
            else if (',.!?;:)]}'.includes(t[0])) out.push(t);
            else out.push(' ' + t);
        }
        return out.join('').trim();
    }

    function endsSentence(tok) {
        const stripped = (tok || '').replace(/["'\u201d\u2019)\]]+$/g, '');
        if (!stripped) return false;
        const last = stripped[stripped.length - 1];
        if (last !== '.' && last !== '?' && last !== '!') return false;
        if (ABBREV_RE.test(stripped) || /^\d+\.\d*$/.test(stripped)) return false;
        return true;
    }

    function endsClause(tok) {
        const stripped = (tok || '').replace(/["'\u201d\u2019)\]]+$/g, '');
        if (!stripped) return false;
        const last = stripped[stripped.length - 1];
        return last === ',' || last === ';' || last === ':';
    }

    function fixOverlaps(cues) {
        for (let i = 0; i < cues.length - 1; i++) {
            if (cues[i].end_ms > cues[i + 1].start_ms) {
                cues[i].end_ms = cues[i + 1].start_ms;
            }
        }
        return cues.filter(c => c.end_ms > c.start_ms);
    }

    function resegmentWords(words) {
        if (!words || words.length === 0) return [];
        const maxChars = 58, maxWords = 11, pauseBreakMs = 700;
        const cues = [];
        let cur = [];

        function flush(chunk) {
            if (!chunk || chunk.length === 0) return;
            const txt = joinTokens(chunk.map(w => w.text));
            if (!txt) return;
            const st = chunk[0].start_ms;
            const ed = Math.max(st + 400, chunk[chunk.length - 1].end_ms);
            cues.push({ start_ms: st, end_ms: ed, en: txt, zh: '' });
        }

        let i = 0;
        while (i < words.length) {
            const w = words[i];
            if (cur.length >= 2 && (w.start_ms - cur[cur.length - 1].end_ms) >= pauseBreakMs) {
                flush(cur);
                cur = [];
            }
            cur.push(w);
            const curTxt = joinTokens(cur.map(x => x.text));

            if (endsSentence(w.text)) {
                flush(cur);
                cur = [];
                i++;
                continue;
            }

            if (curTxt.length >= maxChars || cur.length >= maxWords) {
                const nearEnd = (i + 1 < words.length && endsSentence(words[i + 1].text)) ||
                                (i + 2 < words.length && endsSentence(words[i + 2].text));
                if (nearEnd && curTxt.length <= maxChars + 18) {
                    i++;
                    continue;
                }

                let bestSplit = cur.length - 1;
                let bestScore = -1;
                for (let k = 3; k < cur.length - 1; k++) {
                    let score = 0;
                    if (endsClause(cur[k].text)) score += 100;
                    const gapK = cur[k + 1].start_ms - cur[k].end_ms;
                    if (gapK >= 200) score += Math.min(80, Math.floor(gapK / 5));
                    const nextWord = cur[k + 1].text.toLowerCase().replace(/^["']|["']$/g, '');
                    if (CONJ_BREAK_WORDS.has(nextWord)) score += 40;
                    if (score > bestScore) {
                        bestScore = score;
                        bestSplit = k;
                    }
                }
                flush(cur.slice(0, bestSplit + 1));
                cur = cur.slice(bestSplit + 1);
            }
            i++;
        }
        flush(cur);
        return fixOverlaps(cues);
    }

    function parseJson3(raw) {
        const obj = JSON.parse(raw);
        const rawEvents = Array.isArray(obj.events) ? obj.events : [];
        const nonEmpty = [];
        for (const ev of rawEvents) {
            if (!ev.segs || ev.tStartMs === undefined) continue;
            if (!cleanText(ev.segs.map(s => s.utf8 || '').join(''))) continue;
            nonEmpty.push(ev);
        }

        const words = [];
        for (let idx = 0; idx < nonEmpty.length; idx++) {
            const ev = nonEmpty[idx];
            const baseSt = parseInt(ev.tStartMs, 10) || 0;
            const dur = parseInt(ev.dDurationMs || 0, 10) || 0;
            const nextSt = (idx + 1 < nonEmpty.length)
                ? (parseInt(nonEmpty[idx + 1].tStartMs, 10) || 0)
                : (baseSt + (dur > 0 ? dur : 3000));
            const evEnd = Math.min(baseSt + (dur > 0 ? dur : 3000), Math.max(baseSt + 300, nextSt));

            const segs = ev.segs;
            const hasOffsets = segs.some(s => (parseInt(s.tOffsetMs || 0, 10) || 0) > 0);
            if (hasOffsets) {
                const evWords = [];
                for (const s of segs) {
                    const tOff = parseInt(s.tOffsetMs || 0, 10) || 0;
                    const cleaned = cleanText(s.utf8 || '');
                    if (!cleaned) continue;
                    const parts = cleaned.includes(' ') ? cleaned.split(' ') : [cleaned];
                    const wSt = baseSt + tOff;
                    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
                        if (parts[pIdx]) evWords.push({ text: parts[pIdx], start_ms: wSt + pIdx * 180 });
                    }
                }
                for (let wi = 0; wi < evWords.length; wi++) {
                    evWords[wi].end_ms = (wi + 1 < evWords.length)
                        ? Math.max(evWords[wi].start_ms + 80, evWords[wi + 1].start_ms)
                        : Math.max(evWords[wi].start_ms + 250, evEnd);
                }
                for (const w of evWords) words.push(w);
            } else {
                const rawText = cleanText(segs.map(s => s.utf8 || '').join(''));
                if (!rawText) continue;
                const parts = rawText.includes(' ') ? rawText.split(' ') : [rawText];
                const totalChars = Math.max(1, parts.reduce((a, b) => a + b.length, 0));
                const span = Math.max(300, evEnd - baseSt);
                let acc = 0;
                for (const p of parts) {
                    const wSt = baseSt + Math.floor(span * acc / totalChars);
                    acc += p.length;
                    const wEd = baseSt + Math.floor(span * acc / totalChars);
                    words.push({ text: p, start_ms: wSt, end_ms: Math.max(wSt + 120, wEd) });
                }
            }
        }
        return resegmentWords(words);
    }

    function parseTimedtextXml(raw) {
        const words = [];
        const tagRe = /<(p|text)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
        let m;
        while ((m = tagRe.exec(raw)) !== null) {
            const attrs = m[2];
            const inner = cleanText(m[3]);
            if (!inner) continue;
            let baseSt = 0, dur = 3000;
            const tMatch = /\bt="(\d+)"/i.exec(attrs);
            const dMatch = /\bd="(\d+)"/i.exec(attrs);
            const sMatch = /\bstart="([\d.]+)"/i.exec(attrs);
            const durMatch = /\bdur="([\d.]+)"/i.exec(attrs);
            if (tMatch) {
                baseSt = parseInt(tMatch[1], 10);
                if (dMatch) dur = parseInt(dMatch[1], 10) || 3000;
            } else if (sMatch) {
                baseSt = Math.round(parseFloat(sMatch[1]) * 1000);
                if (durMatch) dur = Math.round(parseFloat(durMatch[1]) * 1000) || 3000;
            } else {
                continue;
            }
            const parts = inner.includes(' ') ? inner.split(' ') : [inner];
            const totalChars = Math.max(1, parts.reduce((a, b) => a + b.length, 0));
            const span = Math.max(300, dur);
            let acc = 0;
            for (const p of parts) {
                const wSt = baseSt + Math.floor(span * acc / totalChars);
                acc += p.length;
                const wEd = baseSt + Math.floor(span * acc / totalChars);
                words.push({ text: p, start_ms: wSt, end_ms: Math.max(wSt + 120, wEd) });
            }
        }
        return resegmentWords(words);
    }

    function vttTsToMs(ts) {
        const p = ts.trim().split(':');
        const [h, m, s] = (p.length === 3) ? p : ['0', p[0], p[1]];
        const [sec, ms] = s.split('.');
        return (parseInt(h, 10) * 3600 + parseInt(m, 10) * 60 + parseInt(sec, 10)) * 1000 +
               parseInt((ms + '000').slice(0, 3), 10);
    }

    function parseVtt(raw) {
        const tsPat = /((?:\d{2}:)?\d{2}:\d{2}\.\d{3})\s*-->\s*((?:\d{2}:)?\d{2}:\d{2}\.\d{3})/;
        const cues = [], seen = [];
        for (const block of raw.trim().split(/\r?\n\s*\r?\n/)) {
            const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            let tsIdx = -1, st = 0, ed = 0;
            for (let idx = 0; idx < lines.length; idx++) {
                const m = tsPat.exec(lines[idx]);
                if (m) { tsIdx = idx; st = vttTsToMs(m[1]); ed = vttTsToMs(m[2]); break; }
            }
            if (tsIdx === -1) continue;
            const body = lines.slice(tsIdx + 1).map(cleanText).filter(Boolean);
            if (!body.length) continue;
            const dedup = body.filter(l => !(seen.length && l === seen[seen.length - 1]) && !seen.slice(-3).includes(l));
            const text = dedup.join(' ').trim();
            if (!text) continue;
            if (cues.length && text.startsWith(cues[cues.length - 1].en) && text.length > cues[cues.length - 1].en.length &&
                st - cues[cues.length - 1].start_ms < 2000 && cues[cues.length - 1].en.length < 60) {
                cues[cues.length - 1].en = text;
                cues[cues.length - 1].end_ms = Math.max(cues[cues.length - 1].end_ms, ed);
                seen.push(text);
                continue;
            }
            if (cues.length && text === cues[cues.length - 1].en) {
                cues[cues.length - 1].end_ms = Math.max(cues[cues.length - 1].end_ms, ed);
                continue;
            }
            cues.push({ start_ms: st, end_ms: ed, en: text, zh: '' });
            for (const b of body) seen.push(b);
        }
        return fixOverlaps(cues);
    }

    function parseAnySubtitle(raw) {
        const s = (raw || '').trimStart();
        if (s.startsWith('{')) return parseJson3(raw);
        if (s.startsWith('<')) return parseTimedtextXml(raw);
        return parseVtt(raw);
    }

    function inspectVideoTrackEligibility(tracks) {
        if (!Array.isArray(tracks) || tracks.length === 0) return { eligible: false, track: null };
        const hasChineseAsr = tracks.some(t => /^zh/i.test(t.languageCode || '') && (t.kind === 'asr' || /^a\.zh/i.test(t.vssId || '')));
        const hasEnglishAsrOrOrig = tracks.some(t => /^en(-|$)/i.test(t.languageCode || '') && (t.kind === 'asr' || /^a\.en/i.test(t.vssId || '')));
        const hasChineseManual = tracks.some(t => /^zh/i.test(t.languageCode || '') && t.kind !== 'asr');
        if (hasChineseAsr) return { eligible: false, track: null };
        if (hasChineseManual && !hasEnglishAsrOrOrig) return { eligible: false, track: null };

        const enTracks = tracks.filter(t => /^en(-|$)/i.test(t.languageCode || ''));
        if (enTracks.length === 0) return { eligible: false, track: null };
        const bestEn = enTracks.find(t => t.kind !== 'asr') || enTracks[0];
        return { eligible: true, track: bestEn };
    }

    function parseGoogleTranslateJson(data) {
        if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0])) {
            return data[0].filter(it => Array.isArray(it) && typeof it[0] === 'string').map(it => it[0]).join('');
        }
        if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'string') {
            return data.join('');
        }
        throw new Error('Unexpected Google Translate response');
    }

    function msToSrtTs(ms) {
        const h = Math.floor(ms / 3600000); ms %= 3600000;
        const m = Math.floor(ms / 60000); ms %= 60000;
        const s = Math.floor(ms / 1000); ms %= 1000;
        const p2 = n => String(n).padStart(2, '0');
        const p3 = n => String(n).padStart(3, '0');
        return `${p2(h)}:${p2(m)}:${p2(s)},${p3(ms)}`;
    }

    function cuesToSrt(cues) {
        return cues.map((c, i) => {
            const zh = (c.zh || '').trim();
            const en = (c.en || '').trim();
            return `${i + 1}\r\n${msToSrtTs(c.start_ms)} --> ${msToSrtTs(c.end_ms)}\r\n${zh ? zh + '\r\n' + en : en}`;
        }).join('\r\n\r\n') + '\r\n';
    }

    const SubtitleCore = {
        cleanText, parseJson3, parseTimedtextXml, parseVtt, parseAnySubtitle,
        inspectVideoTrackEligibility, parseGoogleTranslateJson, cuesToSrt, msToSrtTs
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = SubtitleCore;
    else root.SubtitleCore = SubtitleCore;
})(typeof globalThis !== 'undefined' ? globalThis : self);
