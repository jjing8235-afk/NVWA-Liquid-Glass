const actionRow = 'html.ilg.ilg-bubble-double.ilg-avline body.bubblechat:not(.waifuMode, .no-blur, .expandMessageActions) #chat > .mes.ilg-glass:not(.smallSysMes, [is_system="true"], [data-nvwa-style="author"], .ilg-card-renderer:not(.ilg-inline-card), .ilg-content-overlay)';

export function createMessageActions(chat, { enabled = () => false, touchEditor = false } = {}) {
    const doc = chat.ownerDocument;
    const view = doc.defaultView;
    let opened = null;
    let releaseEditor = null;
    let deleteIntent = 0;

    function deferEditorFocus(block) {
        releaseEditor?.();
        const regions = [...block.children].filter(el => el.matches('.mes_text, .mes_reasoning_details') && !el.inert);
        if (!regions.length) return;
        // The host focuses both editors as it inserts them. Inert blocks those
        // focus calls before a WebView can open its keyboard or scroll the chat.
        const observer = new view.MutationObserver(() => {
            if (block.querySelector(':scope > .mes_text > #curEditTextarea')) release();
        });
        const timeout = view.setTimeout(release, 2000);
        function release() {
            observer.disconnect();
            view.clearTimeout(timeout);
            for (const region of regions) region.inert = false;
            releaseEditor = null;
        }
        for (const region of regions) region.inert = true;
        observer.observe(block, { childList: true, subtree: true });
        releaseEditor = release;
    }

    chat.addEventListener('click', event => {
        if (!enabled() || !doc.body.matches('.bubblechat:not(.waifuMode)')) return;
        const button = event.target.closest?.('.mes_block > .ch_name > .mes_buttons .mes_edit, .mes_block > .ch_name > .mes_edit_buttons .mes_edit_delete');
        const block = button?.closest('.mes_block');
        if (!block?.matches('#chat > .mes > .mes_block') || block.parentElement.parentElement !== chat) return;
        if (button.matches('.mes_edit')) {
            if (touchEditor || event.pointerType === 'touch') deferEditorFocus(block);
        } else {
            // The host appends its confirmation during this click. Expire the
            // intent even if confirmation is disabled or the host ignores it.
            view.clearTimeout(deleteIntent);
            deleteIntent = view.setTimeout(() => { deleteIntent = 0; }, 0);
        }
    }, true);

    function takeDeleteIntent() {
        if (!deleteIntent) return false;
        view.clearTimeout(deleteIntent);
        deleteIntent = 0;
        return true;
    }
    function close() {
        if (!opened) return;
        const { hint, menu } = opened;
        opened = null;
        menu.classList.remove('ilg-action-open');
        hint.setAttribute('aria-expanded', 'false');
    }
    chat.addEventListener('click', event => {
        const hint = event.target.closest?.('.extraMesButtonsHint');
        if (!hint || event.defaultPrevented) return;
        const bar = hint.parentElement;
        const row = bar?.closest('.mes');
        if (row?.parentElement !== chat || !row.matches(actionRow) || !bar.matches('.mes_block > .ch_name > .mes_buttons')
            || !view.CSS.supports('display', 'contents') || view.matchMedia('(forced-colors: active)').matches) return;
        const menu = bar.querySelector(':scope > .extraMesButtons');
        if (!menu || menu.classList.contains('visible')) return;
        // The host delegates its two sequential fades at document level.
        event.stopPropagation();
        const wasOpen = opened?.menu === menu;
        close();
        if (wasOpen) return;
        opened = { hint, menu, row };
        menu.classList.add('ilg-action-menu', 'ilg-action-open');
        hint.setAttribute('aria-expanded', 'true');
    });
    doc.addEventListener('click', event => {
        if (opened && !opened.hint.contains(event.target) && !opened.menu.contains(event.target)) close();
    }, true);
    doc.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !opened) return;
        const { hint, menu } = opened;
        const returnFocus = menu.contains(doc.activeElement);
        const ownsKey = returnFocus || doc.activeElement === hint;
        close();
        if (ownsKey) { event.preventDefault(); event.stopPropagation(); }
        if (returnFocus) hint.focus({ preventScroll: true });
    }, true);
    function sync() {
        if (opened && (!opened.row.isConnected || !opened.row.matches(actionRow))) close();
    }
    return { close, sync, takeDeleteIntent };
}
