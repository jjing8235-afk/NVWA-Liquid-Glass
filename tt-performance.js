// TT / 安卓输入性能协调。它只安排扩展自己的低优先级工作，不修改宿主调度器或输入事件。
const hostReady = () => globalThis.__TAURITAVERN__?.ready ?? globalThis.__TAURITAVERN_MAIN_READY__;
const now = () => globalThis.performance?.now?.() ?? Date.now();

export function createTTPerformanceEngine({ isBusy = () => false } = {}) {
    let busyUntil = 0, hostLayout = false, unsubscribe = null;
    let idleQueued = 0, idleStarted = 0, idleSkipped = 0, inputBursts = 0, lastLayout = null;
    const backgroundAllowed = () => !document.hidden && now() >= busyUntil && !isBusy();
    const markInputActivity = (duration = 180) => {
        busyUntil = Math.max(busyUntil, now() + Math.max(60, Number(duration) || 180));
        inputBursts++;
    };
    const requestBackground = (work, { timeout = 900 } = {}) => {
        if (typeof work !== 'function') return 0;
        const run = deadline => {
            idleQueued = Math.max(0, idleQueued - 1);
            if (!backgroundAllowed()) {
                idleSkipped++;
                idleQueued++;
                setTimeout(() => requestBackground(work, { timeout }), 120);
                return;
            }
            idleStarted++;
            work(deadline);
        };
        idleQueued++;
        if (typeof requestIdleCallback === 'function') return requestIdleCallback(run, { timeout });
        return setTimeout(() => run({ timeRemaining: () => 8, didTimeout: true }), 120);
    };
    // TT 的公开 layout API 只提供宿主已经消费过安全区的视口快照。
    const connectLayout = async () => {
        try {
            const ready = hostReady();
            if (ready && typeof ready.then === 'function') await Promise.race([ready, new Promise(resolve => setTimeout(resolve, 900))]);
            const api = globalThis.__TAURITAVERN__?.api?.layout;
            if (!api || typeof api.subscribe !== 'function') return false;
            const result = await api.subscribe(snapshot => {
                lastLayout = snapshot?.viewport ? {
                    width: Number(snapshot.viewport.width) || 0,
                    height: Number(snapshot.viewport.height) || 0,
                    keyboardOffset: Number(snapshot.ime?.keyboardOffset) || 0,
                } : null;
            });
            unsubscribe = typeof result === 'function' ? result : null;
            hostLayout = true;
            return true;
        } catch { return false; }
    };
    void connectLayout();
    return {
        markInputActivity, createScrollGlass,
        canRunBackgroundWork: backgroundAllowed,
        requestBackground,
        status: () => ({ hostLayout, inputBusy: Math.max(0, Math.round(busyUntil - now())), inputBursts, idleQueued, idleStarted, idleSkipped, layout: lastLayout }),
        destroy() { try { unsubscribe?.(); } catch {} unsubscribe = null; busyUntil = 0; },
    };
}

// Two samples distinguish a fling from a single anchor correction.
function createScrollGlass({ enabled, restore, prioritize = rows => rows }) {
    const waiting = new Set();
    let last = -Infinity, lastFast = -Infinity, position = 0, timer = 0, frame = 0, deferred = 0, restored = 0;
    let touching = false, batches = 0;
    function schedule() {
        clearTimeout(timer);
        // Small momentum steps must not restart the pause after the last fast step.
        const wait = (touching ? 170 : 105) - (now() - lastFast);
        timer = setTimeout(beginRestore, Math.max(0, wait));
    }
    function touch(event) {
        const down = event.type !== 'touchcancel' && event.targetTouches.length > 0;
        if (touching === down) return;
        touching = down;
        if (timer) schedule();
    }
    function beginRestore() {
        timer = 0;
        if (!waiting.size) return;
        const rows = prioritize([...waiting].filter(row => row.isConnected));
        waiting.clear();
        for (const row of rows) waiting.add(row);
        if (waiting.size) frame = requestAnimationFrame(restoreFrame);
    }
    function cancelRestore() {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
    }
    function flush(limit) {
        const rows = [];
        for (const row of waiting) {
            waiting.delete(row);
            if (row.isConnected) rows.push(row);
            if (rows.length >= limit) break;
        }
        if (rows.length) {
            restored += rows.length;
            batches++;
            restore(rows);
        }
    }
    function restoreFrame() {
        frame = 0;
        // Two messages per frame keep the final viewport from rebuilding in one burst.
        flush(2);
        if (waiting.size) frame = requestAnimationFrame(restoreFrame);
    }
    function settle() {
        clearTimeout(timer);
        cancelRestore();
        timer = 0;
        touching = false;
        last = lastFast = -Infinity;
        flush(Infinity);
    }
    function scroll(chat) {
        if (!enabled()) return;
        const y = chat.scrollTop;
        if (y === position) return;
        const t = now(), elapsed = t - last, distance = Math.abs(y - position);
        position = y;
        last = t;
        if (elapsed > 100 || distance < Math.max(8, elapsed * 0.75)) return;
        lastFast = t;
        cancelRestore();
        schedule();
    }
    function defer(el, item, path = item.renderPath) {
        const holding = timer || frame && waiting.has(el);
        if (!holding || !item.bubbleReading || item.largeWebView || !enabled()
            || (path && path !== 'blur' && path !== 'physical') || el.querySelector('.edit_textarea')) {
            waiting.delete(el);
            return false;
        }
        // Keep existing refraction inside the prewarm band. A row leaving
        // that band is offscreen and can release its active backdrop safely.
        const physical = path === 'physical';
        if (item.visible && !physical) {
            if (!waiting.has(el)) deferred++;
            waiting.add(el);
        } else waiting.delete(el);
        return item.visible || !physical;
    }
    return { scroll, touch, settle, defer, release: el => waiting.delete(el),
        status: () => ({ enabled: !!enabled(), active: !!timer, touching, pending: waiting.size, deferred, restored, batches }) };
}
