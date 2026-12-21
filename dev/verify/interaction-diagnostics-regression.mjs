import assert from'node:assert/strict';import{createInteractionDiagnostics}from'../../interaction-diagnostics.js';
const target=()=>{const listeners=new Map();return{addEventListener(k,f){if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f)},removeEventListener(k,f){listeners.get(k)?.delete(f)},emit(k,event={}){for(const fn of [...listeners.get(k)||[]])fn(event)},count:()=>[...listeners.values()].reduce((n,s)=>n+s.size,0)}};
let now=0,serial=0,finished=0;const frames=new Map(),timers=new Map(),doc=Object.assign(target(),{hidden:false}),vv=Object.assign(target(),{height:778,offsetTop:0,scale:1}),win=Object.assign(target(),{innerWidth:402,innerHeight:778,visualViewport:vv,performance:{now:()=>now},requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id},cancelAnimationFrame:id=>frames.delete(id),setTimeout:fn=>{const id=++serial;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id)}),capture=createInteractionDiagnostics({win,doc,snapshot:()=>({fixedNumericField:42}),onFinish:()=>finished++});
assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0,'No passive background sampling before opt-in');assert(capture.start());assert.equal(capture.start(),false);const advance=ms=>{now+=ms;const batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn(now))};advance(10);advance(16);advance(20);advance(60);const ball={closest:s=>s==='#ilg-ball'},event={pointerId:4,target:ball,text:'PRIVATE_SAMPLE_TEXT',url:'PRIVATE_URL'};doc.emit('pointerdown',event);doc.emit('pointermove',event);doc.emit('pointermove',{...event,pointerId:5});doc.emit('pointerup',event);doc.emit('scroll',{target:{id:'chat'}});doc.emit('input',{target:{id:'send_textarea',value:'PRIVATE_DRAFT'}});doc.emit('focusin',{target:{id:'send_textarea'}});vv.height=410;vv.emit('resize');vv.offsetTop=40;vv.emit('scroll');vv.height=778;vv.emit('resize');const result=capture.stop();assert.equal(result.frameIntervals.samples,3);assert.equal(result.frameIntervals.maxMs,60);assert.equal(result.frameIntervals.over50ms,1);assert.equal(result.frameIntervals.p95Ms,60);assert.equal(result.events.ballDrags,1);assert.equal(result.events.ballMoves,1);assert.equal(result.events.composerInputs,1);assert.equal(result.events.composerFocuses,1);assert.equal(result.events.visualResizes,2);assert.deepEqual(result.viewportRange.visualHeight,{min:410,max:778});assert.equal(result.longTasks.supported,false);assert(!/PRIVATE/.test(JSON.stringify(result)));assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0,'Finish removes all capture work');assert.equal(finished,1);assert.equal(capture.stop(),result);capture.start();advance(20);doc.hidden=true;doc.emit('visibilitychange');assert.equal(capture.report().reason,'hidden');assert.equal(frames.size+timers.size,0);assert.equal(capture.start(),false);doc.hidden=false;capture.start();const end=[...timers.values()][0];now+=15000;end();assert.equal(capture.report().reason,'timeout');assert.equal(frames.size+timers.size,0);capture.start();capture.destroy();assert.equal(capture.report(),null);assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0);console.log(JSON.stringify({passed:true,optInOnly:true,boundedHistogram:true,manualAndTimeout:true,hiddenStops:true,viewportRange:true,dragCounts:true,noTextOrURLs:true,unsupportedLongTasks:true,cleanup:true}));

// A capture must retain the action/state surrounding a stall, without event payloads.
doc.hidden=false;let state=0;
const detail=createInteractionDiagnostics({win,doc,snapshot:()=>({stage:state})});
assert(detail.start({scenario:'appearance'}));
advance(16);state=1;advance(1100);
assert.equal(typeof detail.mark,'function','Appearance and recovery need structured capture markers');
assert.equal(detail.mark('appearance-request',{mode:'dark',url:'PRIVATE_URL',text:'PRIVATE_TEXT'}),true);
doc.emit('click',{target:{closest:s=>s==='#ilg-tone-button'}});
advance(120);detail.mark('appearance-result',{mode:'dark',outcome:'dispatched'});
const v2=detail.stop();assert.equal(v2.format,'nvwa-interaction-2');assert.equal(v2.scenario,'appearance');
assert(v2.checkpoints.some(x=>x.state.stage===1),'Intermediate state is retained');
assert(v2.timeline.some(x=>x.type==='appearance-request'&&x.mode==='dark'));
assert(v2.windows.some(x=>x.frames.maxMs>=1100),'The slow second remains identifiable');
assert(v2.coverage.observed.appearanceAttempt);assert(!v2.coverage.observed.composerInput);
assert(v2.stalls.length>0);assert(!/PRIVATE/.test(JSON.stringify(v2)));
assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0);
console.log('PASS time-correlated checkpoints, stalls, coverage and safe markers');

