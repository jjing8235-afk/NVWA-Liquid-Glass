import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../index.js',import.meta.url),'utf8');
const body=source.match(/const ro = new ResizeObserver\(entries => \{([\s\S]*?)\n\}\);/)?.[1];assert(body);
let writes=false,offsetReads=0,styles=0,painted,callback;const dataset={},late=new Set(),items=new Map();let timers=0;const make=id=>({id,writingMode:'horizontal-tb'}),a=make('a'),b=make('b'),vertical={...make('v'),writingMode:'vertical-rl'};
const entries=[{target:a,borderBoxSize:[{inlineSize:340.49,blockSize:200.6}],contentRect:{height:180,width:320}},{target:b,borderBoxSize:[{inlineSize:0,blockSize:0}],contentRect:{height:0,width:0}},{target:vertical,contentRect:{height:220,width:100}}];
vm.runInNewContext('new ResizeObserver(entries=>{'+body+'})',{mobilePerformance:false,ttMobile:false,ResizeObserver:class{constructor(fn){callback=fn}},document:{body:{dataset}},Map,Math,getComputedStyle(el){assert(!writes,'Read computed geometry before containment writes');styles++;return{writingMode:el.writingMode}},messageGeometry(el,w,h){assert(!writes);return {w,h,r:Math.min(20,w/2,h/2)}},measure(el){assert(!writes,'Fallback measurement must also precede writes');offsetReads++;return{w:120,h:240,r:20}},flickerCapture:null,messageRendering:{resize(){writes=true}},paintMany(list,_reason,measured){painted={list,measured}},items,mesLate:late,mesLateTimer:0,MES_STREAM_GAP:250,flushMesLate(){},setTimeout(){timers++;return 1}});
callback(entries);assert.equal(offsetReads,1,'Only missing border-box metadata uses offset dimensions');assert.equal(styles,2);assert.equal(painted.list.length,3);assert.deepEqual(JSON.parse(JSON.stringify(painted.measured.get(a))),{w:340,h:201,r:20});assert.deepEqual(JSON.parse(JSON.stringify(painted.measured.get(b))),{w:0,h:0,r:0});assert.equal(painted.measured.get(vertical).w,120);
writes=false;styles=0;offsetReads=0;painted=null;dataset.generating='true';items.set(a,{kind:'mes'});callback([entries[0]]);assert.equal(styles,0);assert.equal(offsetReads,0);assert.equal(painted,null);assert(late.has(a));assert.equal(timers,1);
console.log(JSON.stringify({passed:true,streamingRemainsDeferred:true,readsBeforeWrites:true,borderBoxReuse:true,hiddenZeroGeometry:true,verticalOrLegacyFallback:true}));

const offscreen = {matches:()=>false,querySelector:()=>null,classList:{contains:()=>false}};
const lastRow = {matches:()=>true};
const fixed = {w:350,h:120,r:20};
const ttItems = new Map([[offscreen,{kind:'mes',visible:false,lastBox:fixed}],[lastRow,{kind:'mes',visible:true}]]);
const queued = new Set(), updates = [], paints = [];
const pendingPanels = new Set();
const resizeTT = vm.runInNewContext('(entries=>{'+body+'})',{
    viewportTimer:1,pendingPanels,mobilePerformance:true,ttMobile:true,androidHost:true,devicePixelRatio:3,largeWebViewMessage:({height})=>height>2000,
    items:ttItems,document:{body:{dataset:{generating:'true'}}},
    measure:()=>fixed, messageRendering:{resize(el){updates.push(el)}},
    paintMany(list){paints.push(...list)},flickerCapture:null,
    mesLate:queued,mesLateTimer:0,MES_STREAM_GAP:250,flushMesLate(){},setTimeout(){return 1},
});
resizeTT([offscreen,lastRow].map(target=>({target,contentRect:{height:120,width:350}})));
assert.deepEqual(updates,[offscreen,lastRow]);
assert.deepEqual([...queued],[lastRow]);
assert.deepEqual(paints,[]);
ttItems.get(offscreen).lastBox = {...fixed,h:180};
resizeTT([{target:offscreen,contentRect:{height:120,width:350}}]);
assert.deepEqual(paints,[offscreen]);
const old = ttItems.get(offscreen);
old.renderPath = 'web-compatible';
const resizeHistory = () => resizeTT([{target:offscreen,contentRect:{height:120,width:350}}]);
resizeHistory();
assert.equal(old.lastBox.h,120);
assert.equal(paints.length,1,'Offscreen tint does not depend on the text height');
old.lastBox = {...fixed,h:200};
fixed.h = 2400;
resizeHistory();
assert.equal(paints.length,2,'Crossing the large-message threshold needs a new surface');
fixed.h = 150;
old.visible = true;
resizeHistory();
assert.equal(paints.length,3,'Visible messages must repaint');

const popup = {matches:()=>true}, preset = {};
ttItems.set(popup,{kind:'panel',visible:true,renderPath:'blur'});
ttItems.set(preset,{kind:'clearPanel',visible:true,renderPath:'physical-wallpaper'});
const resizePanels = height => resizeTT([popup,preset].map(target=>({target,contentRect:{height,width:350}})));
for (const height of [620,550,490,420]) resizePanels(height);
assert.deepEqual([...pendingPanels],[preset]);
assert.equal(paints.length,3,'A keyboard transition must not repaint either panel');
resizePanels(0);
assert.deepEqual(paints.slice(3),[popup,preset],'Hidden panels still release their resources');
ttItems.get(popup).visible = false;
ttItems.get(preset).visible = false;
resizePanels(620);
assert.deepEqual(paints.slice(5),[popup,preset],'Reopened panels must get their first visible paint');
