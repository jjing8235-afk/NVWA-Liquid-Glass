import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

// Run the extension's real paragraph observer against both streaming DOM shapes.
const source = fs.readFileSync(new URL('../../index.js', import.meta.url), 'utf8');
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
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({passed:true,engine,...result}));
} finally { await browser.close(); }
