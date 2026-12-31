import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../../index.js',import.meta.url),'utf8');
const start=source.indexOf('// 输入框高度变化时同步底部留白'),end=source.indexOf('const keyboard =',start);assert(start>=0&&end>start);
let callback,height=54,writes=0,serial=0,scrollWrites=0;const frames=new Map(),styles=new Map(),chat={scrollHeight:1200,clientHeight:600};let top=600;Object.defineProperty(chat,'scrollTop',{get:()=>top,set:v=>{top=v;scrollWrites++}});
const form={get offsetHeight(){return height}},root={style:{getPropertyValue:key=>styles.get(key)||'',setProperty(key,value){styles.set(key,value);writes++}}};const context={browserST:false,mobilePerformance:true,ttAndroid:false,ttBoundedChat:()=>false,document:{getElementById:id=>id==='form_sheld'?form:chat},root,S:{enabled:true},ctx:{powerUserSettings:{auto_scroll_chat_to_bottom:false}},createMessageActions:()=>({}),createMessageRendering:()=>({}),createCardTextClarity:()=>({}),createMessageInfo:()=>()=>{},createDeleteSelection:()=>()=>{},items:new Map(),ro:{},ResizeObserver:class{constructor(fn){callback=fn}observe(){}},requestAnimationFrame(fn){const id=++serial;frames.set(id,fn);return id;}};
vm.runInNewContext(source.slice(start,end),context);
for(let i=0;i<100;i++)callback([]);assert.equal(writes,0,'ResizeObserver must not synchronously change layout');assert.equal(frames.size,1,'Burst resize notifications must coalesce into one update');
const flush=()=>{const batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn());};height=150;flush();assert.equal(styles.get('--ilg-form-h'),'150px');assert.equal(writes,1);callback([]);flush();assert.equal(writes,1,'An identical height must not rewrite root styles');
height=100;callback([]);height=180;callback([]);assert.equal(frames.size,1);flush();assert.equal(styles.get('--ilg-form-h'),'180px');assert.equal(scrollWrites,0,'Manual reading must not be forced to the bottom');
context.ctx.powerUserSettings.auto_scroll_chat_to_bottom=true;height=200;callback([]);flush();assert.equal(scrollWrites,1,'Host-enabled bottom following still works');
// Typed lengths must only be scoped on supported Android hosts. The chat,
// menus and tablet drawers all consume the measured height directly.
const ruleStyle={}, sheet={sheet:{cssRules:[{}, {style:ruleStyle}]},remove(){this.removed=true}};
context.CSS={registerProperty(){}};
context.document.createElement=()=>sheet;
context.document.head={append(){}};
context.browserST=true;
context.androidHost=false;
const selectStyle=()=>vm.runInNewContext('formHeightStyle()',context);
assert.equal(selectStyle(),root.style);
context.androidHost=true;
context.S.composerLayout='split';
context.S.refractMes=false;
assert.equal(selectStyle(),root.style);
context.S.refractMes=true;
assert.equal(selectStyle(),ruleStyle);
assert.match(sheet.textContent,/inherits: false; initial-value: 54px/);
for(const consumer of ['#chat','#qr--bar','#extensionsMenu','.options-content','.ilg-scrim-bottom','.drawer-content','.fillLeft','.fillRight','.ilg-recent']){
 assert(sheet.textContent.includes(consumer),consumer);
}
context.browserST=false;
context.ttAndroid=true;
assert.equal(selectStyle(),ruleStyle);
assert.match(sheet.textContent,/initial-value: 64px/);
sheet.sheet.cssRules=[];
assert.equal(selectStyle(),root.style);
assert(sheet.removed);
console.log(JSON.stringify({passed:true,noWritesInObserver:true,notificationsCoalesced:100,latestHeightWins:true,idempotent:true,hostScrollPreferencePreserved:true}));
