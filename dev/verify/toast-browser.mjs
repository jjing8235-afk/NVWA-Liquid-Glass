import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';

const css=readFileSync(new URL('../../style.css', import.meta.url),'utf8');
const source=readFileSync(new URL('../../index.js', import.meta.url),'utf8');
assert.match(source,/unifyToasts: false/);
const engine=process.env.NVWA_BROWSER || 'chromium';
const browser=await (engine==='webkit'?webkit:chromium).launch({executablePath:engine==='webkit'?undefined:process.env.NVWA_EDGE_EXECUTABLE});
try {
    const page=await browser.newPage({viewport:{width:350,height:758}});
    await page.setContent('<html class="ilg"><body><div id="toast-container" class="toast-top-center"></div><div class="toast" id="other"></div></body></html>');
    await page.addStyleTag({content:css.replace(/^@import .*$/gm,'')});
    await page.addStyleTag({content:`
        #toast-container.toast-top-center { width:800px!important;transform:translateX(110px)!important }
        .toast { width:720px!important;background:white!important;color:white!important;border-radius:0!important }
        #toast-container .toast-message { font-size:56px!important;color:white!important }
    `});
    const test=await page.evaluate(()=>{
        const root=document.documentElement, box=document.querySelector('#toast-container');
        for(const name of ['info','warning','success','error']){
            const node=document.createElement('div');
            node.className='toast toast-'+name;
            node.innerHTML='<button class="toast-close-button">×</button><div class="toast-title">通知</div><div class="toast-message">'+'x'.repeat(65)+'</div><div class="toast-progress" style="width:32%"></div>';
            box.append(node);
        }
        const snapshot=()=>[...box.children].map(node=>{
            const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
            return {color:getComputedStyle(node.querySelector('.toast-message')).color,icon:style.backgroundImage,
                width:rect.width,x:rect.x,overflow:node.scrollWidth-node.clientWidth};
        });
        const off=snapshot();
        root.classList.add('ilg-unify-toasts');
        const dark=snapshot();
        root.classList.add('ilg-light');
        const light=snapshot(),other=document.querySelector('#other').getBoundingClientRect().width;
        root.classList.remove('ilg-unify-toasts','ilg-light');
        return {off,dark,light,other,restored:snapshot()};
    });
    assert.deepEqual(test.off,test.restored);
    assert.equal(test.other,720);
    assert.notEqual(test.light[0].color,test.dark[0].color);
    for (const notices of [test.dark,test.light]){
        assert.equal(new Set(notices.map(n=>n.icon)).size,4);
        for(const n of notices)assert(n.x>=0 && n.x+n.width<=350 && !n.overflow);
    }
    console.log(engine,'Toastr conflicts, narrow layout, palettes and toggle restoration passed');
} finally {await browser.close()}