// Bounded logs, interrupted drags, and observer records still waiting at stop.
const caps=createInteractionDiagnostics({win,doc});caps.start({scenario:'PRIVATE_SCENARIO'});
for(let i=0;i<300;i++)caps.mark('appearance-request',{mode:'light',url:'PRIVATE_URL'});
assert.equal(caps.mark('PRIVATE_EVENT',{mode:'dark'}),false);
doc.emit('pointerdown',{pointerId:9,target:ball});advance(24);doc.emit('pointercancel',{type:'pointercancel',pointerId:9});
win.emit('error',{type:'error',error:new TypeError('PRIVATE_ERROR_MESSAGE'),filename:'PRIVATE_URL'});
win.emit('unhandledrejection',{type:'unhandledrejection',reason:new Error('PRIVATE_REJECTION')});
doc.emit('compositionstart',{type:'compositionstart',target:{id:'send_textarea'},data:'PRIVATE_INPUT'});
doc.emit('compositionend',{type:'compositionend',target:{id:'send_textarea'},data:'PRIVATE_INPUT'});
win.emit('pagehide');const bounded=caps.report();assert.equal(bounded.scenario,'general');assert.equal(bounded.reason,'pagehide');assert.equal(bounded.timeline.length,80);assert(bounded.quality.droppedMarkers>0);assert.equal(bounded.drags[0].reason,'cancel');assert.equal(bounded.events.runtimeErrors,1);assert.equal(bounded.events.unhandledRejections,1);assert(!/PRIVATE/.test(JSON.stringify(bounded)));
let disconnected=0;const pending=[];win.PerformanceObserver=class{static supportedEntryTypes=['longtask','event'];constructor(cb){this.cb=cb;pending.push(this)}observe(options){this.options=options;this.rows=[]}takeRecords(){const rows=this.rows;this.rows=[];return rows}disconnect(){disconnected++}};
const observers=createInteractionDiagnostics({win,doc});observers.start();
pending.find(x=>x.options.type==='longtask').rows.push({startTime:now+1,duration:99,attribution:'PRIVATE_ATTRIBUTION'});
pending.find(x=>x.options.type==='event').rows.push({startTime:now+1,duration:80,processingStart:now+25,processingEnd:now+40,name:'PRIVATE_EVENT_NAME',target:{closest:()=>false},key:'PRIVATE_KEY'});
const composerEvent={target:{closest:s=>s==='#send_textarea'},key:'PRIVATE_KEY',data:'PRIVATE_INPUT'};
const eventRows=pending.find(x=>x.options.type==='event').rows;
for(let i=0;i<12;i++) {
    eventRows.push({...composerEvent,name:'contextmenu',startTime:now+1,duration:520,processingStart:now+517,processingEnd:now+518});
    eventRows.push({...composerEvent,name:'keydown',startTime:now+5,duration:48+i,processingStart:now+12,processingEnd:now+16});
}
advance(600);const observed=observers.stop();
assert.equal(observed.inputTiming.composerMenus.length,8);
assert.equal(observed.inputTiming.composerMenus[0].handlerMs,1);
assert.equal(observed.inputTiming.composerEdits.length,8);
assert.equal(observed.inputTiming.composerEdits[0].durationMs,59);
assert.equal(observed.longTasks.count,1);assert.equal(observed.longTasks.maxMs,99);assert.equal(observed.inputTiming.count,25);assert.equal(observed.inputTiming.maxDelayMs,516);assert.equal(disconnected,2);assert(!/PRIVATE/.test(JSON.stringify(observed)));delete win.PerformanceObserver;
assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0);
console.log('PASS capped records, error privacy, composition, cancellation, pagehide and observer draining');

