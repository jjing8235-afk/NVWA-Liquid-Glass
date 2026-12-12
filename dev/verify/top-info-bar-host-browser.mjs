import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { spawn } from 'node:child_process';

// Real SillyTavern with an empty disposable profile. TT host signal and keyboard
// viewport sizes are emulated; upstream TopInfoBar JS/CSS run unmodified.
const source = fileURLToPath(new URL('../../', import.meta.url));
const host = process.env.NVWA_HOST_ROOT;
const topInfoBar = process.env.NVWA_TOP_INFO_BAR_ROOT;
assert(host && topInfoBar, 'Set NVWA_HOST_ROOT and NVWA_TOP_INFO_BAR_ROOT');
const { chromium } = await import(process.env.NVWA_PLAYWRIGHT_MODULE ? pathToFileURL(process.env.NVWA_PLAYWRIGHT_MODULE).href : 'playwright');
const data = await fs.mkdtemp(path.join(process.env.NVWA_TEST_SCRATCH || process.env.TEMP, 'nvwa-topinfo-host-'));
const config = path.join(data, 'config.yaml');
const packageId = 'third-party/ios-liquid-glass';
const topInfoId = 'third-party/Extension-TopInfoBar';
const roots = new Map([[packageId, source], [topInfoId, path.resolve(topInfoBar)]]);
const socket = net.createServer();
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const url = `http://127.0.0.1:${port}`;
await fs.copyFile(path.join(host, 'default/config.yaml'), config);
const settings = JSON.parse(await fs.readFile(path.join(host, 'default/content/settings.json'), 'utf8'));
settings.firstRun = false;
settings.extension_settings.autoConnect = false;
settings.power_user.fast_ui_mode = false;
const globalExts = await fs.readdir(path.join(host, 'public/scripts/extensions/third-party'), { withFileTypes: true }).catch(() => []);
settings.extension_settings.disabledExtensions = globalExts.filter(x => x.isDirectory()).map(x => `third-party/${x.name}`).filter(x => !roots.has(x));
settings.extension_settings.iosLiquidGlass = { v: 9, enabled: true, float: true, home: false, orb: false, floatBall: true, wallsReady: true, fold: true, tone: 'dark', compatibilityMode: 'blur' };
const profile = path.join(data, 'default-user');
await fs.mkdir(profile);
await fs.writeFile(path.join(profile, 'settings.json'), JSON.stringify(settings));
const server = spawn(process.execPath, ['server.js', '--configPath', config, '--dataRoot', data, '--port', String(port), '--listen', 'false', '--browserLaunchEnabled', 'false'], { cwd: host, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
const closed = once(server, 'close');
let log = '';
for (const stream of [server.stdout, server.stderr]) stream.on('data', bytes => { log = (log + bytes).slice(-4200); });
let browser;
const results = [];
try {
    for (let i = 0; ; i++) {
        if (await fetch(url).then(response => response.ok).catch(() => false)) break;
        if (i === 100 || server.exitCode !== null) throw Error(log);
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    browser = await chromium.launch({ headless: true, ...(process.env.NVWA_EDGE_EXECUTABLE ? { executablePath: process.env.NVWA_EDGE_EXECUTABLE } : {}) });
    for (const fixture of [
        { name: 'TT Android + TopInfoBar', width: 390, tt: 'android', addon: true },
        { name: 'TT Android only', width: 390, tt: 'android', addon: false },
        { name: 'TT iOS + TopInfoBar (host marker)', width: 390, tt: 'ios', addon: true },
        { name: 'ST mobile + TopInfoBar', width: 390, tt: false, addon: true },
        { name: 'ST desktop + TopInfoBar', width: 1100, tt: false, addon: true },
    ]) {
        const mobile = fixture.width < 600;
        const page = await browser.newPage({ viewport: { width: fixture.width, height: 844 }, isMobile: mobile, hasTouch: mobile,
            ...(mobile ? { userAgent: `Mozilla/5.0 (Linux; Android 15; Pixel 8${fixture.tt ? '; wv' : ''}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36` } : {}) });
        try {
            page.setDefaultTimeout(10000);
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            if (fixture.tt) await page.addInitScript(platform => { window.__TAURITAVERN_HOST__ = { platform, kind: 'mobile' }; }, fixture.tt);
            await page.route('**/*', async route => {
                const request = new URL(route.request().url());
                if (request.origin !== url) return route.abort();
                if (request.pathname === '/api/extensions/discover') {
                    const response = await route.fetch();
                    const json = (await response.json()).filter(entry => !roots.has(entry.name));
                    json.push({ type: 'global', name: packageId });
                    if (fixture.addon) json.push({ type: 'global', name: topInfoId });
                    return route.fulfill({ response, json });
                }
                for (const [id, root] of roots) {
                    const prefix = `/scripts/extensions/${id}/`;
                    if (!request.pathname.startsWith(prefix)) continue;
                    const file = path.resolve(root, decodeURIComponent(request.pathname.slice(prefix.length)));
                    if (!file.startsWith(path.resolve(root) + path.sep)) return route.abort();
                    return route.fulfill({ path: file });
                }
                return route.continue();
            });
            await page.goto(url);
            await page.evaluate(async () => {
                const { eventSource, event_types } = await import('/scripts/events.js');
                eventSource.on(event_types.APP_READY, () => { window.fixtureReady = true; });
            });
            await page.waitForFunction(() => window.fixtureReady);
            await page.waitForFunction(() => document.documentElement.classList.contains('ilg-float'));
            await page.evaluate(async () => {
                for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
                const st = await import('/script.js');
                st.setOnlineStatus('Valid');
                document.body.classList.remove('no-blur');
                document.body.classList.add('bubblechat');
                const ctx = SillyTavern.getContext();
                const mes = { name: 'NVWA fixture', is_user: false, mes: 'A reproducible long message. '.repeat(65), extra: {} };
                // The welcome message in ST 1.19 also owns mesid=0. Replace, don't duplicate it.
                ctx.chat.length = 0;
                document.getElementById('chat').replaceChildren();
                ctx.chat.push(mes);
                ctx.addOneMessage(mes, { forceId: 0, scroll: false });
                document.querySelector('#chat').scrollTop = 0;
            });
            const geometry = () => page.evaluate(() => {
                const bounds = id => document.getElementById(id)?.getBoundingClientRect().toJSON();
                const style = id => document.getElementById(id) ? getComputedStyle(document.getElementById(id)) : null;
                const bar = bounds('extensionTopBar');
                const nav = bounds('top-settings-holder');
                return { bar, nav, chat: bounds('chat'), profile: bounds('extensionConnectionProfiles'),
                    blur: style('extensionTopBar')?.backdropFilter, composer: style('form_sheld').visibility,
                    chatPad: parseFloat(style('chat').paddingTop), profileDisplay: style('extensionConnectionProfiles')?.display };
            });
            if (fixture.addon) {
                await page.locator('#extensionTopBar').waitFor();
                // Offline startup notifications may arrive between clicks; keep the toolbar hit-testable.
                await page.addStyleTag({ content: '#toast-container, #toast-container * { pointer-events:none !important; }' });
                const initial = await geometry();
                await page.locator('#extensionTopBarToggleConnectionProfiles').click();
                await page.waitForFunction(() => document.querySelector('#extensionConnectionProfiles.visible'));
                const expanded = await geometry();
                await page.locator('#extensionTopBarToggleConnectionProfiles').click();
                assert(initial.bar.top >= initial.nav.bottom - 1, `${fixture.name}: TopInfoBar overlaps native navigation (${initial.bar.top} < ${initial.nav.bottom})`);
                assert.equal(initial.chatPad, 0, `${fixture.name}: duplicated fixed-header clearance`);
                assert(Math.abs(initial.chat.top - initial.bar.bottom) <= 1, `${fixture.name}: gap between toolbar and chat`);
                assert(expanded.profileDisplay === 'flex' && Math.abs(expanded.chat.top - expanded.profile.bottom) <= 1, `${fixture.name}: profile strip interrupts layout`);
                assert.equal(initial.blur === 'none', Boolean(fixture.tt), `${fixture.name}: wrong blur fallback`);
            } else {
                assert((await geometry()).chatPad > 0, `${fixture.name}: normal top clearance was lost`);
            }
            assert.equal((await geometry()).composer, 'visible');
            await page.locator('#chat .mes_edit').first().evaluate(async button => {
                button.click();
                // No character is selected in this empty profile; the host's
                // click delegate normally gates on a selected character/chat.
                if (!document.getElementById('curEditTextarea')) await (await import('/script.js')).messageEdit(0);
            });
            await page.locator('#curEditTextarea').waitFor();
            assert(await page.locator('#curEditTextarea').evaluate(el => el === document.activeElement));
            await page.setViewportSize({ width: fixture.width, height: 560 });
            assert.equal((await geometry()).composer, fixture.tt ? 'hidden' : 'visible', `${fixture.name}: composer leaked into resize during message edit`);
            await page.locator('#chat .mes_edit_cancel').first().evaluate(button => button.click());
            await page.locator('#curEditTextarea').waitFor({ state: 'detached' });
            if (fixture.tt) assert.equal((await geometry()).composer, 'hidden', `${fixture.name}: composer flashed before keyboard finished closing`);
            await page.setViewportSize({ width: fixture.width, height: 844 });
            await page.waitForFunction(() => getComputedStyle(document.getElementById('form_sheld')).visibility === 'visible');
            assert.deepEqual(errors, [], fixture.name);
            results.push(fixture.name);
        } finally { await page.close(); }
    }
    console.log(JSON.stringify({ passed: results, engine: 'desktop Chromium', nativeTT: false, upstreamAssets: 'unmodified' }));
} finally {
    try { await browser?.close(); } finally { server.kill(); await closed; }
}
