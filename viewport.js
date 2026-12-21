// 手机视口协调：一处监听窗口尺寸变化，分发给各模块；键盘弹出时只补“浏览器没让出来”的那部分高度；
// 阅读位置在布局变化（转屏、键盘、输入框变高、图片加载）前后保持在同一条消息上。
//
// 与宿主的分工（改这里前先看）：
// - 酒馆的 <meta viewport> 写了 interactive-widget=resizes-content。支持它的安卓 Chrome / WebView 里，
//   键盘弹出会直接缩小布局视口，100dvh 跟着变小，我们什么都不用补；此时 keyboardInset() 恒为 0。
// - iOS Safari / 旧 WebView 不缩布局视口，只缩 visualViewport，输入框会被键盘盖住。只有这种情况才写
//   --ilg-kb（键盘挡住的高度），CSS 把输入区往上抬这么多。不用 innerHeight 差值猜键盘：双指缩放、
//   地址栏收起也会改 innerHeight。只认 visualViewport 底边离布局视口底边的距离，且缩放比例为 1 时才算。
// - 自动滚到底由酒馆的 scrollLock 决定（用户往上翻就锁住）。这里不替它滚到底，只在“用户本来不在底部”时
//   把视线钉在原来那条消息上，避免两套逻辑同时改 scrollTop。

import { externalScrollControl, ttBoundedChat } from './chat-compat.js';

const handlers = new Set();
// The first keyboard resize is normally height-only, not a fold/unfold.
let raf = 0, lastW = innerWidth, lastH = innerHeight;

/** 窗口尺寸变化（含转屏、键盘、visualViewport 变化）合并到下一帧，一次性通知所有订阅者。 */
export function onViewportChange(fn) { handlers.add(fn); return () => handlers.delete(fn); }

function flush() {
    raf = 0;
    const w = innerWidth, h = innerHeight;
    const info = { width: w, height: h, widthChanged: w !== lastW, heightChanged: h !== lastH };
    lastW = w; lastH = h;
    for (const fn of handlers) { try { fn(info); } catch (e) { console.error('[NVWA 液态玻璃] viewport handler', e); } }
}
function schedule() { if (!raf) raf = requestAnimationFrame(flush); }

addEventListener('resize', schedule, { passive: true });
addEventListener('orientationchange', schedule, { passive: true });
const vv = window.visualViewport;
if (vv) vv.addEventListener('resize', schedule, { passive: true });

/** 键盘挡住布局视口底部的像素数；浏览器已经自己缩了布局视口（resizes-content）时返回 0。 */
export function keyboardInset() {
    if (!vv) return 0;
    // 双指放大时 visualViewport 也会变小，那不是键盘
    if (Math.abs(vv.scale - 1) > 0.01) return 0;
    const hidden = innerHeight - (vv.height + vv.offsetTop);
    // 小于 80px 的差多半是地址栏/工具栏动画，不当键盘
    return hidden > 80 ? Math.round(hidden) : 0;
}

/**
 * 键盘协调：写 --ilg-kb 与 html.ilg-kb-open。enabled() 为 false 时清掉。
 * 输入框是否聚焦也要算进去：iOS 关掉键盘后 visualViewport 有时晚一帧才恢复。
 */
export function createKeyboard({ root, enabled, input }) {
    let last=-1,lastTop=0,pending=0,blurTimer=0,destroyed=false;
    const apply=()=>{
        if(destroyed)return;
        if(pending){cancelAnimationFrame(pending);pending=0;}
        const focused = enabled() && document.activeElement === input();
        const kb = focused ? keyboardInset() : 0;
        // The bottom inset positions the composer. A panned keyboard also
        // reduces space ABOVE it, even when the visible bottom stays fixed.
        const panned = focused && vv && Math.abs(vv.scale - 1) < .01 && innerHeight - vv.height > 80;
        const top = panned ? Math.max(0, Math.round(vv.offsetTop)) : 0;
        if (top !== lastTop) {
            lastTop = top;
            if (top) root.style.setProperty('--ilg-vv-top', top + 'px');
            else root.style.removeProperty('--ilg-vv-top');
        }
        if(kb===last)return;
        last=kb;root.style.setProperty('--ilg-kb',kb+'px');root.classList.toggle('ilg-kb-open',kb>0);
    };
    const schedule=()=>{if(!destroyed&&!pending)pending=requestAnimationFrame(()=>{pending=0;apply();});};
    const focusIn=()=>{clearTimeout(blurTimer);blurTimer=0;schedule();};
    const focusOut=()=>{clearTimeout(blurTimer);blurTimer=setTimeout(()=>{blurTimer=0;schedule();},60);};
    const unsubscribe=onViewportChange(apply);
    vv?.addEventListener('scroll',schedule,{passive:true});
    document.addEventListener('focusin',focusIn);document.addEventListener('focusout',focusOut);
    const clear=()=>{if(pending)cancelAnimationFrame(pending);pending=0;clearTimeout(blurTimer);blurTimer=0;last=-1;lastTop=0;root.style.removeProperty('--ilg-vv-top');root.style.removeProperty('--ilg-kb');root.classList.remove('ilg-kb-open');};
    return{refresh:apply,clear,status:()=>({inset:Math.max(0,last),pending:!!pending}),destroy(){destroyed=true;unsubscribe();vv?.removeEventListener('scroll',schedule);document.removeEventListener('focusin',focusIn);document.removeEventListener('focusout',focusOut);clear();}};
}

