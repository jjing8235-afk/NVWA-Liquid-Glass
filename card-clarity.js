// Supply a readability fallback only to unstyled, same-origin message documents.
// Authored documents and external floating windows keep their own visual cascade.
const TEXT_CSS = 'html body { text-shadow: none; }';
const AUTHOR_STYLE = 'style:not([data-ilg-card-clarity]), link[rel~="stylesheet"], [style]';

export function createCardTextClarity(chat) {
    const frames = new Map();
    const dirtyStyles = new Set();
    let enabled = false, observer = null, pending = 0, styleFrame = 0;
    function schedule() {
        if (enabled && !pending) pending = requestAnimationFrame(refresh);
    }
    function detach(entry) {
        entry.observer?.disconnect();
        entry.observer = null;
        entry.style?.remove();
        entry.style = null;
        entry.document = null;
        entry.author = null;
        dirtyStyles.delete(entry);
    }
    function dispose(frame, entry) {
        frame.removeEventListener('load', entry.onLoad);
        detach(entry);
        frames.delete(frame);
    }
    function syncStyle(entry) {
        const doc = entry.document;
        entry.author = doc.querySelector(AUTHOR_STYLE);
        // Once an author style is present, only its removal can change
        // ownership. Do not subscribe to every animated style in the frame.
        const attributes = { attributes: true, attributeFilter: ['style', 'rel', 'data-ilg-card-clarity'] };
        entry.observer.disconnect();
        entry.observer.observe(doc, { childList: true, subtree: true, ...(!entry.author && attributes) });
        if (entry.author) {
            entry.observer.observe(entry.author, attributes);
            entry.style?.remove();
            entry.style = null;
        } else if (!entry.style?.isConnected) {
            const style = doc.createElement('style');
            style.dataset.ilgCardClarity = '1';
            style.textContent = TEXT_CSS;
            entry.style = style;
            (doc.head || doc.documentElement).append(style);
        }
    }
    function flushStyles() {
        styleFrame = 0;
        for (const entry of dirtyStyles) syncStyle(entry);
        dirtyStyles.clear();
    }
    function containsFrame(node) {
        return node.nodeType === 1 && (node.localName === 'iframe' || (node.firstElementChild && !!node.querySelector('iframe')));
    }
    function changesFrames(mutation) {
        for (const node of mutation.addedNodes) if (containsFrame(node)) return true;
        for (const node of mutation.removedNodes) if (containsFrame(node)) return true;
        return false;
    }
    function onDocumentChange(entry, mutations) {
        // A single surviving author style proves the fallback is unnecessary.
        // Widget animation and MVU counters must not walk unrelated documents.
        const author = entry.author;
        const styled = author && author.getRootNode() === entry.document && author.matches(AUTHOR_STYLE);
        let check = !styled && (!!author || !entry.style?.isConnected);
        for (const m of mutations) {
            if (m.type === 'childList' && changesFrames(m)) schedule();
            if (styled || check) continue;
            if (m.type === 'attributes') check = m.target.matches(AUTHOR_STYLE);
            else for (const node of m.addedNodes) {
                if (node.nodeType === 1 && (node.matches(AUTHOR_STYLE) || node.querySelector(AUTHOR_STYLE))) {
                    check = true;
                    break;
                }
            }
        }
        if (check) {
            dirtyStyles.add(entry);
            if (!styleFrame) styleFrame = requestAnimationFrame(flushStyles);
        }
    }
    function refresh() {
        pending = 0;
        if (!enabled) return;
        const seen = new Set();
        function visit(frame) {
            if (seen.has(frame)) return;
            seen.add(frame);
            let entry = frames.get(frame);
            if (!entry) {
                entry = { document: null, style: null, observer: null, onLoad: schedule };
                frames.set(frame, entry);
                frame.addEventListener('load', entry.onLoad);
            }
            // Preflight origin and sandbox before a document read; some WebKit
            // builds report blocked reads even when the exception is caught.
            if (frame.hasAttribute('sandbox') && !frame.sandbox.contains('allow-same-origin')) { detach(entry); return; }
            if (!frame.hasAttribute('srcdoc')) {
                let accessible = false;
                try {
                    const url = new URL(frame.getAttribute('src') || 'about:blank', frame.ownerDocument.baseURI);
                    const origin = frame.ownerDocument.defaultView?.origin || frame.ownerDocument.location.origin;
                    accessible = url.href === 'about:blank' || url.origin === origin;
                } catch { /* Malformed or foreign sources stay untouched. */ }
                if (!accessible) { detach(entry); return; }
            }
            let doc = null;
            try { doc = frame.contentDocument; } catch { /* Preserve cross-origin isolation. */ }
            if (!doc?.documentElement) { detach(entry); return; }
            if (entry.document !== doc) {
                detach(entry);
                entry.document = doc;
                entry.observer = new MutationObserver(mutations => onDocumentChange(entry, mutations));
                syncStyle(entry);
            }
            doc.querySelectorAll('iframe').forEach(visit);
        }
        chat.querySelectorAll('.mes_text iframe, .mes_reasoning iframe').forEach(visit);
        for (const [frame, entry] of frames) if (!seen.has(frame)) dispose(frame, entry);
    }
    function setEnabled(value) {
        const next = value === true;
        if (next === enabled) return;
        enabled = next;
        if (enabled) {
            observer = new MutationObserver(mutations => {
                if (mutations.some(changesFrames)) schedule();
            });
            observer.observe(chat, { childList: true, subtree: true });
            refresh();
        } else {
            observer?.disconnect(); observer = null;
            if (pending) cancelAnimationFrame(pending);
            if (styleFrame) cancelAnimationFrame(styleFrame);
            pending = styleFrame = 0;
            for (const [frame, entry] of frames) dispose(frame, entry);
        }
    }
    return { setEnabled, destroy: () => setEnabled(false) };
}
