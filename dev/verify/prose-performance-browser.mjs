import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

// Run the extension's real paragraph observer against both streaming DOM shapes.
const source = fs.readFileSync(new URL('../../index.js', import.meta.url), 'utf8');
const typography = fs.readFileSync(new URL('../../typography.js', import.meta.url), 'utf8');
const indent = typography.slice(typography.indexOf('export const supportsEachLine'), typography.indexOf('export function createTypographyStudio')).replaceAll('export ', '');
const start = source.indexOf('const PROSE_MARKS =');
const end = source.indexOf('const CARD_MARK_CLASSES =', start);
assert(start >= 0 && end > start);
const module = process.env.NVWA_PLAYWRIGHT_MODULE || 'playwright';
const tools = await import(path.isAbsolute(module) ? pathToFileURL(module).href : module);
const engine = process.env.NVWA_BROWSER || 'chromium';
const executablePath = engine === 'chromium' ? process.env.NVWA_EDGE_EXECUTABLE : undefined;
const browser = await tools[engine].launch({headless:true, executablePath});
try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<main id="chat"><div class="mes"><div class="mes_text"></div></div></main>');
    await page.addScriptTag({content:`
        ${indent}
        const chatEl = document.getElementById('chat');
        window.invalidations = 0;
        const messageRendering = {invalidate(el) {
            if (el !== chatEl.firstElementChild) throw Error('Invalid row');
            invalidations++;
        }};
        ${source.slice(start, end)}
    `});
    const result = await page.evaluate(async () => {
        const text = document.querySelector('.mes_text');
        const settle = () => new Promise(requestAnimationFrame);
        const plain = 'ilg-prose ilg-type-prose ilg-indentable';
        text.innerHTML = '<p>山间有风。</p>'.repeat(160);
        await settle();
        const initial = [...text.children].every(p => p.className === plain);
        const last = text.lastElementChild;
        const query = text.querySelectorAll.bind(text);
        let scans = 0;
        text.querySelectorAll = selector => { scans++; return query(selector); };
        const before = invalidations;
        last.firstChild.data += '风过雪夜。';
        await settle();
        last.textContent = '替换文本节点';
        await settle();
        const textOnly = {scans, invalidations: invalidations - before};
        const widget = document.createElement('section');
        widget.innerHTML = '<button>0</button>';
        text.prepend(widget);
        await settle();
        scans = 0;
        widget.firstChild.style.opacity = '.7';
        widget.firstChild.textContent = '1';
        await settle();
        if (scans) throw Error('A sibling widget must not reclassify all paragraphs');
        last.innerHTML = '<button>操作</button>';
        await settle();
        const control = last.className;
        last.innerHTML = '<em>对话</em>';
        await settle();
        const restored = last.className === plain;
        last.firstElementChild.id = 'author';
        await settle();
        const authored = last.className;
        last.className = 'custom';
        await settle();
        const custom = last.className;
        text.innerHTML = '<p><code>code</code></p><p style="color:red">作者</p><ul><li>列表</li></ul>';
        await settle();
        return {initial, textOnly, control, restored, authored, custom, html:[...text.children].map(n => n.className)};
    });
    assert.deepEqual(result, {initial:true, textOnly:{scans:0, invalidations:2}, control:'', restored:true,
        authored:'ilg-prose ilg-indentable', custom:'custom', html:['ilg-prose ilg-indentable', '', 'ilg-prose ilg-type-prose']});
    // TT drops its block cache on any foreign mutation below .mes_text.
    await page.route('http://nvwa.test/**', route => {
        const file = new URL(route.request().url()).pathname.slice(1);
        if (file === 'chat') return route.fulfill({contentType:'text/html', body:
            '<link rel="stylesheet" href="/style.css"><main id="chat"><div class="mes last_mes"><div class="mes_block"><div class="mes_text"></div></div></div></main>'});
        if (!['style.css','typography.css'].includes(file)) return route.fulfill({contentType:'text/css',body:''});
        return route.fulfill({contentType:'text/css',body:fs.readFileSync(new URL('../../'+file,import.meta.url))});
    });
    await page.goto('http://nvwa.test/chat');
    await page.addScriptTag({content:`
        ${indent}
        window.__TAURITAVERN_HOST__ = {platform:'android'};
        window.__ilgLoaded = '/';
        const cardDirty = new Set(), plainStreamCards = new WeakSet();
        const queueCards = () => {};
        const S = {enabled:true}, ttMobile = true, root = document.documentElement;
        const chatEl = document.querySelector('#chat');
        const SillyTavern = {getContext:()=>({})};
        const messageRendering = {invalidate(){}};
        ${source.slice(start, end)}
        ${source.slice(source.indexOf('const parseRgba ='), source.indexOf('// Computed display metadata only:'))}
        ${source.slice(source.indexOf('function blockBg('), source.indexOf('const BOUNDED_PANEL_TAGS ='))}
        ${source.slice(end, source.indexOf('function queueCardsNative('))}
        ${source.slice(source.indexOf('new MutationObserver(muts => {',source.indexOf('function queueCards(all)')),source.indexOf('// Discard geometry certificates'))}
    `});
    const stream = await page.evaluate(async () => {
        const box = document.querySelector('.mes_text');
        const frame = () => new Promise(requestAnimationFrame);
        const root = document.documentElement;
        root.classList.add('ilg','ilg-light');
        root.setAttribute('data-ilg-typography','');
        root.style.setProperty('--ilg-type-body-day','#123456');
        root.style.setProperty('--ilg-type-quote-day','#654321');
        document.body.dataset.generating = 'true';
        box.innerHTML = '<p><span class="text_segment">风</span><q>人声</q></p>'.repeat(65)
            + '<p><span style="color:rgb(9,8,7)">卡片</span></p>';
        let writes = 0;
        const watcher = new MutationObserver(records=>writes+=records.length);
        watcher.observe(box,{attributes:true,subtree:true});
        await frame();
        const first = box.firstElementChild;
        const colors = () => [first.firstElementChild,first.lastElementChild,box.lastElementChild.firstElementChild]
            .map(el=>getComputedStyle(el).color);
        const initial = colors();
        applyCardMarkers([box]);
        cardDirty.clear();
        box.children[64].firstElementChild.firstChild.data = '雨';
        box.children[64].append(first.firstElementChild.cloneNode(true));
        await frame();
        const during = colors();
        const reused = !cardDirty.has(box);
        const word = box.children[64].lastElementChild;
        word.setAttribute('role','button');
        await frame();
        const changed = cardDirty.has(box) && !plainStreamCards.has(box);
        applyCardMarkers([box]);
        const interactive = !!box.closest('.ilg-card-renderer');
        word.remove();
        await frame();
        applyCardMarkers([box]);
        cardDirty.clear();
        const clean = !box.closest('.ilg-card-renderer') && plainStreamCards.has(box);
        watcher.disconnect();
        delete document.body.dataset.generating;
        await frame();
        return {initial,during,final:colors(),writes,reused,changed,interactive,clean,marked:box.querySelectorAll('.ilg-type-prose').length,
            cleared:!box.closest('.ilg-tt-stream') && !plainStreamCards.has(box) && cardDirty.has(box)};
    });
    assert.deepEqual(stream.initial,['rgb(18, 52, 86)','rgb(101, 67, 33)','rgb(9, 8, 7)']);
    assert.deepEqual(stream.during,stream.initial);
    assert.deepEqual(stream.final,stream.initial);
    assert.equal(stream.writes,1, 'Only the host changes the role of the word');
    assert(stream.reused && stream.changed && stream.interactive && stream.clean, JSON.stringify(stream));
    assert.equal(stream.marked,65);
    assert(stream.cleared);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({passed:true,engine,...result}));
} finally { await browser.close(); }