/**
 * 阅读锚点：用户不在底部时，记住视口顶部那条消息和它离顶部的距离；
 * 聊天区尺寸变了（转屏、键盘、输入框长高、上方图片加载完）就把那条消息放回原位。
 * 在底部时什么都不做，交给酒馆的自动滚动。
 */
export function createReadingAnchor({ chat, enabled, stableEdit = false, iosViewport = false, androidTT = false }) {
    const active = () => enabled() && !externalScrollControl(chat);
    let anchor = null, restoring = false, destroyed = false;
    let editing = null;
    let fitTimer = 0, fittedEditor = null, keyboardHeight = 0;
    let guardedOpenings = 0, editorCorrections = 0, lastEditorDelta = 0;
    let startHeight = 0, unclipTimer = 0;
    function releaseStart() {
        if (!startHeight) return;
        if (unclipTimer) clearTimeout(unclipTimer);
        startHeight = unclipTimer = 0;
        chat.classList.remove('ilg-edit-start');
    }
    function clearFit() {
        releaseStart();
        if (fitTimer) clearTimeout(fitTimer);
        fittedEditor?.style.removeProperty('--ilg-edit-fit');
        fittedEditor = null;
        fitTimer = 0;
    }
    // Start close to the final IME height so a long editor and its filters do
    // not resize with the WebView. The normal CSS limit takes over after opening.
    function fitEditor(editor, atStart) {
        clearFit();
        if (!androidTT || innerHeight < 480 || innerWidth >= innerHeight) return;
        const initial = innerHeight, width = innerWidth;
        const available = Math.max(300, initial - (keyboardHeight || 280));
        // Android can present a scrolled frame before the first scroll event.
        // Clipping resets the scroll origin, so only use it at the very top,
        // where the first line already fits above the expected keyboard.
        if (atStart && CSS.supports('overflow', 'clip')
            && editor.getBoundingClientRect().top + chat.scrollTop <= available - 44) {
            startHeight = initial;
            chat.classList.add('ilg-edit-start');
            guardedOpenings++;
        }
        fittedEditor = editor;
        editor.style.setProperty('--ilg-edit-fit', Math.round(available * .54) + 'px');
        fitTimer = setTimeout(() => {
            const delta = initial - innerHeight;
            if (width === innerWidth && delta > 80 && document.activeElement === editor) keyboardHeight = delta;
            clearFit();
        }, 750);
    }
    let lastH = chat.clientHeight, lastSH = chat.scrollHeight;
    let captureFrame = 0, captureTimer = 0, restoreFrame = 0, releaseFrame = 0, settleUntil = 0, inputUntil = 0;
    let restores = 0, yielded = 0, lastRestoreDelta = 0;
    const atBottom = () => chat.scrollHeight - chat.scrollTop - chat.clientHeight < 8;
    const cancelRestore = () => { if (restoreFrame) cancelAnimationFrame(restoreFrame); restoreFrame = 0; };
    const capture = () => {
        if (destroyed || !active() || atBottom()) { anchor = null; return; }
        if (restoring) return;
        const top = chat.getBoundingClientRect().top;
        const pad = parseFloat(getComputedStyle(chat).paddingTop) || 0;
        const list = chat.children;
        let lo = 0, hi = list.length - 1, pick = null;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1, el = list[mid];
            if (el.getBoundingClientRect().bottom <= top + pad) lo = mid + 1;
            else { pick = el; hi = mid - 1; }
        }
        if (!pick || !pick.classList?.contains('mes')) { anchor = null; return; }
        anchor = { el: pick, offset: pick.getBoundingClientRect().top - top };
    };
    const restore = () => {
        if (destroyed || !active()) { anchor = null; return; }
        if (!anchor || !anchor.el.isConnected) return;
        if (iosViewport && vv && Math.abs(vv.scale - 1) >= .01) return;
        // Manual movement owns the reading position, including momentum after a touch.
        if (performance.now() < inputUntil || captureFrame) { yielded++; return; }
        const top = chat.getBoundingClientRect().top;
        const drift = anchor.el.getBoundingClientRect().top - top - anchor.offset;
        if (Math.abs(drift) < 1) return;
        // Rotation and keyboard padding can move a saved reading point outside
        // the scroll range. Retire it instead of retrying on each resize.
        const current = chat.scrollTop;
        const target = drift < 0 ? Math.max(0, current + drift)
            : Math.min(Math.max(0, chat.scrollHeight - chat.clientHeight), current + drift);
        const delta = target - current;
        if (Math.abs(delta - drift) >= 1) anchor = null;
        if (Math.abs(delta) < 1) return;
        restoring = true; restores++; lastRestoreDelta = delta;
        chat.scrollTop = target;
        if (releaseFrame) cancelAnimationFrame(releaseFrame);
        releaseFrame = requestAnimationFrame(() => { releaseFrame = 0; restoring = false; });
    };
    function restoreEditor() {
        if (!active() || !editing?.editor || document.activeElement !== editing.editor || performance.now() > editing.until) return false;
        const view = chat.getBoundingClientRect();
        const row = editing.row.getBoundingClientRect();
        const field = editing.editor.getBoundingClientRect();
        const visual = vv && Math.abs(vv.scale - 1) < .01;
        if (iosViewport && vv && !visual) return false;
        const bottom = Math.min(view.bottom, visual ? vv.offsetTop + vv.height : innerHeight);
        // Keep at least the first line visible if the keyboard covers the old position.
        const fieldOffset = field.top - row.top;
        const top = iosViewport && visual ? Math.max(view.top, vv.offsetTop) : view.top;
        const preferred = iosViewport ? Math.max(editing.offset, top - view.top - fieldOffset + 8) : editing.offset;
        const offset = Math.min(preferred, bottom - view.top - fieldOffset - 44);
        const drift = row.top - view.top - offset;
        if (Math.abs(drift) >= 1) {
            // A larger keyboard can still require room for the first line.
            releaseStart();
            editorCorrections++;
            lastEditorDelta = Math.round(drift);
            chat.scrollTop += drift;
        }
        return true;
    }
    function onEditClick(event) {
        const row = event.target.closest?.('.mes_edit')?.closest('.mes');
        if (row?.parentElement !== chat || !active() || row.matches('.smallSysMes,[is_system="true"],[data-nvwa-style="author"]')) return;
        editing = { row, atStart: androidTT && chat.scrollTop === 0, offset: row.getBoundingClientRect().top - chat.getBoundingClientRect().top, until: performance.now() + 1200 };
    }
    function onEditorFocus(event) {
        const editor = event.target;
        const state = editing;
        if (!state || performance.now() > state.until || !editor.matches('#curEditTextarea.edit_textarea') || editor.closest('.mes') !== state.row) return;
        if (androidTT && active()) fitEditor(editor, state.atStart);
        // SillyTavern selects the end immediately after focus; let short edits keep that behavior.
        queueMicrotask(() => {
            if (editing !== state || !active() || document.activeElement !== editor) return;
            const overflowing = editor.scrollHeight > editor.clientHeight + 4;
            Object.assign(state, { editor, until: performance.now() + 1000 });
            anchor = null;
            if (stableEdit) {
                // Do not let a pending idle capture adopt WebView's temporary caret scroll.
                if (captureFrame) cancelAnimationFrame(captureFrame);
                if (captureTimer) clearTimeout(captureTimer);
                captureFrame = captureTimer = 0;
            }
            if (overflowing) {
                editor.setSelectionRange(0, 0);
                editor.scrollTop = 0;
            }
            restoreEditor();
            queueRestore();
        });
    }
    function onEditorBlur(event) {
        if (fittedEditor === event.target) clearFit();
        if (editing?.editor === event.target) editing = null;
    }
    const queueRestore = () => {
        if (destroyed || !active()) { anchor = null; editing = null; return; }
        const openingEditor = editing?.editor && performance.now() <= editing.until;
        if (!openingEditor && (!anchor || performance.now() < inputUntil)) return;
        settleUntil = performance.now() + 250;
        if (!restoreFrame) restoreFrame = requestAnimationFrame(() => { restoreFrame = 0; if (!restoreEditor()) restore(); });
    };
    const onIntent = event => {
        releaseStart();
        editing = null;
        if (event.type === 'keydown' && (!['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)
            || event.target?.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable=""]'))) return;
        inputUntil = performance.now() + 350;
        anchor = null; settleUntil = 0; restoring = false;
        cancelRestore();
        if (releaseFrame) cancelAnimationFrame(releaseFrame); releaseFrame = 0;
        if (captureFrame) cancelAnimationFrame(captureFrame); captureFrame = 0;
        if (captureTimer) clearTimeout(captureTimer); captureTimer = 0;
    };
    // WebKit can pan the visual viewport after resize without resizing the layout.
    const onVisualPan = () => { if (editing?.editor) restoreEditor(); };
    if (iosViewport) vv?.addEventListener('scroll', onVisualPan, { passive: true });
    const onScroll = () => {
        if (!active()) { anchor = null; return; }
        // TT can pan the chat a second time as the IME opens, without a resize.
        // Correct that move in the scroll frame, not one frame after it. Any real
        // gesture or keystroke already released editing in onIntent.
        if (stableEdit && editing?.editor && restoreEditor()) return;
        if (destroyed || restoring || captureFrame) return;
        if (performance.now() < settleUntil && performance.now() >= inputUntil) return;
        // Geometry reads during momentum can force the whole chat to lay out.
        // Record one reading point after the final gesture frame instead.
        if (performance.now() < inputUntil) {
            inputUntil = performance.now() + 350;
            if (captureTimer) clearTimeout(captureTimer);
            captureTimer = setTimeout(() => { captureTimer = 0; capture(); }, 350);
            return;
        }
        captureFrame = requestAnimationFrame(() => { captureFrame = 0; capture(); });
    };
    const onResize = () => {
        if (!active()) { anchor = null; return; }
        const h = chat.clientHeight, sh = chat.scrollHeight;
        if (h === lastH && sh === lastSH) return;
        lastH = h; lastSH = sh; queueRestore();
    };
    const onLoad = event => { if (event.target?.tagName === 'IMG') queueRestore(); };
    const intentEvents = ['touchstart','touchmove','pointerdown','wheel','keydown'];
    // Android can start composing an existing word just by showing suggestions
    // on focus. Only actual input or a gesture should release the opening anchor.
    if (stableEdit) intentEvents.push('beforeinput', iosViewport ? 'compositionstart' : 'input');
    for (const type of intentEvents) chat.addEventListener(type, onIntent, { passive: true, capture: true });
    chat.addEventListener('click', onEditClick, true);
    chat.addEventListener('focusin', onEditorFocus);
    chat.addEventListener('focusout', onEditorBlur);
    chat.addEventListener('scroll', onScroll, { passive: true });
    chat.addEventListener('load', onLoad, true);
    const ro = new ResizeObserver(onResize); ro.observe(chat);
    let external = externalScrollControl(chat);
    const ownerObserver = new MutationObserver(() => {
        const next = externalScrollControl(chat);
        if (next === external) return;
        clearFit();
        external = next; anchor = null; editing = null; settleUntil = 0;
        cancelRestore();
        if (captureFrame) cancelAnimationFrame(captureFrame);
        if (captureTimer) clearTimeout(captureTimer);
        captureFrame = captureTimer = 0;
        if (!next) captureFrame = requestAnimationFrame(() => { captureFrame = 0; capture(); });
    });
    ownerObserver.observe(chat, { attributes: true, attributeFilter: ['class', 'data-tt-chat-surface'] });
    const unsubscribe = onViewportChange(() => {
        // Restore the native scroll target once the resized editor has completed its entrance animation.
        if (startHeight && !unclipTimer && startHeight - innerHeight > 80) {
            unclipTimer = setTimeout(releaseStart, 150);
        }
        // Already inside the viewport animation frame. Avoid a second frame of drift.
        if (stableEdit && editing?.editor && active() && restoreEditor()) return;
        if (iosViewport && anchor && !editing) {
            // Run in the viewport frame after the composer has updated its inset.
            // A pending gesture capture takes priority inside restore().
            cancelRestore();
            restore();
            return;
        }
        queueRestore();
    });
    return {
        capture, restore, get anchor() { return anchor; },
        status: () => ({ owner: ttBoundedChat(chat) ? 'tt' : externalScrollControl(chat) ? 'baibai' : 'nvwa', pendingRestore: !!restoreFrame, pendingCapture: !!(captureFrame || captureTimer), userScrolling: performance.now() < inputUntil, restores, yielded, lastRestoreDelta, guardedOpenings, editorCorrections, lastEditorDelta }),
        destroy() {
            clearFit();
            destroyed = true; anchor = null; editing = null; cancelRestore();
            if (captureFrame) cancelAnimationFrame(captureFrame);
            if (releaseFrame) cancelAnimationFrame(releaseFrame);
            if (captureTimer) clearTimeout(captureTimer);
            captureFrame = captureTimer = releaseFrame = 0; ro.disconnect(); ownerObserver.disconnect(); unsubscribe();
            for (const type of intentEvents) chat.removeEventListener(type, onIntent, true);
            if (iosViewport) vv?.removeEventListener('scroll', onVisualPan);
            chat.removeEventListener('click', onEditClick, true);
            chat.removeEventListener('focusin', onEditorFocus);
            chat.removeEventListener('focusout', onEditorBlur);
            chat.removeEventListener('scroll', onScroll); chat.removeEventListener('load', onLoad, true);
        },
    };
}
