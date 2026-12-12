import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const source=await fs.readFile(path.join(root,'index.js'),'utf8');
const start=source.indexOf("const qrBar = () => document.getElementById('qr--bar');"),end=source.indexOf("const qrToggle = document.createElement('div');",start);
assert(start>=0&&end>start,'Use the actual quick-entry lifecycle functions');
const keys=source.slice(source.indexOf("document.getElementById('form_sheld').addEventListener('keydown', e => {"),source.indexOf('// 点了某个快捷回复（不是它旁边的小箭头）'));
assert(keys.includes('qrEntryUi.get(e.target)'));
const harness="import {createComposerTools} from '/composer-tools.js';const composerTools=createComposerTools({root:document.documentElement});"+'const S={enabled:true,qrFold:true},root=document.documentElement;'+source.slice(start,end)+keys+";window.__tools=composerTools;window.__quickUI={open(value){root.classList.toggle('ilg-qr-open',value);syncQrPresentation(value);},enabled(value){S.enabled=value;root.classList.toggle('ilg',value);syncQrPresentation(false);},size(){return qrEntryUi.size;}};window.__calls=0;window.__preset=document.getElementById('preset');__preset.addEventListener('click',()=>__calls++);";
const html='<!doctype html><html class="ilg ilg-qrfold"><head><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><style>#form_sheld{margin-top:300px}#foreign{background:rgb(52,34,65);color:rgb(231,205,170)}</style></head><body><div id="form_sheld"><form id="send_form"><div id="qr--bar"><div class="qr--buttons"><div id="preset" class="qr--button menu_button"><span class="qr--button-label">预设面板</span></div><div id="memory" class="qr--button menu_button" role="button" tabindex="3"><span class="qr--button-label">记忆</span></div><div id="foreign" class="qr--button" data-nvwa-style="author"><span class="qr--button-label">预设面板</span></div><div id="unknown" class="qr--button"><span class="qr--button-label">其他快捷回复</span></div></div></div></form></div><script type="module" src="/harness.js"></script></body></html>';
const server=http.createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html);return;}if(req.url==='/harness.js'){res.setHeader('content-type','text/javascript');res.end(harness);return;}if(req.url==='/composer-tools.js'){res.setHeader('content-type','text/javascript');res.end(await fs.readFile(path.join(root,'composer-tools.js')));return;}if(['/style.css','/settings-panel.css','/composer-icons.css'].includes(req.url)){res.setHeader('content-type','text/css');res.end(await fs.readFile(path.join(root,req.url.slice(1))));return;}res.writeHead(404);res.end();}catch{res.writeHead(500);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;try{const module=process.env.NVWA_PLAYWRIGHT_MODULE||'playwright',tools=await import(path.isAbsolute(module)?pathToFileURL(module).href:module),engine=process.env.NVWA_BROWSER||'chromium';browser=await tools[engine].launch({headless:true,...(engine==='chromium'&&process.env.NVWA_EDGE_EXECUTABLE?{executablePath:process.env.NVWA_EDGE_EXECUTABLE}:{})});const page=await browser.newPage({viewport:{width:393,height:759}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.__quickUI);const checks=[];const check=(name,passed)=>{assert(passed,name);checks.push(name);};await page.evaluate(()=>__quickUI.open(true));
check('Original host nodes and labels retained',await page.evaluate(()=>document.getElementById('preset')===__preset&&__preset.querySelector('.qr--button-label').textContent==='预设面板'));
check('Only the two owned entry labels receive presentation',await page.locator('[data-ilg-entry]').count()===2&&await page.locator('#foreign .ilg-quick-icon,#unknown .ilg-quick-icon').count()===0);
await page.locator('#foreign').hover();check('Explicit authored hover retains its own style',await page.locator('#foreign').evaluate(e=>getComputedStyle(e).backgroundColor==='rgb(52, 34, 65)'&&getComputedStyle(e).color==='rgb(231, 205, 170)'));
check('Open controls avoid nested backdrop filters',await page.locator('#preset').evaluate(e=>{const s=getComputedStyle(e);return (s.backdropFilter||s.webkitBackdropFilter)==='none'&&s.boxShadow==='none';}));check('Native custom role and tab order retained',await page.locator('#memory').getAttribute('role')==='button'&&await page.locator('#memory').getAttribute('tabindex')==='3');
await page.evaluate(()=>__quickUI.open(true));check('One accessible tray heading after repeated opening',await page.locator('#qr--bar > .ilg-tray-heading[role=heading]').count()===1);check('iOS outline symbols loaded from the stylesheet',await page.locator('#preset .ilg-quick-icon').evaluate(e=>getComputedStyle(e,'::before').maskImage.includes('data:image/svg+xml')));check('Repeated opening is idempotent',await page.locator('.ilg-quick-icon').count()===2&&await page.locator('.ilg-quick-caption').count()===2);
await page.locator('#preset').focus();await page.keyboard.press('Enter');check('Enter executes the original listener once',await page.evaluate(()=>__calls===1));await page.keyboard.press('Space');check('Space executes the original listener once',await page.evaluate(()=>__calls===2));
await page.locator('#preset').evaluate(e=>e.setAttribute('aria-disabled','true'));await page.keyboard.press('Enter');check('Disabled entry ignores keyboard activation',await page.evaluate(()=>__calls===2));await page.locator('#preset').evaluate(e=>e.removeAttribute('aria-disabled'));
await page.evaluate(()=>document.querySelector('#memory .qr--button-label').textContent='其他脚本');await page.waitForFunction(()=>__quickUI.size()===1);check('Live rename releases only owned decoration',await page.locator('#memory .ilg-quick-icon').count()===0&&await page.locator('#memory').getAttribute('tabindex')==='3');
await page.evaluate(()=>document.querySelector('#memory .qr--button-label').textContent='记忆');await page.waitForFunction(()=>__quickUI.size()===2);check('Live rename restores a single decoration',await page.locator('#memory .ilg-quick-icon').count()===1);
await page.evaluate(()=>__quickUI.open(false));await page.evaluate(()=>document.querySelector('#memory .qr--button-label').textContent='不在观察中');await page.waitForTimeout(40);check('Closed trays have no active content observer',await page.evaluate(()=>__quickUI.size()===2));await page.evaluate(()=>__quickUI.open(true));check('Reopening reconciles the current labels',await page.evaluate(()=>__quickUI.size()===1));
// Match the real host's flex-wrap rule, both QR layouts, and a narrower chat column.
await page.addStyleTag({content:`
    #form_sheld{position:fixed;bottom:8px;left:8px;width:min(100vw - 16px,620px);height:54px;margin:0}
    #send_form{position:relative}.flex-container{display:flex;flex-wrap:wrap}
    .qr--button{display:flex}.qr--button-label{white-space:nowrap}
    #qr--bar > .qr--buttons > .qr--buttons{display:contents}
`});
await page.evaluate(()=>{
    __quickUI.open(false);
    document.body.insertAdjacentHTML('beforeend',`<button id="options_button">+</button><button id="extensionsMenuButton">tools</button><button id="ilg-qr-toggle">quick</button><div id="options" style="display:none"><div class="options-content"></div></div><div id="extensionsMenu" style="display:none"></div>`);
    document.getElementById('ilg-qr-toggle').onclick=()=>__quickUI.open(!document.documentElement.classList.contains('ilg-qr-open'));
    document.getElementById('send_form').onsubmit=e=>{e.preventDefault();window.submitted=true;};
    const bar=document.getElementById('qr--bar');
    bar.className='flex-container';
    const combined=document.createElement('div'); combined.className='qr--buttons';
    const set=document.createElement('div'); set.className='qr--buttons'; combined.append(set);
    for(let i=1;i<=97;i++){
        const item=document.createElement('button'); item.className='qr--button'; item.type='button';
        const label=document.createElement('span'); label.className='qr--button-label';
        label.textContent=i===97?'最后一条 超长名字 LongWordWithoutAnyBreaksInThisLabel':`测试 ${i}`;
        item.append(label);set.append(item);
    }
    window.lastReply=set.lastChild;window.hit=0;lastReply.onclick=()=>hit++;
    bar.append(combined);__tools.setEnabled(true);__quickUI.open(true);
});
const panel=page.locator('#qr--bar'),search=panel.locator('input[type=search]');
check('Authored actions excluded from the searchable count',await panel.locator('[role=status]').textContent()==='100 项');
for(const [width,height,columns] of [[320,480,2],[691,716,3],[1440,900,4]]){
    await page.setViewportSize({width,height});
    await panel.evaluate(el=>el.scrollTop=el.scrollHeight);
    check(`All columns accessible at ${width}`,await panel.evaluate((el,n)=>{
        const box=el.getBoundingClientRect(),row=lastReply.getBoundingClientRect();
        const rail=el.querySelector('.ilg-quick-search').getBoundingClientRect();
        return el.scrollWidth<=el.clientWidth+1&&box.top>=0&&rail.top>=box.top&&row.top>=rail.bottom&&row.bottom<=box.bottom
            &&lastReply.scrollWidth<=lastReply.clientWidth+1&&getComputedStyle(lastReply.parentElement.parentElement).gridTemplateColumns.split(' ').length===n;
    },columns));
}
await page.evaluate(()=>{
    window.formInputs=0;
    document.getElementById('send_form').addEventListener('input',()=>formInputs++);
});
await search.fill('最后 LONGword');
check('Filtering stays local and native input still bubbles',await page.evaluate(()=>{
    if (formInputs) return false;
    lastReply.dispatchEvent(new Event('input',{bubbles:true}));
    return formInputs===1;
}));
check('Multiword filtering preserves the actual reply',await page.evaluate(()=>lastReply.offsetWidth>0&&!__preset.offsetWidth&&!!document.getElementById('foreign').offsetWidth));
await page.keyboard.press('Enter');
check('Search cannot submit chat',await page.evaluate(()=>!window.submitted&&!hit));
await page.evaluate(()=>lastReply.click());
check('Last original action fires once',await page.evaluate(()=>hit===1));
await search.fill('未匹配');
await page.evaluate(()=>lastReply.firstChild.textContent='未匹配');
await page.waitForFunction(()=>lastReply.offsetWidth>0);
check('Live rename updates active results',await panel.locator('[role=status]').textContent()==='1 / 100');
await page.keyboard.press('Escape');
check('First Escape clears the query, not the pane',await search.isVisible()&&!await search.inputValue());
await search.fill('测试');await page.evaluate(()=>__tools.setEnabled(false));
check('Disable leaves no filters or controls',await page.locator('.ilg-quick-search,.ilg-quick-empty,.ilg-quick-miss,.ilg-quick-many').count()===0);

await page.evaluate(()=>__quickUI.enabled(false));check('Disable removes all injected nodes and owned attributes',await page.locator('.ilg-quick-icon,.ilg-quick-caption,[data-ilg-entry]').count()===0&&await page.locator('#preset').getAttribute('role')===null&&await page.locator('#preset').getAttribute('tabindex')===null);check('Disable releases the owned heading',await page.locator('.ilg-tray-heading').count()===0);check('Disable preserves original role and tabindex',await page.locator('#memory').getAttribute('role')==='button'&&await page.locator('#memory').getAttribute('tabindex')==='3');check('No browser runtime errors',errors.length===0);const result={passed:true,engine,checks,pageErrors:errors,scope:'Actual presentation and keyboard functions in an isolated browser, not full host acceptance'};if(process.env.NVWA_RESULT_FILE)await fs.writeFile(process.env.NVWA_RESULT_FILE,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
