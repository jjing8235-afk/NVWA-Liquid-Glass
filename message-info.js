// Display only. Leave chat history and swipe metadata owned by the host.
const rowSelector = '.mes[mesid]:not(.smallSysMes, [is_system="true"], [data-nvwa-style="author"])';
const seconds = ms => (ms / 1000).toFixed(2).replace(/0$/, '') + 's';
const validCount = n => Number.isSafeInteger(n) && n > 0;

export function replyInfo(message, settings, cached = {}) {
    const parts = [];
    if (!message || message.is_user || message.is_system) return parts;
    const recorded = message.extra?.time_to_first_token;
    const first = recorded ?? cached.wait;
    if (Number.isFinite(first) && first >= 0) {
        if (settings.showFirstToken) parts.push('首字 ' + (recorded == null ? '≈' : '') + seconds(first));
        if (settings.showOutputTime && message.gen_started && message.gen_finished) {
            const start = +new Date(message.gen_started), end = +new Date(message.gen_finished);
            // ST creates the stream after preparing the request. For historical
            // messages without that timestamp, total minus TTFT is approximate.
            const exact = !cached.estimated && Number.isFinite(cached.firstAt) && cached.firstAt >= start && cached.firstAt <= end;
            const duration = end - (exact || cached.estimated ? cached.firstAt : start + first);
            if (Number.isFinite(duration) && duration >= 0) parts.push('输出 ' + (exact ? '' : '≈') + seconds(duration));
        }
    }
    const tokens = message.extra?.token_count;
    if (settings.showReplyTokens) {
        if (validCount(tokens)) parts.push(tokens + ' tk');
        else if (validCount(cached.tokens)) parts.push('≈' + cached.tokens + ' tk');
    }
    return parts;
}

export function createMessageInfo(chat, settings, context) {
    const cache = new WeakMap();
    const pending = new Set();
    let active = false, frame = 0, lastStream, started;
    const snapshot = m => {
        const old = cache.get(m);
        if (old && old.swipe === m.swipe_id && old.end === m.gen_finished && old.text === m.mes && old.reasoning === m.extra?.reasoning) return old;
        const next = { swipe: m.swipe_id, end: m.gen_finished, text: m.mes, reasoning: m.extra?.reasoning };
        cache.set(m, next);
        return next;
    };
    function render(row, messages) {
        if (!row.isConnected || !row.matches(rowSelector)) return;
        const header = row.querySelector(':scope > .mes_block > .ch_name > .flex1');
        if (!header) return;
        const id = row.getAttribute('mesid');
        const message = messages[Number(id)];
        const parts = [];
        if (/^\d+$/.test(id)) {
            if (settings.floorMode === 'avatar') parts.push('#' + id);
            if (message && row.getAttribute('is_user') !== 'true') parts.push(...replyInfo(message, settings, cache.has(message) ? snapshot(message) : undefined));
        }
        let info = header.querySelector(':scope > .ilg-message-info');
        if (!parts.length) { info?.remove(); return; }
        const label = parts.join(' · ');
        if (info?.getAttribute('aria-label') === label) return;
        if (!info) {
            info = document.createElement('span');
            info.className = 'ilg-message-info';
            header.append(info);
        }
        info.setAttribute('aria-label', label);
        info.replaceChildren(...parts.map(value => {
            const tag = document.createElement('span');
            tag.textContent = value;
            if (value.startsWith('#')) tag.className = 'ilg-floor-number';
            if (value.endsWith(' tk')) tag.className = 'ilg-reply-tokens';
            return tag;
        }));
    }
    function queue(row) {
        if (!active || !row) return;
        pending.add(row);
        if (!frame) frame = requestAnimationFrame(() => {
            frame = 0;
            const messages = context().chat || [];
            for (const item of pending) render(item, messages);
            pending.clear();
        });
    }
    function refresh() {
        if (active) chat.querySelectorAll(':scope > ' + rowSelector).forEach(queue);
    }
    function update(id) {
        if (active && /^\d+$/.test(String(id))) queue(chat.querySelector(':scope > .mes[mesid="' + id + '"]'));
    }
    const ids = new MutationObserver(records => records.forEach(r => queue(r.target)));
    const observer = new MutationObserver(records => {
        for (const r of records) {
            for (const node of r.addedNodes) if (node.nodeType === 1 && node.matches(rowSelector)) queue(node);
        }
    });
    const { eventSource, eventTypes } = context();
    const listen = (name, fn) => { if (eventTypes[name]) eventSource.on(eventTypes[name], fn); };
    for (const name of ['MESSAGE_SWIPED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED', 'USER_MESSAGE_RENDERED']) listen(name, update);
    listen('CHAT_CHANGED', () => { lastStream = started = null; refresh(); });
    // Capture a single timestamp per stream. Never repaint on each token.
    listen('STREAM_TOKEN_RECEIVED', () => {
        if (!active || (!settings.showFirstToken && !settings.showOutputTime) || lastStream) return;
        const stream = context().streamingProcessor;
        const start = stream?.timeStarted ? +new Date(stream.timeStarted) : started;
        if (!Number.isFinite(start)) return;
        const measured = stream?.createdAt && Number.isFinite(stream.timeToFirstToken);
        const firstAt = measured ? +new Date(stream.createdAt) + stream.timeToFirstToken : Date.now();
        lastStream = { id: stream?.messageId, start, firstAt, estimated: !measured };
    });
    listen('GENERATION_STARTED', () => { lastStream = null; started = Date.now(); });
    listen('CHARACTER_MESSAGE_RENDERED', id => {
        if (!active) return;
        update(id);
        const host = context(), message = host.chat?.[id];
        if (!message?.gen_finished || message.is_user || message.is_system) return;
        const entry = snapshot(message);
        const start = +new Date(message.gen_started);
        if (lastStream && (lastStream.id == null || Number(id) === Number(lastStream.id))
            && Math.abs(lastStream.start - start) < 1000 && lastStream.firstAt >= start && lastStream.firstAt <= +new Date(message.gen_finished)) {
            entry.firstAt = lastStream.firstAt;
            entry.estimated = lastStream.estimated;
            entry.wait = lastStream.firstAt - start;
        }
        lastStream = started = null;
        // Count only the just-completed reply. Never send the history for a recount.
        if (!settings.showReplyTokens || validCount(message.extra?.token_count) || entry.counting || entry.tokens || !host.getTokenCountAsync) return;
        entry.counting = true;
        const text = (message.extra?.reasoning || '') + (message.mes || '');
        Promise.resolve().then(() => host.getTokenCountAsync(text, 0)).then(tokens => {
            if (validCount(tokens) && context().chat?.[id] === message && snapshot(message) === entry) {
                entry.tokens = tokens;
                update(id);
            }
        }).catch(() => { /* Tokenizer unavailable. Never substitute a character count. */ })
            .finally(() => { entry.counting = false; });
    });
    return function sync() {
        const enabled = settings.enabled && (settings.floorMode === 'avatar' || settings.showFirstToken || settings.showOutputTime || settings.showReplyTokens);
        if (!enabled && !active) return;
        if (enabled && !active) {
            observer.observe(chat, {childList:true});
            ids.observe(chat, {subtree:true, attributes:true, attributeFilter:['mesid']});
        }
        active = !!enabled;
        if (active) refresh();
        else {
            ids.disconnect();
            observer.disconnect();
            cancelAnimationFrame(frame); frame = 0;
            pending.clear(); lastStream = null;
            chat.querySelectorAll('.ilg-message-info').forEach(el => el.remove());
        }
    };
}
