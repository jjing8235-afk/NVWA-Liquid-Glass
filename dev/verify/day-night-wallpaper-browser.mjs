import {chromium,webkit} from 'playwright';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
// Use only a disposable test host with the stock backgrounds and NVWA installed.
const url=process.env.NVWA_TEST_ORIGIN;
assert(url && /^http:\/\/127\.0\.0\.1:\d+$/.test(url),'Set NVWA_TEST_ORIGIN to the isolated test server');
const root=fileURLToPath(new URL('../../',import.meta.url));
import assert from 'node:assert/strict';
const engine=process.argv[2]||'edge',tt=process.argv[3]==='tt',night=process.argv[4]==='night';
const browser=engine==='edge'?await chromium.launch({channel:'msedge'}):await webkit.launch();
try{
const page=await browser.newPage({viewport:{width:tt?350:1080,height:780},locale:'zh-CN',...(tt?{userAgent:'Mozilla/5.0 (Linux; Android 16; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',hasTouch:true,isMobile:true}:{})});
let errors=[];page.on('pageerror',e=>errors.push(e.stack?.slice(0,220)||e.message));page.setDefaultTimeout(6000);
let saved;
await page.route('**/api/settings/save',r=>{saved=r.request().postDataJSON();return r.fulfill({json:{result:'ok'}})});
await page.route('**/api/horde/**',r=>r.fulfill({json:r.request().url().endsWith('/status')?{}:[]}));
await page.route('**/api/settings/get',async r=>{const resp=await r.fetch(),body=await resp.json(),s=JSON.parse(body.settings);s.firstRun=false;s.extension_settings.autoConnect=false;s.extension_settings.iosLiquidGlass={v:9,enabled:true,home:false,orb:false,floatBall:false,icons:!night,customTextTone:night?'light':'dark',tone:night?'dark':'light',...(saved?.extension_settings?.iosLiquidGlass||{})};s.background=saved?.background||{name:'bedroom clean.jpg',url:'url("backgrounds/bedroom%20clean.jpg")',fitting:'classic'};body.settings=JSON.stringify(s);await r.fulfill({response:resp,json:body})});
await page.route('**/third-party/ios-liquid-glass/*',r=>{const name=new URL(r.request().url()).pathname.split('/').pop();const file=path.join(root,name);if(!/\.(js|css|json)$/.test(name)||!fs.existsSync(file))return r.continue();return r.fulfill({path:file})});
if(engine==='webkit')await page.route('**/api/extensions/discover',async r=>{const response=await r.fetch(),body=await response.json();await r.fulfill({response,json:body.filter(x=>(x.name||x)!=='tts')})});
if(tt){
await page.addInitScript(()=>window.__TAURITAVERN_HOST__={platform:'android',kind:'mobile'});
}
await page.route('**/third-party/ios-liquid-glass/walls/*',r=>r.fulfill({path:path.join(root,'walls',path.basename(decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop())))}));
await page.goto(url);
page.on('pageerror',e=>console.log('err',e.message));await page.waitForSelector('#ilg-wall-light',{state:'attached'});await page.waitForTimeout(1800);
const open=async()=>{await page.evaluate(()=>document.querySelector('.ilg-studio-entry button').click());await page.locator('[data-studio-tab="glass"]').click();await page.waitForSelector('#ilg-wall-light',{state:'attached'})};
const day='cityscape medieval market.jpg',nightfile='cityscape medieval night.jpg',initial='bedroom clean.jpg';
const state=()=>page.evaluate(()=>{let s=SillyTavern.getContext().extensionSettings.iosLiquidGlass;return [s.tone,s.dayWallpaper,s.nightWallpaper,s.customWallpaper,document.querySelector('#bg1').style.backgroundImage,document.documentElement.classList.contains('ilg-light'),document.querySelector('.ilg-wall-picker').closest('.ilg-group').innerText.slice(-50)]});
const wall=async(file,light)=>{await page.waitForFunction(([f,l])=>decodeURIComponent(document.querySelector('#bg1').style.backgroundImage).includes(f)&&(l===null||document.documentElement.classList.contains('ilg-light')===l),[file,light??null]);await page.waitForTimeout(150);};
const choose=async(mode,file)=>{
    await page.locator('#ilg-wall-'+mode).click();
    const grid=page.locator('.ilg-gallery-grid');
    await grid.locator('button').nth(2).waitFor();
    const current=await page.evaluate(mode=>SillyTavern.getContext().extensionSettings.iosLiquidGlass[mode==='light'?'dayWallpaper':'nightWallpaper'],mode);
    assert.equal(await grid.locator('[aria-pressed=true]').getAttribute('value'),current);
    const tile=grid.locator('button[value="'+file+'"]');
    await tile.scrollIntoViewIfNeeded();
    await page.waitForFunction(file=>Array.from(document.querySelectorAll('.ilg-gallery-grid button'))
        .find(button=>button.value===file)?.querySelector('img')?.naturalWidth>0,file);
    const layout=await grid.evaluate(el=>{
        const boxes=[...el.children].map(button=>button.getBoundingClientRect());
        const nextRow=boxes.find(rect=>rect.top>boxes[0].top+1);
        return {gap:nextRow.top-boxes[0].bottom,overflow:el.scrollWidth-el.clientWidth};
    });
    assert(layout.gap>=6 && layout.overflow<=1,JSON.stringify(layout));
    await tile.click();
    await grid.waitFor({state:'detached'});
    await page.waitForTimeout(500)};
