// TT sets this on #chat only while the bounded renderer owns its spacers.
export const ttBoundedChat = chat => chat.dataset?.ttChatSurface === 'bounded';
// Observe active DOM ownership, not plugin installation or private settings.
export const externalMessageRendering = chat => ttBoundedChat(chat) || chat.classList.contains('bai-bai-toolkit-long-chat-render-optimized');
export const externalScrollControl = chat => externalMessageRendering(chat)
    || chat.classList.contains('bai-bai-toolkit-long-chat-bottom-anchored');

// The setting can be enabled before a bounded chat is mounted.
// Only query it for a diagnostic export. Runtime ownership follows the DOM.
export function ttChatSurfaceStatus(chat, api = globalThis.__TAURITAVERN__?.api?.chatSurface) {
    let configured = null;
    if (api?.protocolVersion === 1 && typeof api.isManagedOwnershipRequired === 'function') {
        try { configured = api.isManagedOwnershipRequired(); }
        catch { /* TT throws until virtualization settings have finished loading. */ }
    }
    return {configured:typeof configured === 'boolean' ? configured : null, active:ttBoundedChat(chat)};
}