// Report recurring browser failures without retaining private exception text or resource URLs.
const errorsCapture=createInteractionDiagnostics({win,doc});assert(errorsCapture.start());
for(const event of [
 {type:'error',message:'ResizeObserver loop completed with undelivered notifications.'},
 {type:'error',error:{name:'ReferenceError'},message:'PRIVATE_SAMPLE_TEXT'},
 {type:'error',target:{tagName:'IMG',src:'PRIVATE_URL'}},
 {type:'error',message:'Script error.'},
 {type:'unhandledrejection',reason:{name:'TypeError',message:'PRIVATE_SAMPLE_TEXT'}},
])win.emit(event.type,event);
const errorReport=errorsCapture.stop();assert.equal(errorReport.events.runtimeErrors,4);assert.equal(errorReport.events.unhandledRejections,1);
assert.deepEqual(errorReport.timeline.filter(e=>e.type==='page-error').map(e=>e.kind),['ResizeObserverLoop','ReferenceError','ResourceError','CrossOriginScriptError','TypeError']);
assert(!/PRIVATE|undelivered|src|stack/.test(JSON.stringify(errorReport)));
assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0);
console.log('PASS classified browser errors without exception text or resource URLs');

assert(capture.start({scenario:'typing'}));
advance(16);advance(1050);advance(1050);
const composer = {id:'send_textarea',value:'PRIVATE_DRAFT'};
doc.emit('input',{target:composer,inputType:'insertCompositionText',data:'PRIVATE_INPUT'});
doc.emit('input',{target:composer,inputType:'deleteContentBackward'});
doc.emit('input',{target:{id:'other'},inputType:'deleteContentBackward'});
doc.emit('scroll',{target:{id:'chat'}});
for(const type of ['select','copy','contextmenu']){
    doc.emit(type,{type,target:composer,clipboardData:{text:'PRIVATE_COPY'}});
    doc.emit(type,{type,target:{id:'other'}});
}
const typing = capture.stop();
assert.equal(typing.events.composerSelections,1);
assert.equal(typing.events.composerMenus,1);
assert.equal(typing.events.composerCopies,1);
assert.equal(typing.scenario,'typing');
assert.equal(typing.checkpoints.length,2,'Do not sample full page layout while typing');
assert.equal(typing.frameIntervals.samples,2);
assert.equal(typing.events.composerDeletes,1);
assert.deepEqual(typing.coverage.missing,[]);
assert(!JSON.stringify(typing).includes('PRIVATE'));
assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0);

const phases=[];
let hasDraft=true;
const comparison=createInteractionDiagnostics({win,doc,hasFocusedDraft:()=>hasDraft,onInputPhase:p=>phases.push(p)});
comparison.start({scenario:'inputGlass'});
for(let i=0;i<750;i++)advance(20);
const report=comparison.stop('timeout');
assert.deepEqual(phases,['original','light','original',null]);
assert.deepEqual(report.coverage.missing,[]);
assert.deepEqual(report.comparison.map(p=>p.meanMs),[20,20,20]);
assert.equal(report.checkpoints.length,2);
hasDraft=false;
comparison.start({scenario:'inputGlass'});
advance(5600);
assert.equal(phases.at(-1),'original');
hasDraft=true;
for(let i=0;i<175;i++)advance(20);
assert.equal(phases.at(-1),'light');
doc.hidden=true;doc.emit('visibilitychange');doc.hidden=false;
assert.equal(phases.at(-1),null);
assert.deepEqual(comparison.report().coverage.missing,['focusedDraft']);
comparison.start({scenario:'inputGlass'});
comparison.destroy();
assert.equal(phases.at(-1),null);
assert.equal(doc.count()+win.count()+vv.count()+frames.size+timers.size,0);
console.log('PASS TT composer comparison timing and interrupted capture cleanup');

hasDraft=false;
comparison.start({scenario:'inputGlass'});
advance(4000);
hasDraft=true;
for(let i=0;i<550;i++)advance(20);
const delayed=comparison.stop('timeout');
assert.deepEqual(delayed.coverage.missing,[]);
assert(delayed.comparison.every(p=>p.totalMs>3000 && p.totalMs<3300));
assert.equal(delayed.timeline.find(p=>p.type==='comparison-start').atMs,4020);
assert.equal(phases.at(-1),null);
