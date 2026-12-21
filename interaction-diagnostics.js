// Manual, bounded local capture. Retain only classified script modules, never full URLs, event text, keys or errors.
const SCENARIOS = ['general', 'appearance', 'rendering', 'keyboard', 'menus', 'typing', 'inputGlass'];
const MARKERS = new Set(['appearance-request', 'appearance-result', 'wallpaper-recovery']);
const ENUMS = {
    mode: ['light', 'dark', 'custom'],
    route: ['thumbnail', 'host-settings'],
    outcome: ['dispatched', 'unavailable', 'superseded'],
    phase: ['idle', 'checking', 'uploading', 'verifying', 'refreshing', 'ready', 'failed'],
};
const ERROR_NAMES = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'AbortError']);
const EVENTS = { composerFocuses:0, composerBlurs:0, ballDrags:0, ballMoves:0, chatScrolls:0, composerInputs:0, composerDeletes:0, composerSelections:0, composerMenus:0, composerCopies:0,
    windowResizes:0, orientationChanges:0, visualResizes:0, visualScrolls:0, appearanceClicks:0,
    compositionStarts:0, compositionEnds:0, runtimeErrors:0, unhandledRejections:0, optionsClicks:0, extensionMenuClicks:0 };
const cleanDetails = details => {
    const out = {};
    for (const [key, values] of Object.entries(ENUMS)) if (values.includes(details?.[key])) out[key] = details[key];
    if (/^(?:inventory|asset|upload)-http-\d{3}$|^(?:inventory-shape|asset-empty|verification-missing|request-timeout|request-failed|refresh-unavailable|chat-background-locked|native-api-unavailable|background-not-applied|native-selection-failed)$/.test(details?.code || '')) out.code = details.code;
    return out;
};
export function createInteractionDiagnostics({snapshot=()=>({}),onInputPhase=()=>{},hasFocusedDraft=()=>false,onFinish=()=>{},onProgress=()=>{},durationMs=15000,win=window,doc=document}={}) {
    const limit = Math.max(1000, Math.min(15000, Number(durationMs)||15000));
    let active=null, last=null, raf=0, timer=0, observers=[];
    const now = () => win.performance.now();
    const elapsed = data => Math.max(0, Math.round(now()-data.started));
    const notify = (fn, value) => { try { fn(value); } catch { /* UI must not break capture cleanup. */ } };
    const safeSnapshot = () => { try { return snapshot(); } catch { return {unavailable:true}; } };
    const percentile = (hist,n,p) => { if(!n)return null;let sum=0;for(let i=0;i<hist.length;i++){sum+=hist[i];if(sum>=Math.ceil(n*p))return i===255?'255+':i;}return null; };
    function bucket(data, at=elapsed(data)) {
        const second=Math.min(14,Math.floor(at/1000));
        return data.windows[second] ||= {second,frames:{samples:0,totalMs:0,maxMs:0,over50ms:0},events:{},longTasks:{count:0,maxMs:0},longAnimationFrames:{count:0,maxMs:0}};
    }
    function record(type, details={}) {
        if(!active)return false;
        if(active.timeline.length<80)active.timeline.push({atMs:elapsed(active),type,...details});else active.droppedMarkers++;
        return true;
    }
    function checkpoint() {
        if(!active||active.checkpoints.length>=17)return;
        const start=now(),data=active,state=safeSnapshot();
        data.snapshotCostMs+=Math.max(0,now()-start);
        data.checkpoints.push({atMs:elapsed(data),state});
    }
    const count = key => { if(active){active.events[key]++;const events=bucket(active).events;events[key]=(events[key]||0)+1;} };
    function viewport() {
        if(!active)return;
        for(const [key,value] of Object.entries({width:win.innerWidth,height:win.innerHeight,visualHeight:win.visualViewport?.height,visualOffsetTop:win.visualViewport?.offsetTop,visualScale:win.visualViewport?.scale})) {
            if(!Number.isFinite(value))continue;
            const range=active.viewportRange[key];
            if(range){range.min=Math.min(range.min,value);range.max=Math.max(range.max,value);}else active.viewportRange[key]={min:value,max:value};
        }
    }
    function finishDrag(reason) {
        if(!active?.drag)return;
        const drag=active.drag;active.drag=null;
        const value={startMs:drag.startMs,durationMs:Math.max(0,elapsed(active)-drag.startMs),moves:drag.moves,reason};
        if(active.drags.length<12)active.drags.push(value);else active.droppedDrags++;
        record('ball-drag-end',{reason});
    }
    const role = target => {
        for(const [selector,name] of [['#options_button, #options','options-menu'],['#extensionsMenuButton, #extensionsMenu','extensions-menu'],['#ilg-ball','ball'],['#send_textarea','composer'],['#ilg-tone-button, #ilg-appearance-panel','appearance'],['#ilg-capture-badge, #ilg-interaction-diagnostics','capture'],['#chat','chat']]) {
            if(target?.closest?.(selector))return name;
        }
        return 'other';
    };
    function processLongTasks(entries) {
        if(!active)return;
        for(const e of entries){if(!Number.isFinite(e.duration)||!Number.isFinite(e.startTime)||e.startTime<active.started)continue;
            active.longCount++;active.longMax=Math.max(active.longMax,e.duration);
            const b=bucket(active,e.startTime-active.started);b.longTasks.count++;b.longTasks.maxMs=Math.max(b.longTasks.maxMs,e.duration);
        }
    }
    function processEventTiming(entries) {
        if(!active)return;
        for(const e of entries){if(!Number.isFinite(e.startTime)||e.startTime<active.started||!Number.isFinite(e.duration)||!Number.isFinite(e.processingStart))continue;
            const delay=Math.max(0,e.processingStart-e.startTime),handler=Math.max(0,(Number(e.processingEnd)||e.processingStart)-e.processingStart);
            active.inputTiming.count++;active.inputTiming.maxDelayMs=Math.max(active.inputTiming.maxDelayMs,delay);active.inputTiming.maxDurationMs=Math.max(active.inputTiming.maxDurationMs,e.duration);
            const event=['keydown','keyup','beforeinput','input','compositionstart','compositionend','pointerdown','pointerup','click','contextmenu','select','copy'].includes(e.name)?e.name:'other';
            const sample={atMs:Math.round(e.startTime-active.started),role:role(e.target),event,durationMs:Math.round(e.duration),inputDelayMs:Math.round(delay),handlerMs:Math.round(handler),afterHandlerMs:Math.round(Math.max(0,e.duration-delay-handler))};
            // On Android a contextmenu can inherit the start time of the press.
            // Keep those samples separately so they cannot hide slow key events.
            if (event==='contextmenu' && sample.role==='composer') {
                const menus=active.inputTiming.composerMenus;
                if (menus.length<8) menus.push(sample);
            }
            if (sample.role==='composer' && ['keydown','keyup','beforeinput','input'].includes(event)) {
                const keys=active.inputTiming.composerEdits;
                keys.push(sample);
                keys.sort((a,b)=>b.durationMs-a.durationMs);
                if (keys.length>8) keys.pop();
            }
            active.inputTiming.slowest.push(sample);active.inputTiming.slowest.sort((a,b)=>b.durationMs-a.durationMs);active.inputTiming.slowest.length=Math.min(8,active.inputTiming.slowest.length);
        }
    }
    function scriptSource(raw) {
        if (!raw) return {owner:'unattributed',module:''};
        try {
            const origin=win.location?.origin,source=new URL(raw,origin);
            if (!origin || source.origin!==origin) return {owner:'external',module:''};
            const pathname=source.pathname,match=/^\/scripts\/extensions\/third-party\/([\w-]{1,64})\/(?:[\w.-]+\/)*([\w.-]{1,96}\.m?js)$/.exec(pathname);
            if(match)return {owner:match[1]==='ios-liquid-glass'?'nvwa':'third-party',module:match[1]+'/'+match[2]};
            if(pathname==='/script.js'||/^\/(?:scripts|lib)\/(?:[\w.-]+\/)*[\w.-]{1,96}\.m?js$/.test(pathname))return {owner:'sillytavern',module:pathname.slice(1).slice(-120)};
        } catch { /* Opaque or invalid script identifiers remain unattributed. */ }
        return {owner:'unattributed',module:''};
    }
    function processLongFrames(entries) {
        if(!active)return;
        const stats=active.longAnimationFrames,number=value=>Number.isFinite(value)&&value>=0?value:0,round=value=>+number(value).toFixed(2);
        for(const e of entries){
            if(!Number.isFinite(e.startTime)||e.startTime<active.started||!Number.isFinite(e.duration)||e.duration<=0)continue;
            stats.count++;stats.maxMs=Math.max(stats.maxMs,round(e.duration));stats.totalBlockingMs=round(stats.totalBlockingMs+number(e.blockingDuration));
            const b=bucket(active,e.startTime-active.started);b.longAnimationFrames.count++;b.longAnimationFrames.maxMs=Math.max(b.longAnimationFrames.maxMs,round(e.duration));
            const rows=Array.from(e.scripts||[]);stats.droppedScriptSamples+=Math.max(0,rows.length-64);const scripts=[];
            for(const item of rows.slice(0,64)){
                const source=scriptSource(item.sourceURL),durationMs=round(item.duration),forcedStyleAndLayoutMs=round(item.forcedStyleAndLayoutDuration);
                const script={...source,durationMs,forcedStyleAndLayoutMs};scripts.push(script);
                stats.totalScriptMs=round(stats.totalScriptMs+durationMs);stats.attributedForcedLayoutMs=round(stats.attributedForcedLayoutMs+forcedStyleAndLayoutMs);
                let summary=stats.sources.find(s=>s.owner===source.owner&&s.module===source.module);
                if(!summary&&stats.sources.length<24){summary={...source,samples:0,totalMs:0,maxMs:0,forcedStyleAndLayoutMs:0};stats.sources.push(summary);}
                if(summary){summary.samples++;summary.totalMs=round(summary.totalMs+durationMs);summary.maxMs=Math.max(summary.maxMs,durationMs);summary.forcedStyleAndLayoutMs=round(summary.forcedStyleAndLayoutMs+forcedStyleAndLayoutMs);}
                else stats.droppedSourceSamples++;
            }
            scripts.sort((a,b)=>b.durationMs-a.durationMs);
            stats.slowest.push({atMs:Math.round(e.startTime-active.started),durationMs:round(e.duration),blockingMs:round(e.blockingDuration),scripts:scripts.slice(0,4)});
            stats.slowest.sort((a,b)=>b.durationMs-a.durationMs);stats.slowest.length=Math.min(8,stats.slowest.length);
        }
    }
    function compareInput(data, gap) {
        const ms=elapsed(data), ready=hasFocusedDraft();
        // Keep the capture bounded, but don't spend the first sample opening the keyboard.
        if (data.compareStart === undefined) {
            if (!ready || ms >= limit) return;
            data.compareStart=ms;
            record('comparison-start');
        }
        const phase=Math.min(2,Math.floor((ms-data.compareStart)*3/(limit-data.compareStart)));
        if (phase !== data.phase) {
            data.phase=phase;
            data.settleUntil=ms+500;
            notify(onInputPhase,data.comparison[phase].mode);
        }
        if (!ready || !data.ready) data.settleUntil=ms+500;
        data.ready=ready;
        if (!ready || ms<data.settleUntil || gap<=0 || ms>limit) return;
        const part=data.comparison[phase];
        part.samples++;
        part.totalMs+=gap;
        if (gap>34) part.over34ms++;
    }
    function cleanup() {
        if(raf)win.cancelAnimationFrame(raf);raf=0;win.clearTimeout(timer);timer=0;
        for(const {observer} of observers)observer.disconnect();observers=[];
        for(const [target,name,fn] of listeners)target?.removeEventListener(name,fn,true);
    }
    function finish(reason='manual') {
        if(!active)return last;
        for(const {observer,process} of observers){try{process(observer.takeRecords());}catch{ /* Some observers have no pending-record API. */ }}
        finishDrag(reason);viewport();checkpoint();
        const data=active;active=null;cleanup();
        if (data.comparison) {
            notify(onInputPhase,null);
            for (const part of data.comparison) {
                part.meanMs=part.samples?+(part.totalMs/part.samples).toFixed(1):null;
                part.totalMs=Math.round(part.totalMs);
            }
        }
        const duration=elapsed(data),observed={optionsMenu:data.events.optionsClicks>0,extensionsMenu:data.events.extensionMenuClicks>0,chatScroll:data.events.chatScrolls>0,ballDrag:data.events.ballDrags>0,composerInput:data.events.composerInputs>data.events.composerDeletes,composerDelete:data.events.composerDeletes>0,visualViewportChange:data.events.visualResizes>0,appearanceAttempt:data.events.appearanceClicks>0||data.appearanceAttempts>0,wallpaperRecovery:data.wallpaperAttempts>0};
        if(data.comparison) observed.focusedDraft=data.comparison.every(part=>part.totalMs>=1500 && part.samples>=10);
        const expected={inputGlass:['focusedDraft'],typing:['composerInput','composerDelete','chatScroll'],menus:['optionsMenu','extensionsMenu'],general:['chatScroll','ballDrag','composerInput'],appearance:['appearanceAttempt'],rendering:['chatScroll'],keyboard:['composerInput','ballDrag','visualViewportChange']}[data.scenario];
        const notes=[];if(reason!=='timeout')notes.push('ended-early');if(data.frames<5)notes.push('too-few-frame-samples');
        if(!data.longAnimationFrames.supported)notes.push('long-animation-frame-api-unavailable');if(!data.longTaskSupport)notes.push('longtask-api-unavailable');if(!data.inputTiming.supported)notes.push('event-timing-api-unavailable');
        last={comparison:data.comparison,format:'nvwa-interaction-2',scenario:data.scenario,reason,durationMs:duration,
            frameIntervals:{samples:data.frames,meanMs:data.frames?+(data.sum/data.frames).toFixed(2):null,p50Ms:percentile(data.hist,data.frames,.5),p95Ms:percentile(data.hist,data.frames,.95),maxMs:+data.max.toFixed(2),over34ms:data.over34,over50ms:data.over50,over100ms:data.over100},
            events:{...data.events},viewportRange:data.viewportRange,longTasks:{supported:data.longTaskSupport,count:data.longCount,maxMs:+data.longMax.toFixed(2)},inputTiming:data.inputTiming,longAnimationFrames:data.longAnimationFrames,
            start:data.start,end:data.checkpoints.at(-1)?.state||safeSnapshot(),checkpoints:data.checkpoints,timeline:data.timeline,
            windows:data.windows.filter(Boolean).map(b=>({...b,frames:{...b.frames,meanMs:b.frames.samples?+(b.frames.totalMs/b.frames.samples).toFixed(2):null}})),stalls:data.stalls,drags:data.drags,
            coverage:{observed,missing:expected.filter(key=>!observed[key])},quality:{fullDuration:reason==='timeout'&&duration>=limit-100,notes,droppedMarkers:data.droppedMarkers,droppedDrags:data.droppedDrags,snapshots:data.checkpoints.length,snapshotCostMs:+data.snapshotCostMs.toFixed(2)},
            interpretation:'Page callback gaps and optional slow event timings; not display refresh rate, flicker detection, GPU frames, end-to-end touch latency or INP. Script modules are attribution hints, not proof of root cause. Snapshot overhead is included.'};
        notify(onFinish,last);return last;
    }
    function frame(t) {
        if(!active)return;
        const data=active;
        if(data.previous!==null){const gap=t-data.previous;if(gap>=0&&Number.isFinite(gap)){
            data.frames++;data.sum+=gap;data.max=Math.max(data.max,gap);data.hist[Math.min(255,Math.round(gap))]++;
            if(gap>34)data.over34++;if(gap>50)data.over50++;if(gap>100)data.over100++;
            const b=bucket(data);b.frames.samples++;b.frames.totalMs+=gap;b.frames.maxMs=Math.max(b.frames.maxMs,gap);if(gap>50)b.frames.over50ms++;
            if(gap>50){data.stalls.push({atMs:elapsed(data),gapMs:+gap.toFixed(2),during:data.drag?'ball-drag':data.composing?'composition':data.focused?'composer':'page'});data.stalls.sort((a,b)=>b.gapMs-a.gapMs);data.stalls.length=Math.min(8,data.stalls.length);}
        }}
        if(data.comparison) compareInput(data,data.previous===null?0:t-data.previous);
        data.previous=t;
        // Full snapshots read live geometry and can themselves delay the IME.
        // Timing windows and viewport counters still run throughout typing.
        if(!data.comparison && data.scenario !== 'typing' && elapsed(data)>=data.nextCheckpoint){checkpoint();data.nextCheckpoint=(Math.floor(elapsed(data)/1000)+1)*1000;notify(onProgress,{elapsedMs:elapsed(data),remainingMs:Math.max(0,limit-elapsed(data))});}
        raf=win.requestAnimationFrame(frame);
    }
    const focused=e=>{if(e.target?.id==='send_textarea'){count('composerFocuses');if(active)active.focused=true;record('composer-focus');}viewport();};
    const blurred=e=>{if(e.target?.id==='send_textarea'){count('composerBlurs');if(active)active.focused=false;record('composer-blur');}viewport();};
    const pointerDown=e=>{if(active&&e.target?.closest?.('#ilg-ball')){finishDrag('replaced');active.drag={id:e.pointerId,startMs:elapsed(active),moves:0};count('ballDrags');record('ball-drag-start');}};
    const pointerMove=e=>{if(active?.drag&&active.drag.id===e.pointerId){active.drag.moves++;count('ballMoves');}};
    const pointerUp=e=>{if(active?.drag&&active.drag.id===e.pointerId)finishDrag(e.type==='pointercancel'?'cancel':'up');};
    const scroll=e=>{if(e.target?.id==='chat'){if(active&&!active.events.chatScrolls)record('chat-scroll');count('chatScrolls');}};
    const input=e=>{
        if (!active || e.target?.id !== 'send_textarea') return;
        if (!active.events.composerInputs) record('composer-input');
        count('composerInputs');
        if (e.inputType?.startsWith('delete')) {
            if (!active.events.composerDeletes) record('composer-delete');
            count('composerDeletes');
        }
    };
    // Only count selection and menu signals. Never read the selection, its
    // bounds, clipboard data or text. Android may show its toolbar silently.
    const selection=e=>{
        if (active?.scenario!=='typing' || e.target?.id!=='send_textarea') return;
        const key=e.type==='copy'?'composerCopies':e.type==='contextmenu'?'composerMenus':'composerSelections';
        if (!active.events[key]) record('composer-'+e.type);
        count(key);
    };
    const composition=e=>{if(active&&e.target?.id==='send_textarea'){active.composing=e.type==='compositionstart';count(active.composing?'compositionStarts':'compositionEnds');record(active.composing?'composition-start':'composition-end');}};
    const clicked=e=>{if(e.target?.closest?.('#ilg-tone-button')){count('appearanceClicks');record('appearance-click');}if(e.target?.closest?.('#options_button')){count('optionsClicks');record('options-click');}if(e.target?.closest?.('#extensionsMenuButton')){count('extensionMenuClicks');record('extensions-menu-click');}};
    const runtimeError = event => {
        if (!active) return;
        const rejection = event.type === 'unhandledrejection';
        count(rejection ? 'unhandledRejections' : 'runtimeErrors');
        const name = (rejection ? event.reason : event.error)?.name;
        // Read only enough to classify; never retain messages, stacks, URLs or payloads.
        const kind = !rejection && /^ResizeObserver loop/.test(event.message || '') ? 'ResizeObserverLoop'
            : ERROR_NAMES.has(name) ? name
            : !rejection && ['SCRIPT','IMG','LINK','IFRAME','VIDEO','AUDIO','SOURCE'].includes(event.target?.tagName) ? 'ResourceError'
            : !rejection && event.message === 'Script error.' ? 'CrossOriginScriptError' : 'Other';
        record('page-error', { kind, source: rejection ? 'rejection' : 'error' });
    };
    const listeners=[[doc,'select',selection],[doc,'contextmenu',selection],[doc,'copy',selection],[doc,'pointerdown',pointerDown],[doc,'pointermove',pointerMove],[doc,'pointerup',pointerUp],[doc,'pointercancel',pointerUp],[doc,'scroll',scroll],[doc,'input',input],[doc,'click',clicked],[doc,'compositionstart',composition],[doc,'compositionend',composition],
        [doc,'visibilitychange',()=>{if(doc.hidden)finish('hidden');}],[doc,'focusin',focused],[doc,'focusout',blurred],
        [win,'pagehide',()=>finish('pagehide')],[win,'error',runtimeError],[win,'unhandledrejection',runtimeError],
        [win,'resize',()=>{count('windowResizes');viewport();}],[win,'orientationchange',()=>{count('orientationChanges');record('orientation-change');viewport();}],
        [win.visualViewport,'resize',()=>{count('visualResizes');viewport();}],[win.visualViewport,'scroll',()=>{count('visualScrolls');viewport();}]];
    return {
        start({scenario='general'}={}) {
            if(active||doc.hidden)return false;
            last=null;active={scenario:SCENARIOS.includes(scenario)?scenario:'general',started:now(),previous:null,nextCheckpoint:1000,frames:0,sum:0,max:0,hist:new Uint32Array(256),over34:0,over50:0,over100:0,drag:null,drags:[],droppedDrags:0,focused:false,composing:false,
                longTaskSupport:false,longCount:0,longMax:0,longAnimationFrames:{supported:false,count:0,maxMs:0,totalBlockingMs:0,totalScriptMs:0,attributedForcedLayoutMs:0,sources:[],slowest:[],droppedScriptSamples:0,droppedSourceSamples:0},inputTiming:{supported:false,thresholdMs:40,count:0,maxDelayMs:0,maxDurationMs:0,slowest:[],composerMenus:[],composerEdits:[]},viewportRange:{},events:{...EVENTS},windows:[],stalls:[],timeline:[],droppedMarkers:0,appearanceAttempts:0,wallpaperAttempts:0,checkpoints:[],snapshotCostMs:0};
            if(active.scenario==='inputGlass') {
                active.comparison=['original','light','original'].map(mode=>({mode,samples:0,totalMs:0,over34ms:0}));
                active.phase=0;
                notify(onInputPhase,'original');
            }
            checkpoint();active.start=active.checkpoints[0].state;viewport();record('capture-start');
            for(const [target,name,fn] of listeners)target?.addEventListener(name,fn,{capture:true,passive:true});
            for(const [type,process] of [['longtask',processLongTasks],['event',processEventTiming],['long-animation-frame',processLongFrames]]){
                let observer;
                try{if(win.PerformanceObserver?.supportedEntryTypes?.includes(type)){observer=new win.PerformanceObserver(list=>process(list.getEntries()));observer.observe({type,buffered:false,...(type==='event'?{durationThreshold:40}:{})});observers.push({observer,process});if(type==='longtask')active.longTaskSupport=true;else if(type==='event')active.inputTiming.supported=true;else active.longAnimationFrames.supported=true;}}catch{observer?.disconnect();}
            }
            raf=win.requestAnimationFrame(frame);timer=win.setTimeout(()=>finish('timeout'),limit);notify(onProgress,{elapsedMs:0,remainingMs:limit,typing:active.scenario==='typing',comparing:!!active.comparison});return true;
        },
        mark(type,details={}) {if(!active||!MARKERS.has(type))return false;if(type==='appearance-request')active.appearanceAttempts++;if(type==='wallpaper-recovery')active.wallpaperAttempts++;return record(type,cleanDetails(details));},
        stop:finish,report:()=>active?{recording:true,scenario:active.scenario,elapsedMs:elapsed(active)}:last,
        status:()=>({recording:!!active,hasResult:!!last,durationMs:limit}),
        destroy(){if(active){if(active.comparison)notify(onInputPhase,null);active=null;cleanup();}last=null;}
    };
}
