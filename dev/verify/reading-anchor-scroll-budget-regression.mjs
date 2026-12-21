// Execute the real reading-anchor controller with deterministic gesture frames.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {externalScrollControl,ttBoundedChat} from '../../chat-compat.js';
const source=fs.readFileSync(new URL('../../viewport.js',import.meta.url),'utf8');
let now=1000,uid=0,reads=0;const frames=new Map(),timers=new Map(),listeners=new Map();
const heights=Array(16).fill(300);
const chat={classList:{contains:()=>false},scrollTop:900,clientHeight:400,get scrollHeight(){reads++;return heights.reduce((a,b)=>a+b,0)},getBoundingClientRect(){reads++;return {top:0}},addEventListener(type,fn){listeners.set(type,fn)},removeEventListener(type){listeners.delete(type)}};
chat.children=heights.map((_,i)=>({isConnected:true,classList:{contains:c=>c==='mes'},getBoundingClientRect(){reads++;const top=heights.slice(0,i).reduce((a,b)=>a+b,0)-chat.scrollTop;return {top,bottom:top+heights[i]}}}));
const context={chat,ttBoundedChat,externalScrollControl,MutationObserver:class{observe(){}disconnect(){}},performance:{now:()=>now},getComputedStyle:()=>({paddingTop:'0'}),requestAnimationFrame:fn=>{const id=++uid;frames.set(id,fn);return id},cancelAnimationFrame:id=>frames.delete(id),setTimeout:(fn,delay)=>{const id=++uid;timers.set(id,{fn,at:now+delay});return id},clearTimeout:id=>timers.delete(id),ResizeObserver:class{observe(){}disconnect(){}},onViewportChange:()=>()=>{}};
vm.runInNewContext(source.slice(source.indexOf('export function createReadingAnchor')).replace('export function','function')+';globalThis.controller=createReadingAnchor({chat,enabled:()=>true});',context);
function frame(ms=16){now+=ms;for(const [id,t]of [...timers])if(t.at<=now){timers.delete(id);t.fn()}const pending=[...frames];frames.clear();for(const [,fn]of pending)fn();}
listeners.get('touchstart')({type:'touchstart'});reads=0;
for(let i=0;i<100;i++){chat.scrollTop=1000+i*10;listeners.get('scroll')({type:'scroll'});frame();}
const gestureReads=reads;
assert.equal(gestureReads,0,'Reading anchor forces geometry reads during every active scroll frame');
frame(400);assert(context.controller.anchor,'Capture the new reading point once the gesture settles');
const anchored=context.controller.anchor,oldOffset=anchored.offset,before=chat.scrollTop;heights[0]+=80;
listeners.get('load')({target:{tagName:'IMG'}});frame();
assert.equal(chat.scrollTop,before+80,'Stationary image growth must preserve the settled reading point');
assert.equal(anchored.el.getBoundingClientRect().top,oldOffset);
frame();listeners.get('touchstart')({type:'touchstart'});listeners.get('scroll')({type:'scroll'});context.controller.destroy();reads=0;frame(500);assert.equal(reads,0,'Destroy cancels the deferred reading capture');
// The host focuses the editor and selects the tail within the same click handler.
const microtasks=[];
let viewportChanged;
Object.assign(context,{
  document:{activeElement:null},vv:{height:400,offsetTop:0,scale:1},innerHeight:400,
  queueMicrotask:fn=>microtasks.push(fn),onViewportChange:fn=>{viewportChanged=fn;return ()=>{};},
});
vm.runInNewContext('globalThis.controller=createReadingAnchor({chat,enabled:()=>true,stableEdit:true});',context);
// Android tablet: a 51px top inset disappears with the chat already at scrollTop 0.
chat.scrollTop=0;
const firstRow=chat.children[0], bounds=firstRow.getBoundingClientRect;
firstRow.getBoundingClientRect=()=>({top:51,bottom:351});
context.controller.capture();
firstRow.getBoundingClientRect=bounds;
for(let i=0;i<32;i++) context.controller.restore();
assert.equal(chat.scrollTop,0);
assert.equal(context.controller.status().restores,0,'Do not repeatedly write an unreachable position');
assert.equal(context.controller.anchor,null);
const row=chat.children[4];
Object.assign(row,{parentElement:chat,matches:()=>false});
chat.getBoundingClientRect=()=>({top:0,bottom:chat.clientHeight});
chat.scrollTop=1200;
const editor={
  selectionStart:5000,scrollTop:4800,scrollHeight:5000,clientHeight:300,
  matches:()=>true,closest:()=>row,getBoundingClientRect:()=>({top:row.getBoundingClientRect().top+100}),
  setSelectionRange(start){this.selectionStart=start;},
};
listeners.get('click')({target:{closest:()=>({closest:()=>row})}});
chat.scrollTop=1500;
context.document.activeElement=editor;
listeners.get('focusin')({target:editor});
microtasks.shift()();
assert.equal(chat.scrollTop,1200,'Opening a long editor restores the row before paint');
assert.equal(editor.selectionStart,0);
assert.equal(editor.scrollTop,0);
frame();
// Android TT may mark the existing word as composing before the IME resizes.
listeners.get('compositionstart')?.({type:'compositionstart',target:editor});
chat.scrollTop=1362;
listeners.get('scroll')();
assert.equal(chat.scrollTop,1200,'Passive keyboard suggestions do not release the anchor');
chat.scrollTop=1510;
listeners.get('scroll')();
assert.equal(chat.scrollTop,1200,'TT delayed caret scroll is corrected in the same frame');
context.vv.height=170;
viewportChanged();
assert.equal(editor.getBoundingClientRect().top,126,'Keyboard leaves enough room for the first line');
listeners.get('wheel')({type:'wheel'});
chat.scrollTop=1550;
viewportChanged();frame();
assert.equal(chat.scrollTop,1550,'A user scroll immediately releases the opening anchor');
listeners.get('focusout')({target:editor});
context.vv.height=600;
for (const type of ['beforeinput','input']) {
    chat.scrollTop=1200;
    listeners.get('click')({target:{closest:()=>({closest:()=>row})}});
    listeners.get('focusin')({target:editor});microtasks.shift()();frame();
    listeners.get(type)({type,target:editor});
    chat.scrollTop=1362;listeners.get('scroll')();viewportChanged();frame();
    assert.equal(chat.scrollTop,1362,type+' lets the user take control without keydown');
    listeners.get('focusout')({target:editor});
}
context.controller.destroy();
// A compact TT window before and after the Android keyboard opens.
Object.assign(context,{innerWidth:360,innerHeight:592});
const styles = new Map(), classes = new Set();
context.CSS = {supports: (k,v) => k === 'overflow' && v === 'clip'};
chat.classList = {add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)};
editor.style = {setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)};
vm.runInNewContext('globalThis.controller=createReadingAnchor({chat,enabled:()=>true,stableEdit:true,androidTT:true});',context);
function openTT(){
    listeners.get('click')({target:{closest:()=>({closest:()=>row})}});
    listeners.get('focusin')({target:editor});
    microtasks.shift()();frame();
}
openTT();
assert.equal(styles.get('--ilg-edit-fit'),'168px');
context.innerHeight=317;
frame(800);
assert.equal(styles.size,0,'CSS controls the settled editor');
context.innerHeight=592;
openTT();
assert.equal(styles.get('--ilg-edit-fit'),'171px','Use the measured keyboard on subsequent edits');
listeners.get('focusout')({target:editor});
assert.equal(styles.size,0);
assert.equal(context.controller.status().guardedOpenings,0,'Never clip an existing reading offset');
// Android TT at the chat origin, with a second row immediately below the editor.
Object.assign(context,{innerHeight:758,innerWidth:350});
chat.scrollTop=0;
chat.clientHeight=context.vv.height=758;
const topRow=chat.children[0];
Object.assign(topRow,{parentElement:chat,matches:()=>false});
const previousEditor={...editor};
editor.closest=()=>topRow;
editor.getBoundingClientRect=()=>({top:topRow.getBoundingClientRect().top+285});
function openFirst() {
    listeners.get('click')({target:{closest:()=>({closest:()=>topRow})}});
    listeners.get('focusin')({target:editor});
    microtasks.shift()();frame();
    assert(classes.has('ilg-edit-start'));
}
openFirst();
chat.clientHeight=context.innerHeight=context.vv.height=476;
viewportChanged();
listeners.get('compositionstart')?.({type:'compositionstart',target:editor});
assert(classes.has('ilg-edit-start'),'The IME can suggest text before user input');
frame(149);
assert(classes.has('ilg-edit-start'),'Cover the editor entrance');
frame(1);
assert(!classes.size,'Resume native scrolling after the editor entrance');
frame(760);
chat.clientHeight=context.innerHeight=context.vv.height=758;
openFirst();
frame(760);
assert(!classes.size,'Normal scrolling resumes even without an input event');
for (const type of ['touchstart','wheel','pointerdown','beforeinput','input','keydown','focusout']) {
    chat.clientHeight=context.innerHeight=context.vv.height=758;
    openFirst();
    listeners.get(type)({type,target:editor});
    assert(!classes.size,type+' releases the opening guard synchronously');
    listeners.get('focusout')({target:editor});
}
openFirst();
chat.clientHeight=context.innerHeight=context.vv.height=300;
viewportChanged();
assert.equal(chat.scrollTop,29,'A taller keyboard still exposes the first editable line');
assert.equal(context.controller.status().lastEditorDelta,29);
assert(!classes.size);
listeners.get('focusout')({target:editor});
chat.clientHeight=context.innerHeight=context.vv.height=758;chat.scrollTop=0;
openFirst();context.controller.destroy();
assert(!classes.size,'Destroy removes the temporary chat style');
assert.equal(styles.size+timers.size,0,'No stale editor sizing on shutdown');
Object.assign(editor,previousEditor);
// iPhone TT: 402 x 778 layout remains fixed while the visual viewport pans.
let pan;
context.vv={height:778,offsetTop:0,scale:1,
    addEventListener(type,fn){if(type==='scroll')pan=fn;},
    removeEventListener(type,fn){if(type==='scroll'&&pan===fn)pan=null;},
};
context.innerHeight=778;
vm.runInNewContext('globalThis.controller=createReadingAnchor({chat,enabled:()=>true,stableEdit:true,iosViewport:true});',context);
chat.clientHeight=778;chat.scrollTop=1229;
listeners.get('click')({target:{closest:()=>({closest:()=>row})}});
listeners.get('focusin')({target:editor});microtasks.shift()();frame();
chat.scrollTop+=396;listeners.get('scroll')();
assert.equal(chat.scrollTop,1229,'iOS should undo only the incidental caret scroll');
context.vv.height=382;viewportChanged();context.vv.offsetTop=204;pan();
assert.equal(editor.getBoundingClientRect().top,212,'Visual-only pan exposes the first editable line');
listeners.get('compositionstart')({type:'compositionstart'});chat.scrollTop=1240;
context.vv.offsetTop=0;pan();viewportChanged();frame();
assert.equal(chat.scrollTop,1240,'IME composition releases the correction without a keydown');
listeners.get('focusout')({target:editor});frame(400);
chat.scrollTop=chat.scrollHeight-chat.clientHeight-30;context.controller.capture();
heights[0]+=396;viewportChanged();
assert.equal(context.controller.status().lastRestoreDelta,396,'Real layout growth keeps the reading position in the viewport frame');
frame();chat.clientHeight+=396;chat.scrollTop=chat.scrollHeight-chat.clientHeight;
const clamped=chat.scrollTop,restores=context.controller.status().restores;
for(let i=0;i<18;i++){viewportChanged();frame();}
assert.equal(chat.scrollTop,clamped,'Closing the keyboard cannot restore beyond the bottom');
assert.equal(context.controller.status().restores,restores,'No repeated writes to a clamped scroll range');
assert.equal(context.controller.anchor,null);context.controller.destroy();assert.equal(pan,null);

console.log(JSON.stringify({passed:true,iosPan:true,iosClamp:true,imeRelease:true,gestureFrames:100,geometryReadsDuringGesture:gestureReads,idleCapture:true,stationaryImageGrowth:true,destroyCancelsIdleCapture:true,longEditRestored:true,keyboardReflow:true,manualScrollWins:true}));
