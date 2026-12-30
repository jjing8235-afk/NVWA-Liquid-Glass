import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createTTPerformanceEngine } from '../../tt-performance.js';
const ttPerformance = createTTPerformanceEngine();

const source = fs.readFileSync(new URL('../../index.js',import.meta.url),'utf8');
const start = source.indexOf('let inputMaterialReadable =');
const end = source.indexOf('function surfaceBlur(',start);
assert(start>0 && end>start);
for (const [ttMobile,mobilePerformance] of [[true,true],[false,true],[false,false]]) {
    const listeners = {}, frames = [], paints = [], bar = {};
    const target = {id:'send_textarea',value:''};
    let shown = false;
    const document = {
        getElementById(id) { return id===target.id ? target : bar; },
        addEventListener(type,fn) {listeners[type]=fn;},
    };
    const S = {enabled:true,composerLayout:'split'};
    vm.runInNewContext(source.slice(start,end),{
        S,document,ttMobile,mobilePerformance,ttPerformance,items:new Map([[bar,{}]]),scheduleAdapt(){},
        root:{classList:{contains:()=>shown,toggle:(_,v)=>{shown=v;}}},
        requestAnimationFrame:fn=>frames.push(fn),paint:()=>paints.push(shown),
    });
    const fire=(type,data)=>listeners[type]({target,data});
    const flush=()=>{assert(frames.length<=1);frames.splice(0).forEach(fn=>fn());};
    fire('compositionstart');fire('compositionupdate','ni');flush();
    assert(shown);
    fire('compositionend');target.value='你';fire('input');
    if(mobilePerformance)assert.deepEqual(paints,[true]);
    flush();assert(shown);
    for(const value of ['你好','你','', '换行\n','风']){target.value=value;fire('input');}
    flush();
    if(mobilePerformance)assert.deepEqual(paints,[true]);
    target.value=' \n';fire('input');flush();assert(!shown);
    if(mobilePerformance){
        assert.deepEqual(paints,[true,false]);
        fire('compositionupdate','x');fire('focusout');flush();assert(!shown);
        target.value='新草稿';fire('input');S.enabled=false;flush();
        assert.deepEqual(paints,[true,false]);
    }
}
console.log('Composer composition, replacement, deletion and disable passed');
// Exercise both cached slots on Android. A normal resize paint clears the pair.
{
    const frames = [], listeners = {};
    const target = { id: 'send_textarea', value: '' };
    const box = { w: 271, h: 54, r: 27 };
    const item = { id: 'bar', draft: false, physical: {}, visible: true, renderPath: 'physical', inputBox: box };
    let readable = false, paints = 0;
    const bar = { isConnected: true, style: { backdropFilter: 'var(--ilg-active-input-filter)' },
        classList: { toggle(key, on) { assert.equal(key, 'ilg-control-readable'); readable = on; } } };
    const ctx = {
        S: {enabled:true, composerLayout:'split'}, ttMobile: true, mobilePerformance:true, ttPerformance, items: new Map([[bar,item]]),
        root: {classList: {contains: () => false, toggle() {}}},
        document: { getElementById: id => id === target.id ? target : bar, addEventListener(type, fn) {listeners[type]=fn;} },
        requestAnimationFrame: fn => frames.push(fn),
        scheduleAdapt(_, onlyInput) {assert.equal(onlyInput,true);},
        paint(el, geo) {
            assert.equal(el,bar);
            assert.equal(geo,item.inputBox);
            paints++;
            ctx.selectInputSlot(item, !!target.value);
            item.physical = {};
            readable = item.draft;
        },
    };
    vm.runInNewContext(source.slice(start,end),ctx);
    for (let i=0; i<8; i++) {
        target.value = i%2 ? '' : '风';
        listeners.input({target});
        frames.shift()();
        assert.equal(readable,!!target.value);
        assert.equal(item.id,readable?'bar-alt':'bar');
    }
    assert.equal(paints,1);
    item.inputPair=false;
    item.inputBox={...box,h:102};
    target.value='新的一行';
    listeners.input({target});
    frames.shift()();
    assert.equal(paints,2);
}