const use=async mode=>{await page.locator('[name=ilg-appearance-mode][value='+mode+'] + span').click();await page.waitForTimeout(450)};
try{
await open();await page.locator('#ilg-switch-policy').selectOption('manual');
await use('light');await wall('liquid glass porcelain.png',true);

await page.locator('#ilg-wall-light').click();
await page.waitForSelector('.ilg-gallery-grid button:nth-child(3)');
assert.equal(await page.locator('.ilg-gallery-grid button:first-child').getAttribute('aria-pressed'),'true');
await page.keyboard.press('Escape');
await page.waitForSelector('.ilg-wall-gallery',{state:'detached'});
assert(await page.locator('#ilg-studio').isVisible());
await choose('light',day);await wall(day,true);await choose('dark',nightfile);await wall(day,true);
await page.locator('.ilg-wall-picker').evaluate(el=>el.scrollIntoView({block:'center'}));await page.waitForTimeout(600);
assert(await page.locator('.ilg-wall-picker img').evaluateAll(list=>list.every(el=>el.naturalWidth)));
await use('dark');await wall(nightfile,false);await use('custom');await wall(initial);
await page.emulateMedia({colorScheme:'light'});await page.locator('#ilg-switch-policy').selectOption('system');await wall(day,true);await page.emulateMedia({colorScheme:'dark'});await wall(nightfile,false);
await choose('dark',day);await wall(day,false);await page.emulateMedia({colorScheme:'light'});await wall(day,true);await choose('dark',nightfile);
await page.locator('#ilg-switch-policy').selectOption('time');await page.locator('#ilg-opt-dayStart').evaluate(e=>{e.value=0;e.dispatchEvent(new Event('change'))});await page.locator('#ilg-opt-dayEnd').evaluate(e=>{e.value=24;e.dispatchEvent(new Event('change'))});await wall(day,true);
await page.waitForTimeout(1900);assert.equal(saved.extension_settings.iosLiquidGlass.nightWallpaper,nightfile);
await page.reload();await page.waitForSelector('#ilg-wall-light',{state:'attached'});await page.waitForTimeout(1100);await open();await wall(day,true);
await page.evaluate(()=>SillyTavern.getContext().chatMetadata.custom_background='locked');await choose('light','bedroom red.jpg');await wall(day);await page.evaluate(()=>delete SillyTavern.getContext().chatMetadata.custom_background);
await page.locator('#ilg-switch-policy').selectOption('manual');await use('light');await wall('bedroom red.jpg',true);await choose('light','');await wall('liquid glass porcelain.png',true);await use('custom');await wall(initial);assert.deepEqual(errors,[]);console.log('PASS');
}catch(e){console.log('failed',await state(),errors);throw e}
}finally{await browser.close()}