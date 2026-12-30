// ST owns the range and both buttons. Observe only while its delete bar is open.
export function createDeleteSelection(chat, settings, context) {
    const bar = document.getElementById('dialogue_del_mes');
    if (!bar) return () => {};
    const summary = document.createElement('div');
    summary.className = 'ilg-delete-summary';
    summary.setAttribute('role', 'status');
    summary.setAttribute('aria-atomic', 'true');
    const title = document.createElement('strong'), hint = document.createElement('span');
    summary.append(title, hint);
    function readSelection() {
        const first = chat.querySelector(':scope > .mes.selected[mesid] > .del_checkbox:checked');
        const start = Number(first?.parentElement.getAttribute('mesid'));
        const last = (context().chat?.length || 0) - 1;
        const selected = first && Number.isSafeInteger(start) && start >= 0 && last >= start;
        bar.classList.toggle('ilg-delete-ready', !!selected);
        if (!selected) {
            title.textContent = '请选择起始消息';
            hint.textContent = '点选一条，会同时选中后面的所有消息';
            return;
        }
        const count = last - start + 1;
        const range = start === last ? '第 ' + start + ' 楼' : '第 ' + start + ' 至 ' + last + ' 楼';
        title.textContent = '已选 ' + count + ' 条 · ' + range;
        const prev = context().chat[start - 1];
        const hiddenTool = prev?.is_system && Array.isArray(prev.extra?.tool_invocations)
            && !chat.querySelector(':scope > .mes[mesid="' + (start - 1) + '"]');
        if (hiddenTool) {
            title.textContent = '已选第 ' + start + ' 楼至末尾，另可能包含工具记录';
        }
        hint.textContent = '点其他消息可改起点，删除后无法撤销';
    }
    const membership = new MutationObserver(readSelection);
    const rows = new MutationObserver(records => {
        if (records.some(r => (r.target.parentElement === chat
            && (r.attributeName === 'mesid' || r.target.classList.contains('selected') !== r.oldValue?.split(/\s+/).includes('selected'))))) readSelection();
    });
    function sync() {
        const open = settings.enabled && !bar.hidden && getComputedStyle(bar).display !== 'none';
        chat.classList.toggle('ilg-deleting', open);
        if (!open) {
            membership.disconnect();
            rows.disconnect();
            summary.remove();
            bar.classList.remove('ilg-delete-ready');
            return;
        }
        if (!summary.isConnected) {
            bar.prepend(summary);
            membership.observe(chat, {childList:true});
            rows.observe(chat, { subtree:true, attributes:true, attributeFilter:['class','mesid'], attributeOldValue:true });
        }
        readSelection();
    }
    new MutationObserver(sync).observe(bar, {attributes:true, attributeFilter:['style','hidden']});
    return sync;
}
