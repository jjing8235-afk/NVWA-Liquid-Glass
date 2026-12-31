// One launcher for native chat, extension and quick-reply menus. Host action nodes stay in place.
export function createComposerTools({root, messageCount}) {
    const doc=root.ownerDocument, win=doc.defaultView, slots=new Map(), ownedRows=new Set(), ownedGroups=new Set();
    const panes=['chat','tools','quick'], labels={chat:'聊天',tools:'扩展',quick:'快捷'};
    let enabled=false,classic=false,pane='chat',routing=false,plus=null,wand=null,saved=[],focusFrame=0,rowsFrame=0;
    let quickTrigger=null;
    let tabSlide=null, gesture=null;
    const reduceMotion=win.matchMedia('(prefers-reduced-motion: reduce)');
    const menu=kind=>doc.getElementById(kind==='chat'?'options':kind==='tools'?'extensionsMenu':'qr--bar');
    const content=kind=>kind==='chat'?doc.querySelector('#options .options-content'):menu(kind);
    const trigger=kind=>kind==='chat'?plus:kind==='tools'?wand:doc.getElementById('ilg-qr-toggle');
    const visible=kind=>kind==='quick'?root.classList.contains('ilg-qr-open')&&!!menu(kind):!!menu(kind)&&menu(kind).style.display!=='none'&&!menu(kind).hidden;
    const available=kind=>!!menu(kind)&&!!trigger(kind)&&(kind!=='quick'||root.classList.contains('ilg-qrfold'));
    // A single empty glass surface under the three native menus and the input.
    // Do not move host controls or make the form itself a filtered containing block.
    let sheet, dock, tabs, sizing, resizeFrame = 0, pull = null;
    let reveal = [], extent = 0;
    const edge = 30, headerHeight = 62;
    function measureSheet() {
        resizeFrame = 0;
        if (!sheet || sheet.hidden) return;
        const r = dock.getBoundingClientRect();
        const vv = win.visualViewport;
        const safeTop = Math.max(58, (vv?.offsetTop || 0) + 16);
        extent = Math.round(Math.max(0,Math.min(402, r.top - safeTop)));
        const width = Math.min(r.width, 680);
        const parent = sheet.parentElement.getBoundingClientRect();
        const geometry = {
            '--ilg-sheet-x': r.left, '--ilg-sheet-y': r.top - extent,
            '--ilg-sheet-w': width, '--ilg-sheet-h': extent,
            '--ilg-sheet-input': r.height, '--ilg-sheet-local-x': r.left - parent.left,
            '--ilg-sheet-local-y': r.top - parent.top - extent,
        };
        for (const [name,value] of Object.entries(geometry)) {
            const px = value+'px';
            if (root.style.getPropertyValue(name) !== px) root.style.setProperty(name,px);
        }
        sheet.classList.toggle('ilg-sheet-wide',width < r.width - 1);
    }
    function scheduleSheet() {
        if (sheet && !sheet.hidden && !resizeFrame) resizeFrame = win.requestAnimationFrame(measureSheet);
    }
    function syncSheet(open) {
        if (!sheet || !dock || sheet.hidden === !open) return;
        sheet.hidden = tabs.hidden = !open;
        root.classList.toggle('ilg-sheet-open',open);
        if (open) {
            measureSheet();
            sizing.observe(dock);
            sizing.observe(sheet.parentElement);
            win.addEventListener('resize',scheduleSheet);
            win.visualViewport?.addEventListener('resize',scheduleSheet);
            win.visualViewport?.addEventListener('scroll',scheduleSheet);
        } else {
            cancelReveal();
            if (pull) clearPull(pull.el);
            pull = null;
            sizing.disconnect();
            win.removeEventListener('resize',scheduleSheet);
            win.visualViewport?.removeEventListener('resize',scheduleSheet);
            win.visualViewport?.removeEventListener('scroll',scheduleSheet);
            win.cancelAnimationFrame(resizeFrame);
            resizeFrame = 0;
        }
    }
    function mountSheet() {
        dock = doc.getElementById('nonQRFormItems');
        sheet = doc.createElement('div');
        sheet.id = 'ilg-sheet';
        sheet.hidden = true;
        sheet.append(doc.createElement('span'));
        sheet.setAttribute('aria-hidden','true');
        dock.parentElement.insertBefore(sheet,dock);
        tabs = createTabs();
        tabs.hidden = true;
        doc.body.append(tabs);
        sizing = new win.ResizeObserver(scheduleSheet);
    }
    function unmountSheet() {
        syncSheet(false);
        sheet?.remove();
        tabs?.remove();
        sheet = dock = tabs = sizing = null;
        for (const key of ['x','y','w','h','input','local-x','local-y']) root.style.removeProperty('--ilg-sheet-'+key);
    }
    function cancelReveal() {
        preview?.rise?.cancel();
        for (const a of reveal) a.cancel();
        reveal = [];
        closing = false;
    }
    function openFraction() {
        if (!reveal.length) return 1;
        const cut = parseFloat(win.getComputedStyle(sheet).clipPath.split('(')[1]);
        return Number.isFinite(cut) && extent ? 1 - cut/extent : 1;
    }
    function maskAt(fraction,glass) {
        const cut = Math.max(0,(1-fraction)*extent);
        const left = glass && root.classList.contains('ilg-composer-split') ? Math.max(0,1-3*fraction)*64 : 0;
        if (!glass) return 'inset(0px 0px '+cut+'px 0px round 30px 30px 0px 0px)';
        return 'inset('+cut+'px 0px 0px '+left+'px round '+edge+'px '+edge+'px 28px 28px)';
    }
    const pullOffset = f => '0 '+((1-f)*extent)+'px';
    // Preserve the native input and its layout. Fade only the two empty glass
    // planes as the sheet grows over the gap beside the launcher.
    function inputPlanes() {
        return sheet.classList.contains('ilg-sheet-wide') ? [] :
            [...dock.querySelectorAll(':scope > .ilg-composer-glass')];
    }
    const blend = f => Math.min(1,Math.max(0,f*3));
    function headerFrame(f) {
        const cut = Math.max(0,headerHeight-extent*f);
        return {translate:pullOffset(f), opacity:blend(f), clipPath:'inset(0 0 '+cut+'px)'};
    }
    function paintPull(el,fraction) {
        Object.assign(tabs.style,headerFrame(fraction));
        const planes = inputPlanes();
        if (planes.length) sheet.style.opacity = blend(fraction);
        for (const plane of planes) plane.style.opacity = 1-blend(fraction);
        el.style.opacity = blend(fraction);
        el.style.translate = sheet.firstChild.style.translate = pullOffset(fraction);
        el.style.clipPath = maskAt(fraction,false);
        sheet.style.clipPath = maskAt(fraction,true);
    }
    function clearPull(el) {
        el?.style.removeProperty('opacity');
        el?.style.removeProperty('translate');
        sheet.firstChild.style.removeProperty('translate');
        el?.style.removeProperty('clip-path');
        sheet?.style.removeProperty('clip-path');
        sheet.style.removeProperty('opacity');
        for (const plane of dock.querySelectorAll(':scope > .ilg-composer-glass')) plane.style.removeProperty('opacity');
        for (const prop of ['translate','clip-path','opacity']) tabs.style.removeProperty(prop);
    }
    function wirePull(bar) {
        const grip = doc.createElement('span');
        grip.className = 'ilg-sheet-grip';
        grip.setAttribute('aria-hidden','true');
        bar.prepend(grip);
        grip.addEventListener('pointerdown',event=>{
            if (!event.isPrimary || event.button || swipe || gesture || pull || closing) return;
            const kind = panes.find(visible);
            const el = kind && content(kind);
            if (!el || el.closest('[inert]')) return;
            pull = {id:event.pointerId,el,y:event.clientY,start:openFraction(),dy:0,speed:0,time:event.timeStamp};
            stopSlide();
            cancelReveal();
            if (motionAllowed()) paintPull(el,pull.start);
            grip.setPointerCapture(event.pointerId);
        });
        // The grip already handles taps and flings via pointer events. A native
        // fling here can consume the next tap on the launcher in Chromium.
        grip.addEventListener('touchstart',event=>{
            if (pull && event.touches.length === 1 && event.cancelable) event.preventDefault();
        },{passive:false});
        grip.addEventListener('pointermove',event=>{
            if (pull?.id !== event.pointerId) return;
            const dy = Math.max(0,event.clientY-pull.y);
            const elapsed = event.timeStamp-pull.time;
            if (elapsed > 0) {
                const weight = 1-Math.exp(-elapsed/28);
                const sample = (dy-pull.dy)/elapsed;
                if (sample*pull.speed < 0) pull.speed = 0;
                pull.speed += weight*(sample-pull.speed);
                pull.time = event.timeStamp;
            }
            pull.dy = dy;
            if (Math.abs(event.clientY-pull.y)>5) pull.moved = true;
            pull.fraction = Math.max(0,pull.start-pull.dy/Math.max(extent,1));
            if (motionAllowed()) paintPull(pull.el,pull.fraction);
        });
        function finish(event) {
            if (pull?.id !== event.pointerId) return;
            const g = pull;
            pull = null;
            clearPull(g.el);
            const speed = event.type === 'pointerup' && event.timeStamp-g.time < 80 ? g.speed : 0;
            const close = event.type === 'pointerup' && ((g.dy > Math.min(95,extent*.28) && speed > -.45) ||
                (g.dy>32 && speed>.55) || !g.moved);
            const kind = panes.find(k=>content(k)===g.el && visible(k));
            if (!kind) return;
            if (close) select(kind,{toggle:true,progress:g.fraction ?? g.start,pullSpeed:speed});
            else if (motionAllowed()) expandPanel(g.el,false,null,g.fraction ?? g.start,speed);
        }
        for (const type of ['pointerup','pointercancel','lostpointercapture']) grip.addEventListener(type,finish);
        grip.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
    }
    // Host positioning changes inline styles repeatedly, and typing changes
    // root classes. Only pane visibility and availability affect the tabs.
    let menuState;
    function currentState() {
        return panes.map(kind => ({panel:menu(kind), open:visible(kind), enabled:available(kind)}));
    }
    const observer = new MutationObserver(() => {
        const next = currentState();
        if (next.some(({panel,open,enabled}, i) => panel !== menuState[i].panel
            || open !== menuState[i].open || enabled !== menuState[i].enabled)) refresh(next);
    });
    const toolObserver=new MutationObserver(records=>{
        if (records.every(r => (r.type === 'attributes' && r.attributeName === 'style' && (r.target === menu('tools') || movingRows.includes(r.target) || preview?.rows?.includes(r.target)))
            || r.target.closest?.('.ilg-tab-space'))) return;
        toolsDirty = true;
        if(!rowsFrame)rowsFrame=win.requestAnimationFrame(()=>{
            rowsFrame=0;
            if (!enabled) return;
            prepareTools();
        });
    });
    const author=el=>!!el.closest('[data-nvwa-style="author"],#catgod-oracle-qrbar');
    const simpleRow=el=>el.matches('.list-group-item')&&!author(el)&&!el.querySelector('input,select,textarea,button,iframe,details,svg,img,video,canvas,[contenteditable="true"],[role="dialog"],[data-nvwa-style="author"]')&&!/background|font|color|border|padding|position|filter/i.test(el.getAttribute('style')||'');
    function clearToolLayout(){for(const el of ownedRows)el.classList.remove('ilg-tool-row','ilg-tool-wide');for(const el of ownedGroups)el.classList.remove('ilg-tool-group');ownedRows.clear();ownedGroups.clear();}
    function classifyTools(){
        const host=menu('tools');if(!host)return;
        const rows=new Set(),groups=new Set();
        for(const child of host.children){
            if(simpleRow(child))rows.add(child);
            else if(child.matches('.extension_container')&&!author(child)){
                const children=[...child.children];
                if(children.length&&children.every(simpleRow)){groups.add(child);for(const el of children)rows.add(el);}
            }
        }
        for(const el of ownedRows)if(!rows.has(el))el.classList.remove('ilg-tool-row','ilg-tool-wide');
        for(const el of ownedGroups)if(!groups.has(el))el.classList.remove('ilg-tool-group');
        ownedRows.clear();ownedGroups.clear();
        for(const el of groups){el.classList.toggle('ilg-tool-group',true);ownedGroups.add(el);}
        for(const el of rows){el.classList.toggle('ilg-tool-row',true);const length=[...(el.textContent||'').trim()].reduce((n,c)=>n+(/[⺀-鿿]/u.test(c)?1:.55),0);el.classList.toggle('ilg-tool-wide',length>13);ownedRows.add(el);}
    }
    let observedTools = null, toolsDirty = true;
    function prepareTools() {
        const host = menu('tools');
        if (host !== observedTools) {
            toolObserver.disconnect();
            clearToolLayout();
            observedTools = host;
            toolsDirty = true;
            if (host) toolObserver.observe(host,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-nvwa-style','style']});
        }
        if (toolsDirty && host) { classifyTools(); toolsDirty = false; }
    }
    function finishAnimations(){const jq=win.jQuery;if(typeof jq==='function')for(const kind of ['chat','tools'])jq(menu(kind)).stop?.(true,true);}
    function nativeClick(kind){const button=trigger(kind);if(!button)return;routing=true;try{button.click();}finally{routing=false;}}
    function focusLauncher(){(classic ? trigger(pane) : plus)?.focus({preventScroll:true});}
    function updateBar(active) {
        for (const button of tabs.querySelectorAll('[role="tab"]')) {
            const kind = button.dataset.pane;
            const selected = kind === active, disabled = !available(kind);
            const index = selected ? 0 : -1;
            const title = disabled ? '当前没有可用的' + labels[kind] + '入口' : '';
            if (button.getAttribute('aria-selected') !== String(selected)) button.setAttribute('aria-selected', String(selected));
            if (button.tabIndex !== index) button.tabIndex = index;
            if (button.disabled !== disabled) button.disabled = disabled;
            if (button.title !== title) button.title = title;
        }
    }
    const motionAllowed = () => !reduceMotion.matches && !doc.body.classList.contains('reduced-motion');
    // Use separate animations for the rim and the native content.
    let swipe = null, slide = null, blockedTap = null, preview = null, closing = false;
    let movingPanel = null, movingRows = [], liftedPanel = null;
    // Quick replies live inside the native form. Updating their style attributes
    // every frame can invalidate the whole chat. Keep the same spring and offset
    // for both drags and taps, and retire only our own effects on interruption.
    const quickOffsets = new WeakMap();
    function moveRows(panel, rows, translate) {
        const quick = panel.id === 'qr--bar' && win.KeyframeEffect?.prototype.setKeyframes;
        for (const row of rows) {
            const current = quick && quickOffsets.get(row);
            if (!current && (!quick || !row.animate || author(row))) {
                row.style.translate = translate;
                continue;
            }
            const frames = [{translate}, {translate}];
            if (current && current.playState !== 'idle') current.effect.setKeyframes(frames);
            else {
                const effect = row.animate(frames, {duration:1, fill:'both'});
                effect.pause();
                quickOffsets.set(row, effect);
            }
        }
    }
    let handoff = null;
    function springProgress(t,v) {
        if (t >= 1) return 1;
        return 1-Math.exp(-6.6*t)*(Math.cos(4.3*t)+(6.6-v)/4.3*Math.sin(4.3*t));
    }
    const rise = win.CSS.supports('animation-timing-function','linear(0,1)')
        ? 'linear('+Array.from({length:33},(_,i)=>springProgress(i/32,3.4).toFixed(5)).join(',')+')'
        : 'cubic-bezier(.18,.76,.22,1)';
    function beginTravel(panel) {
        if (movingPanel !== panel) {
            endTravel();
            movingPanel = panel;
        }
        if (movingRows.length) return;
        movingRows = visibleRows(panel);
    }
    function visibleRows(panel) {
        const bounds = panel.getBoundingClientRect();
        return [...panel.children].flatMap(el => el.classList.contains('ilg-tool-group')
            ? [...el.children] : [el]).filter(el => {
                if (el === slots.get(panel) || el.style.translate) return false;
                const r = el.getBoundingClientRect();
                return r.width && r.bottom > bounds.top && r.top < bounds.bottom;
            });
    }
    function endTravel() {
        clearDragPosition();
        movingPanel = null;
        movingRows = [];
    }
    function clearRows(rows) {
        for (const row of rows) {
            const effect = quickOffsets.get(row);
            if (effect) {
                effect.cancel();
                quickOffsets.delete(row);
            } else row.style.removeProperty('translate');
        }
    }
    function clearDragPosition() {
        clearRows(movingRows);
        liftedPanel?.style.removeProperty('translate');
        liftedPanel = null;
    }
    function travelOffset(panel) {
        if (!panel || movingPanel !== panel) return [0,0];
        const x = movingRows.length ? parseFloat(win.getComputedStyle(movingRows[0]).translate) : 0;
        const y = reveal.length ? 0 : parseFloat(win.getComputedStyle(panel).translate.split(' ')[1]);
        return [x || 0,y || 0];
    }
    function clearPreview() {
        if (!preview) return;
        const {host, inert, rows, search} = preview;
        preview.rise?.cancel();
        preview = null;
        clearRows(rows);
        search?.release();
        host.classList.remove('ilg-page-preview');
        host.inert = inert;
        root.classList.remove('ilg-qr-preview');
    }
    // The adjacent menu is visual only. Do not fire its launcher or clone action nodes.
    function showPreview(kind, anchor) {
        if (preview?.kind === kind) return preview;
        clearPreview();
        const host = menu(kind), panel = content(kind);
        if (!panel || !host || visible(kind) || author(panel) || host.inert) return;
        preview = {kind, host, panel, inert:host.inert};
        host.inert = true;
        host.classList.add('ilg-page-preview');
        if (kind === 'tools') prepareTools();
        if (kind === 'quick') {
            root.classList.add('ilg-qr-preview');
            decorate(panel);
            preview.search = createQuickSearch(panel);
            preview.search.refreshEntries(slots.get(panel));
        }
        const rect = panel.getBoundingClientRect();
        preview.rows = visibleRows(panel);
        preview.x = anchor.left - rect.left;
        preview.y = anchor.top - rect.top;
        syncPreviewRise();
        return preview;
    }
    function stopSlide() {
        handoff = null;
        if (slide) win.cancelAnimationFrame(slide.frame);
        endTravel();
        slide = null;
        clearPreview();
    }
    // Keep both native scrollports inside the same rising glass edge.
    function syncPreviewRise() {
        const source = reveal[0];
        if (!source || !preview) return;
        const effect = new win.KeyframeEffect(source.effect);
        effect.target = preview.panel;
        const mirror = new win.Animation(effect, source.timeline);
        preview.rise = mirror;
        if (source.playState === 'paused') mirror.pause();
        else mirror.play();
        if (source.startTime != null) mirror.startTime = source.startTime;
        else mirror.currentTime = source.currentTime;
    }
    // Sample one trajectory for content, clip and rim. Positive speed is down in px/ms.
    function expandPanel(el,hide,done,start = hide ? 1 : 0,speed = 0) {
        cancelReveal();
        const end = hide ? 0 : 1;
        const distance = Math.abs(end-start);
        if (distance < .001) { done?.(); return; }
        const toward = (hide ? 1 : -1)*speed;
        const duration = Math.round((hide ? 115+120*Math.sqrt(distance) : 160+228*Math.sqrt(distance))
            / (1+Math.min(.32,Math.max(0,toward)*.14)));
        const velocity = toward*duration/Math.max(1,distance*extent);
        const initial = Math.max(0,Math.min(hide ? 2.4 : 6,velocity));
        const launch = !hide && start === 0 ? 2.2 : initial;
        // A damped approach lands with zero velocity without overshooting the dock.
        // Dismissal follows the release and brakes as the content disappears.
        const steps = Math.ceil(duration/8);
        const path = Array.from({length:steps+1},(_,i)=>{
            const t = i/steps, u = 1-t;
            const progress = hide
                ? t*t*(3-2*t) + launch*t*u*u - 1.4*t*t*u*u
                : 1-u*u*(1+(7.4-launch)*t)*Math.exp(-5.4*t);
            return start+(end-start)*progress;
        });
        const timing = {duration,fill:'both',easing:'linear'};
        const animation = el.animate(path.map(f=>({
            translate:pullOffset(f),clipPath:maskAt(f,false),opacity:blend(f),
        })),timing);
        const rim = sheet.firstChild.animate(path.map(f=>({translate:pullOffset(f)})),timing);
        const planes = inputPlanes();
        const glass = sheet.animate(path.map(f=>({
            clipPath:maskAt(f,true),opacity:planes.length ? blend(f) : 1,
        })),timing);
        reveal = [animation,glass,rim,tabs.animate(path.map(headerFrame),timing)];
        for (const plane of planes) reveal.push(plane.animate(path.map(f=>({opacity:1-blend(f)})),timing));
        syncPreviewRise();
        closing = hide;
        animation.onfinish = () => {
            if (reveal[0] !== animation) return;
            cancelReveal();
            if (hide) done?.();
        };
    }
    function settle(el, x, y, velocity, exit) {
        const distance = Math.abs(x);
        const toward = -Math.sign(x)*velocity;
        const duration = Math.max(165, Math.min(285, 195 + distance*.26 - Math.max(0,toward)*24));
        const speed = velocity ? toward*duration/Math.max(24,distance) : 1.6;
        const v = Math.max(-1.5, Math.min(6,speed));
        beginTravel(el);
        const outgoing = exit && preview;
        const state = {panel:el, start:win.performance.now(), frame:0, paused:null};
        slide = state;
        // Continue the drag on the same elements. Avoid retiring a separate
        // compositor animation for every row in the same frame on Android.
        function paint(t) {
            const remaining = 1 - springProgress(t,v);
            const shift = x*remaining+'px 0';
            moveRows(el, movingRows, shift);
            if (y) {
                liftedPanel = el;
                el.style.translate = '0 '+y*remaining+'px';
            }
            if (outgoing) {
                const left = exit.end+(exit.x-exit.end)*remaining;
                const top = outgoing.y+(exit.y-outgoing.y)*remaining;
                moveRows(outgoing.panel, outgoing.rows, left+'px '+top+'px');
            }
        }
        function tick(now) {
            if (slide !== state) return;
            const t = Math.max(0,(now-state.start)/duration);
            paint(t);
            state.frame = win.requestAnimationFrame(t < 1 ? tick : finish);
        }
        function finish() {
            if (slide !== state) return;
            slide = null;
            endTravel();
            clearPreview();
        }
        state.resume = () => {
            state.start += win.performance.now()-state.paused;
            state.paused = null;
            state.frame = win.requestAnimationFrame(tick);
        };
        paint(0);
        state.frame = win.requestAnimationFrame(tick);
    }
    function beginSwipe(event) {
        blockedTap = null;
        if (!event.isPrimary) { cancelSwipe(); return; }
        if (closing || pull || event.button || gesture || swipe || event.pointerType === 'mouse') return;
        const target = event.target;
        if (!target.closest?.('#options .options-content,#extensionsMenu,#qr--bar')) return;
        if (target.closest('.ilg-composer-tabs,.ilg-quick-search,.qr--button-expander,input,textarea,select,button,[contenteditable=true],[role=slider],iframe') || author(target)) return;
        const kind = panes.find(k => visible(k) && content(k)?.contains(target));
        if (!kind) return;
        const panel = content(kind);
        if (kind === 'tools' && target !== panel && !target.closest('.ilg-tool-row')) return;
        const choices = panes.filter(available);
        if (choices.length < 2) return;
        // Hold the current presentation under the finger until the axis is known.
        const held = slide && motionAllowed() ? slide : null;
        if (held) {
            held.paused = win.performance.now();
            win.cancelAnimationFrame(held.frame);
            held.lens = tabSlide?.animation;
            held.lens?.pause();
        }
        swipe = {panel, kind, choices, held, id:event.pointerId, x:event.clientX, y:event.clientY,
            last:event.clientX, time:event.timeStamp, velocity:0, offset:0, frame:0, active:false};
    }
    function dragSwipe(event) {
        const g = swipe;
        if (!g || g.id !== event.pointerId) return;
        const dx = event.clientX - g.x, dy = event.clientY - g.y;
        if (!g.active) {
            if (Math.max(Math.abs(dx),Math.abs(dy)) < 9) return;
            if (Math.abs(dx) < Math.abs(dy)*1.35) { cancelSwipe(); return; }
            g.active = true;
            g.width = g.panel.clientWidth;
            [g.startOffset,g.lift] = travelOffset(g.panel);
            g.held = null;
            stopSlide();
            g.anchor = g.panel.getBoundingClientRect();
            if (reveal.length) g.anchor = sheet.getBoundingClientRect();
            if (motionAllowed()) {
                beginTravel(g.panel);
                cancelTabSlide();
                g.tab = tabLensGeometry();
                if (g.lift) {
                    liftedPanel = g.panel;
                    g.panel.style.translate = '0 '+g.lift+'px';
                }
            }
            g.panel.setPointerCapture(g.id);
        }
        const dt = event.timeStamp - g.time;
        if (dt > 0) g.velocity = .4*g.velocity + .6*(event.clientX-g.last)/dt;
        g.last = event.clientX;
        g.time = event.timeStamp;
        const raw = g.startOffset + dx;
        const next = g.choices[g.choices.indexOf(g.kind)-Math.sign(raw)];
        g.offset = next ? Math.max(-g.width, Math.min(g.width,raw)) : 38*Math.tanh(raw/38);
        if (!g.frame && motionAllowed()) g.frame = win.requestAnimationFrame(() => paintSwipe(g));
    }
    function paintSwipe(g) {
        g.frame = 0;
        g.painted = g.offset;
        const direction = -Math.sign(g.painted);
        const adjacent = g.choices[g.choices.indexOf(g.kind)+direction];
        if (!direction || !adjacent) clearPreview();
        else {
            const p = showPreview(adjacent,g.anchor);
            if (p) {
                p.offset = p.x+g.painted+direction*(g.width+12);
                moveRows(p.panel, p.rows, p.offset+'px '+(p.y+g.lift)+'px');
            }
        }
        moveRows(g.panel, movingRows, g.painted+'px 0');
        if (g.tab) {
            const step = g.tab.track.width/3;
            const delta = adjacent ? panes.indexOf(adjacent)-panes.indexOf(g.kind) : 0;
            leanLens(g.tab.lens,delta);
            g.tab.lens.style.translate = (delta*step*Math.abs(g.painted)/g.width)+'px 0';
        }
    }
    function cancelSwipe(keepPreview = false) {
        const g = swipe;
        swipe = null;
        if (!g?.active) {
            if (g?.held && slide === g.held) {
                g.held.resume();
                if (g.held.lens?.playState === 'paused') g.held.lens.play();
            }
            return;
        }
        if (!keepPreview) { endTravel(); clearPreview(); }
        win.cancelAnimationFrame(g.frame);
        if (g.tab) leanLens(g.tab.lens,0);
        g.tab?.lens.style.removeProperty('translate');
        if (g.panel.hasPointerCapture(g.id)) g.panel.releasePointerCapture(g.id);
    }
    function finishSwipe(event) {
        const g = swipe;
        if (!g || event.pointerId !== g.id) return;
        // The original button loses implicit touch capture when the panel takes over.
        if (event.type === 'lostpointercapture' && event.target !== g.panel) return;
        if (g.active && motionAllowed() && g.painted == null && g.frame) {
            win.cancelAnimationFrame(g.frame);
            paintSwipe(g);
        }
        const from = g.tab && tabLensGeometry();
        const painted = g.painted ?? 0;
        const adjacent = g.active && preview && {left:g.anchor.left+preview.offset-preview.x,top:g.anchor.top+g.lift};
        cancelSwipe(true);
        if (!g.active) return;
        const dx = event.clientX-g.x;
        const dir = -Math.sign(dx);
        const next = g.choices[g.choices.indexOf(g.kind)+dir];
        const velocity = event.type==='pointerup' && event.timeStamp-g.time < 90
            ? Math.max(-3,Math.min(3,g.velocity)) : 0;
        const flick = velocity*dir < -.42 && Math.abs(dx)>23;
        if (event.type === 'pointerup') blockedTap = {id:g.id,until:win.performance.now()+400};
        const reverse = velocity*dir > .45;
        if (event.type === 'pointerup' && next && available(next) && !reverse &&
            (flick || Math.abs(dx)>Math.min(88,g.width*.23))) {
            select(next, {velocity,dragFrom:from, release:{x:painted, y:g.lift,
                anchor:g.anchor, width:g.width, incoming:preview?.kind === next ? adjacent : null}});
        } else if (motionAllowed()) {
            const exit = adjacent && {x:adjacent.left - g.anchor.left + preview.x,
                y:adjacent.top - g.anchor.top + preview.y, end:preview.x - Math.sign(painted)*(g.width+12)};
            settle(g.panel,painted,g.lift,velocity,exit);
            if (from) animateTabSlide(from,g.kind);
        } else stopSlide();
    }
    function swallowSwipeClick(event) {
        if (!blockedTap || !event.detail || win.performance.now()>blockedTap.until) return;
        if (event.pointerId > 0 && event.pointerId !== blockedTap.id) return;
        blockedTap = null;
        event.preventDefault();
        event.stopImmediatePropagation();
    }
    // QR lives inside #sheld. Its synthetic swipe bubbles after pointerup,
    // when the newly opened menu may already own the sheet.
    function containQuickSwipe(event) {
        if (sheet && !sheet.hidden && event.target.closest?.('#qr--bar,#ilg-sheet-tabs') && !author(event.target)) {
            event.stopPropagation();
        }
    }
    function listenForSwipes(on) {
        const method = on ? 'addEventListener' : 'removeEventListener';
        for (const [type,handler] of [['pointerdown',beginSwipe],['pointermove',dragSwipe],
            ['pointerup',finishSwipe],['pointercancel',finishSwipe],['lostpointercapture',finishSwipe],
            ['swiped-left',containQuickSwipe],['swiped-right',containQuickSwipe],
            ['click',swallowSwipeClick]]) doc[method](type,handler,true);
    }
    // Change the rim only on direction changes, never repaint it per pixel.
    function leanLens(lens, direction) {
        const side = direction > 0 ? 'right' : 'left';
        if (!direction) lens.removeAttribute('data-ilg-lean');
        else if (lens.dataset.ilgLean !== side) lens.dataset.ilgLean = side;
    }
    function cancelTabSlide(){
        if (tabSlide) leanLens(tabSlide.animation.effect.target,0);
        tabSlide?.animation.cancel();
        tabSlide=null;
    }
    function tabLensGeometry(){
        const lens=tabs?.querySelector('.ilg-composer-tab-lens');
        if(!lens)return null;
        const track=tabs.getBoundingClientRect(),rect=lens.getBoundingClientRect();
        return track.width&&rect.width ? {lens,track,rect} : null;
    }
    function animateTabSlide(from,kind){
        const target=tabLensGeometry();
        if(!from||!target||!target.lens.animate)return;
        // The native panels switch underneath the same track.
        // Sampling the animated rect lets a rapid reversal continue where the lens is now.
        const center=from.rect.left+from.rect.width/2;
        const distance=center-(target.rect.left+target.rect.width/2);
        const scale=from.rect.width/target.rect.width;
        if(Math.abs(distance)<.5 && Math.abs(scale-1)<.005)return;
        const stretch = Math.min(.065,Math.abs(distance)*.00065);
        cancelTabSlide();
        const animation=target.lens.animate([
            {transform:`translateX(${distance}px) scaleX(${scale})`},
            {transform:`translateX(${distance*.56}px) scaleX(${1+stretch})`,offset:.44},
            {transform:'translateX(0px) scaleX(1)'},
        ],{duration:Math.min(315,205+Math.abs(distance)*.55),easing:rise});
        leanLens(target.lens,-distance);
        tabSlide={animation,kind};
        animation.onfinish=()=>{
            if (tabSlide?.animation!==animation) return;
            leanLens(target.lens,0);
            tabSlide=null;
        };
    }
    function endDrag() {
        if(!gesture)return;
        const g=gesture;
        gesture=null;
        win.cancelAnimationFrame(g.frame);
        leanLens(g.lens,0);
        g.lens.style.removeProperty('translate');
        g.bar.classList.remove('ilg-tab-drag');
        g.preview?.classList.remove('ilg-tab-preview');
        if(g.capture.hasPointerCapture(g.id))g.capture.releasePointerCapture(g.id);
    }
    function paintDrag(g) {
        g.frame=0;
        const x=Math.max(g.stops[0].x,Math.min(g.stops.at(-1).x,g.origin+g.dx));
        const preview=g.stops.reduce((a,b)=>Math.abs(a.x-x)<=Math.abs(b.x-x)?a:b).button;
        if(preview!==g.preview){
            g.preview?.classList.remove('ilg-tab-preview');
            preview.classList.add('ilg-tab-preview');
            g.preview=preview;
        }
        leanLens(g.lens,x-g.home);
        g.lens.style.translate=`${x-g.home}px 0`;
    }
    function wireDrag(bar,lens) {
        let suppressClick=false;
        bar.addEventListener('pointerdown',event=>{
            if(!event.isPrimary||event.button!==0||gesture||pull)return;
            suppressClick=false;
            const capture=event.target.closest('[role="tab"]');
            const active=bar.querySelector('[aria-selected="true"]');
            if(!capture||capture.disabled||!active)return;
            // The moving lens can be over another tab during a rapid reversal.
            if(capture!==active){
                if(!tabSlide)return;
                const r=lens.getBoundingClientRect();
                if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)return;
            }
            capture.setPointerCapture(event.pointerId);
            gesture={bar,lens,capture,active:active.dataset.pane,id:event.pointerId,x:event.clientX,y:event.clientY,frame:0,moved:false};
        });
        bar.addEventListener('pointermove',event=>{
            const g=gesture;
            if(!g||g.bar!==bar||g.id!==event.pointerId)return;
            if(event.pointerType==='mouse'&&!event.buttons){endDrag();return;}
            g.dx=event.clientX-g.x;
            if(!g.moved){
                const dy=event.clientY-g.y;
                if(Math.abs(dy)>6&&Math.abs(dy)>Math.abs(g.dx)){endDrag();return;}
                if(Math.abs(g.dx)<4)return;
                const stops=[...bar.querySelectorAll('[role="tab"]:not(:disabled)')].map(button=>{
                    const r=button.getBoundingClientRect();
                    return {button,x:r.left+r.width/2};
                }).sort((a,b)=>a.x-b.x);
                const home=stops.find(stop=>stop.button.getAttribute('aria-selected')==='true');
                if(!home||stops.length<2){endDrag();return;}
                const painted=lens.getBoundingClientRect();
                cancelTabSlide();
                g.origin=painted.width ? painted.left+painted.width/2 : home.x;
                g.stops=stops;
                g.home=home.x;
                g.moved=true;
                bar.classList.add('ilg-tab-drag');
                paintDrag(g);
            }else if(!g.frame){
                g.frame=win.requestAnimationFrame(()=>paintDrag(g));
            }
        });
        bar.addEventListener('pointerup',event=>{
            const g=gesture;
            if(!g||g.bar!==bar||g.id!==event.pointerId)return;
            if(!g.moved){endDrag();return;}
            win.cancelAnimationFrame(g.frame);
            g.dx=event.clientX-g.x;
            paintDrag(g);
            const from=tabLensGeometry();
            const next=g.preview.dataset.pane;
            endDrag();
            suppressClick=true;
            select(next,{focus:true,dragFrom:from});
        });
        for(const type of ['pointercancel','lostpointercapture'])bar.addEventListener(type,event=>{
            const g=gesture;
            if(!g||g.bar!==bar||g.id!==event.pointerId)return;
            if(type==='lostpointercapture'&&event.target!==g.capture)return;
            const active=bar.querySelector('[aria-selected="true"]').dataset.pane;
            const from=g.moved && motionAllowed() ? tabLensGeometry() : null;
            endDrag();
            if(from)animateTabSlide(from,active);
        });
        bar.addEventListener('click',event=>{
            if(!suppressClick||!event.detail)return;
            suppressClick=false;
            event.preventDefault();
            event.stopImmediatePropagation();
        },true);
    }
    // Keep the host's groups and event targets intact. Only the search UI and
    // the filter marker belong to NVWA; never change a reply's hidden/display.
    let quickSearch = null;
    const normalize = text => text.normalize('NFKC').toLowerCase().trim();
    function createQuickSearch(panel) {
        const row = doc.createElement('div');
        row.className = 'ilg-quick-search';
        row.setAttribute('role', 'search');
        const input = doc.createElement('input');
        input.type = 'search';
        input.placeholder = '搜索快捷项';
        input.setAttribute('aria-label', input.placeholder);
        input.autocomplete = 'off';
        input.enterKeyHint = 'search';
        input.spellcheck = false;
        const count = doc.createElement('span');
        count.setAttribute('role', 'status');
        const clear = doc.createElement('button');
        clear.type = 'button';
        clear.setAttribute('aria-label', '清空搜索');
        const empty = doc.createElement('div');
        empty.className = 'ilg-quick-empty';
        row.append(input, count, clear);
        let entries = [];
        function filter() {
            const words = normalize(input.value).split(/\s+/);
            const groups = new Map();
            let matches = 0;
            for (const {button, name} of entries) {
                const show = words.every(word => name.includes(word));
                button.classList.toggle('ilg-quick-miss', !show);
                if (show) {
                    matches++;
                    const group = button.closest('#qr--bar > .qr--buttons');
                    if (group) {
                        const previous = groups.get(group);
                        groups.set(group, previous ? null : button);
                    }
                }
            }
            const tails = new Set(groups.values());
            for (const {button} of entries) button.classList.toggle('ilg-quick-last', tails.has(button));
            const total = entries.length;
            const searching = !!input.value;
            const label = searching ? `${matches} / ${total}` : `${total} 项`;
            if (count.textContent !== label) count.textContent = label;
            clear.hidden = !searching;
            row.hidden = total < 10 && !searching && doc.activeElement !== input;
            panel.classList.toggle('ilg-quick-many', !row.hidden);
            empty.hidden = matches > 0 || !!panel.querySelector('#catgod-oracle-qrbar, [data-nvwa-style="author"]');
            const message = searching ? '没有匹配的快捷项' : '暂无快捷项';
            if (empty.textContent !== message) empty.textContent = message;
        }
        function reset() {
            input.value = '';
            filter();
            panel.scrollTop = 0;
        }
        input.addEventListener('input', event => {
            // Local search, not a composer edit. Avoid the host's delegated form
            // and slider handlers without intercepting any native reply events.
            event.stopPropagation();
            filter(); panel.scrollTop = 0;
        });
        input.addEventListener('keydown', event => {
            // This field lives in the native send form, not a separate form.
            event.stopPropagation();
            if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                input.blur();
            }
        });
        clear.addEventListener('click', () => { input.focus({preventScroll:true}); reset(); });
        function refreshEntries(slot) {
            if (row.parentElement !== panel || empty.parentElement !== panel) slot.after(row, empty);
            const buttons = [...panel.querySelectorAll('.qr--button')].filter(button =>
                !author(button) && !button.closest('[hidden], .displayNone, .qr--hidden'));
            const current = new Set(buttons);
            for (const {button} of entries) if (!current.has(button)) button.classList.remove('ilg-quick-miss','ilg-quick-last','ilg-quick-long');
            for (const button of buttons) {
                const text = (button.querySelector('.qr--button-label') || button).textContent.trim();
                const width = Array.from(text).reduce((n,c) => n + (c.charCodeAt(0) < 128 ? .6 : 1), 0);
                button.classList.toggle('ilg-quick-long', width > 7);
            }
            entries = buttons.map(button => ({button, name:normalize(
                (button.querySelector('.qr--button-label') || button).textContent
            )}));
            filter();
        }
        function release() {
            for (const {button} of entries) button.classList.remove('ilg-quick-miss','ilg-quick-last','ilg-quick-long');
            panel.classList.remove('ilg-quick-many');
            row.remove(); empty.remove();
            if (input.value) panel.scrollTop = 0;
        }
        return {panel, input, reset, refreshEntries, release};
    }
    function refresh(state = currentState()) {
        if (quickSearch && (!visible('quick') || quickSearch.panel !== menu('quick'))) {
            quickSearch.release(); quickSearch = null;
        }
        if(!enabled||!plus)return;
        menuState = state;
        if (visible('chat')) {
            const tile = content('chat')?.querySelector('#option_select_chat');
            const count = messageCount?.();
            if (tile && Number.isSafeInteger(count) && count >= 0) tile.dataset.ilgCount = '当前 ' + count + ' 条消息';
            else tile?.removeAttribute('data-ilg-count');
        }
        if(tabSlide&&!visible(tabSlide.kind))cancelTabSlide();
        for(const kind of panes)menu(kind)?.classList.toggle('ilg-composer-open',visible(kind));
        if (classic) {
            for (const kind of ['chat','tools']) {
                const button = trigger(kind), expanded = String(visible(kind));
                if (button.getAttribute('aria-expanded') !== expanded) button.setAttribute('aria-expanded', expanded);
            }
        } else {
            const expanded = String(panes.some(visible));
            if (plus.getAttribute('aria-expanded') !== expanded) plus.setAttribute('aria-expanded', expanded);
        }
        const open=panes.find(visible);
        if (open) {
            updateBar(open);
            syncTabScroll(content(open));
        }
        syncSheet(!!open);
        prepareTools();
        if (pull && pull.el !== content(open)) {
            clearPull(pull.el);
            pull = null;
        }
        if (swipe && !visible(swipe.kind)) cancelSwipe();
        if (!open || (slide && slide.panel !== content(open))) stopSlide();
        if (reveal.length && reveal[0].effect.target !== content(open)) cancelReveal();
        if (gesture && (!open || gesture.active !== open)) endDrag();
    }
    function select(kind,{toggle=false,focus=false,dragFrom=null,release=null,velocity=0,progress=null,pullSpeed=0}={}){
        if(!enabled||!available(kind))return;
        cancelAnimationFrame(focusFrame);focusFrame=0;finishAnimations();
        const previous=panes.find(visible), outgoing=content(previous);
        const switching=previous&&previous!==kind;
        const animate = motionAllowed() && !!content(kind)?.animate;
        const from=motionAllowed() ? dragFrom||(switching?tabLensGeometry():null) : null;
        const [carry,lift] = travelOffset(outgoing);
        const fraction = progress ?? openFraction();
        const rising = switching && reveal.length && !closing;
        const reopening = closing && reveal[0]?.effect?.target === outgoing;
        cancelReveal();
        stopSlide();
        if (toggle && visible(kind)) {
            if (reopening && kind === previous) {
                if (animate) expandPanel(outgoing,false,null,fraction);
                return;
            }
            const close = () => {
                if (!enabled || !visible(kind)) return;
                nativeClick(kind);finishAnimations();focusLauncher();refresh();
            };
            if (animate) expandPanel(content(kind),true,close,fraction,pullSpeed);
            else close();
            return;
        }
        const anchor = switching && animate ? release?.anchor || (rising ? sheet : outgoing).getBoundingClientRect() : null;
        if(switching)cancelTabSlide();
        for(const other of panes)if(other!==kind&&visible(other)){nativeClick(other);finishAnimations();}
        pane=kind;focusLauncher();if(!visible(kind))nativeClick(kind);finishAnimations();
        const el=content(kind);
        // Opening a QR pane already synchronizes the live button index via setQrOpen.
        if (el && (slots.get(el)?.parentElement !== el || (kind === 'quick' && quickSearch?.panel !== el))) decorate(el);
        refresh();
        if (animate && visible(kind) && !previous) expandPanel(el,false);
        else if (animate && visible(kind) && switching) {
            const pending = {};
            handoff = pending;
            // Let the host finish toggling its menus before measuring visible rows.
            win.queueMicrotask(() => {
                if (handoff !== pending) return;
                handoff = null;
                if (!visible(kind)) return;
                const dir = Math.sign(panes.indexOf(kind)-panes.indexOf(previous));
                const rect = el.getBoundingClientRect();
                const step = (release?.width ?? anchor.width)+12;
                const left = anchor.left+(release?.x ?? carry);
                const top = anchor.top+(release?.y ?? lift);
                const incoming = release?.incoming;
                const p = showPreview(previous,rect);
                const exit = p && {x:p.x+left-rect.left, y:p.y+top-rect.top, end:p.x-dir*step};
                settle(el,(incoming?.left ?? left+dir*step)-rect.left,
                    (incoming?.top ?? top)-rect.top,velocity,exit);
                if (rising && fraction < 1) expandPanel(el,false,null,fraction);
                if (from) animateTabSlide(from,kind);
            });
        } else {
            if (from && visible(kind)) animateTabSlide(from,kind);
        }
        if(focus)focusFrame=win.requestAnimationFrame(()=>{focusFrame=0;tabs?.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});});
    }
    function launcherClick(event){if(routing||!enabled)return;event.preventDefault();event.stopImmediatePropagation();select(!classic&&available(pane)?pane:'chat',{toggle:true});}
    function toolsClick(event){if(routing||!enabled)return;event.preventDefault();event.stopImmediatePropagation();select('tools',{toggle:true});}
    function syncQuickTrigger() {
        const next = enabled && classic ? trigger('quick') : null;
        if (next === quickTrigger) return;
        quickTrigger?.removeEventListener('click',quickClick,true);
        quickTrigger=next;
        quickTrigger?.addEventListener('click',quickClick,true);
    }
    function quickClick(event){if(routing||!enabled)return;event.preventDefault();event.stopImmediatePropagation();select('quick',{toggle:true});}
    function keydown(event){
        if(event.key!=='Escape'||event.isComposing||event.keyCode===229||!enabled||!panes.some(visible))return;
        const target=event.target;
        if (quickSearch && target === quickSearch.input && target.value) {
            event.preventDefault(); event.stopPropagation(); quickSearch.reset(); return;
        }
        if(!tabs.contains(target)&&!panes.some(kind=>visible(kind)&&(menu(kind)?.contains(target)||trigger(kind)?.contains(target)||plus?.contains(target))))return;
        if(target.closest?.('dialog,[role="dialog"],[role="alertdialog"],[data-nvwa-style="author"],.ctx-menu,.select2-container'))return;
        event.preventDefault();
        event.stopPropagation();
        if (!closing) select(panes.find(visible),{toggle:true});
    }
    // One track stays mounted while ST swaps its independently positioned menus.
    // Each scrollport only owns a spacer and the blur over its scrolling rows.
    function createTabs() {
        const bar = doc.createElement('div');
        bar.className = 'ilg-composer-tabs';
        bar.id = 'ilg-sheet-tabs';
        bar.setAttribute('role','tablist');
        bar.setAttribute('aria-label','输入工具');
        const lens = doc.createElement('span');
        lens.className = 'ilg-composer-tab-lens';
        lens.setAttribute('aria-hidden','true');
        bar.append(lens);
        wirePull(bar);
        wireDrag(bar,lens);
        for (const kind of panes) {
            const button = doc.createElement('button');
            button.type = 'button';
            button.dataset.pane = kind;
            button.textContent = labels[kind];
            button.setAttribute('role','tab');
            button.id = 'ilg-composer-tab-'+kind+'-'+kind;
            button.setAttribute('aria-controls',kind==='chat'?'options':kind==='tools'?'extensionsMenu':'qr--bar');
            button.addEventListener('click', event=>{
                event.preventDefault();
                event.stopImmediatePropagation();
                if (!visible(kind) || closing) select(kind,{focus:true});
            });
            bar.append(button);
        }
        bar.addEventListener('keydown',event=>{
            // The shared tabs sit outside the native menus in document order.
            if (event.key === 'Tab' && !event.shiftKey) {
                const panel = content(panes.find(visible));
                const first = [...panel.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
                    .find(el=>el.tabIndex >= 0 && !el.disabled && el.offsetWidth && !el.closest('[inert]'));
                if (first) {
                    event.preventDefault();
                    first.focus();
                }
                return;
            }
            if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const choices = panes.filter(available), i = choices.findIndex(visible);
            select(event.key==='Home'?choices[0]:event.key==='End'?choices.at(-1):
                choices[(i+(event.key==='ArrowLeft'?-1:1)+choices.length)%choices.length],{focus:true});
        });
        return bar;
    }
    function syncTabScroll(panel) {
        const offset = Math.max(0,Math.min(headerHeight,panel.scrollTop))+'px';
        if (tabs.style.getPropertyValue('--ilg-tab-scroll') !== offset) tabs.style.setProperty('--ilg-tab-scroll',offset);
    }
    function updateTrackScroll(event){
        const panel=event.currentTarget;
        slots.get(panel)?.classList.toggle('ilg-composer-tabs-scrolled',panel.scrollTop>1);
        if (panel.closest('.ilg-composer-open')) syncTabScroll(panel);
    }
    function decorate(el){
        if(!enabled||!el.matches('#options .options-content,#extensionsMenu,#qr--bar')||author(el))return;
        let slot=slots.get(el);
        if(!slot){
            slot=doc.createElement('div');
            slot.className='ilg-tab-space';
            slot.setAttribute('aria-hidden','true');
            slots.set(el,slot);
            el.addEventListener('scroll',updateTrackScroll,{passive:true});
        }
        slot.classList.toggle('ilg-composer-tabs-scrolled',el.scrollTop>1);
        if(slot.parentElement!==el)el.prepend(slot);
        if (el.id === 'qr--bar' && visible('quick')) {
            if (quickSearch?.panel !== el) {
                quickSearch?.release(); quickSearch = createQuickSearch(el);
            }
            quickSearch.refreshEntries(slot);
        }
    }
    function release(el){
        el.querySelector('#option_select_chat')?.removeAttribute('data-ilg-count');
        if (quickSearch?.panel === el) { quickSearch.release(); quickSearch = null; }
        const slot=slots.get(el);
        el.removeEventListener('scroll',updateTrackScroll);
        slot?.remove(); slots.delete(el);
        if(el===menu('tools')){toolObserver.disconnect();clearToolLayout();}
    }
    function ownAttribute(el,name,value){saved.push({el,name,before:el.getAttribute(name),value});el.setAttribute(name,value);}
    function setEnabled(value, separate=false){
        if(enabled && value && classic!==separate)setEnabled(false);
        if(value===enabled){if(value){syncQuickTrigger();refresh();}return;}
        if(!value){
            unmountSheet();
            endDrag();cancelTabSlide();
            listenForSwipes(false);cancelSwipe();stopSlide();blockedTap=null;
            observer.disconnect();toolObserver.disconnect();observedTools=null;cancelAnimationFrame(focusFrame);cancelAnimationFrame(rowsFrame);focusFrame=rowsFrame=0;
            quickTrigger?.removeEventListener('click',quickClick,true);quickTrigger=null;
            plus?.removeEventListener('click',launcherClick,true);wand?.removeEventListener('click',toolsClick,true);doc.removeEventListener('keydown',keydown,true);
            finishAnimations();for(const kind of panes)if(visible(kind))nativeClick(kind);finishAnimations();enabled=false;root.classList.remove('ilg-merged-tools','ilg-tool-panels');
            for(const el of [...slots.keys()])release(el);for(const kind of panes)menu(kind)?.classList.remove('ilg-composer-open');clearToolLayout();
            for(const item of saved)if(item.el.getAttribute(item.name)===item.value||item.name==='aria-expanded'){if(item.before===null)item.el.removeAttribute(item.name);else item.el.setAttribute(item.name,item.before);}saved=[];plus=null;wand=null;return;
        }
        plus=doc.getElementById('options_button');wand=doc.getElementById('extensionsMenuButton');
        if(!plus||!wand||!doc.getElementById('nonQRFormItems')||!menu('chat')||!menu('tools'))return;
        enabled=true;classic=separate;
        mountSheet();
        listenForSwipes(true);
        root.classList.add('ilg-tool-panels');
        root.classList.toggle('ilg-merged-tools',!classic);
        if(classic){
            pane='chat';
            ownAttribute(plus,'aria-expanded','false');
            ownAttribute(wand,'aria-expanded','false');
            syncQuickTrigger();
        }else{
            ownAttribute(plus,'title','聊天、扩展与快捷工具');ownAttribute(plus,'aria-label','聊天、扩展与快捷工具');ownAttribute(plus,'aria-haspopup','true');ownAttribute(plus,'aria-expanded','false');ownAttribute(wand,'aria-hidden','true');ownAttribute(wand,'tabindex','-1');
        }
        plus.addEventListener('click',launcherClick,true);wand.addEventListener('click',toolsClick,true);doc.addEventListener('keydown',keydown,true);
        for(const kind of ['chat','tools']){ownAttribute(menu(kind),'role','tabpanel');ownAttribute(menu(kind),'aria-labelledby','ilg-composer-tab-'+kind+'-'+kind);observer.observe(menu(kind),{attributes:true,attributeFilter:['style','hidden']});decorate(content(kind));}
        observer.observe(root,{attributes:true,attributeFilter:['class']});refresh();
    }
    return {setEnabled,decorate,release,refresh,focusLauncher};
}
