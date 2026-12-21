// One launcher for native chat, extension and quick-reply menus. Host action nodes stay in place.
export function createComposerTools({root, attachLens, detachLens, moveLens}) {
    const doc=root.ownerDocument, win=doc.defaultView, bars=new Map(), ownedRows=new Set(), ownedGroups=new Set();
    const panes=['chat','tools','quick'], labels={chat:'聊天',tools:'扩展',quick:'快捷'};
    let enabled=false,classic=false,pane='chat',routing=false,plus=null,wand=null,saved=[],focusFrame=0,rowsFrame=0;
    let quickTrigger=null;
    let tabSlide=null, liveLens=null, gesture=null;
    const reduceMotion=win.matchMedia('(prefers-reduced-motion: reduce)');
    const menu=kind=>doc.getElementById(kind==='chat'?'options':kind==='tools'?'extensionsMenu':'qr--bar');
    const content=kind=>kind==='chat'?doc.querySelector('#options .options-content'):menu(kind);
    const trigger=kind=>kind==='chat'?plus:kind==='tools'?wand:doc.getElementById('ilg-qr-toggle');
    const visible=kind=>kind==='quick'?root.classList.contains('ilg-qr-open')&&!!menu(kind):!!menu(kind)&&menu(kind).style.display!=='none'&&!menu(kind).hidden;
    const available=kind=>!!menu(kind)&&!!trigger(kind)&&(kind!=='quick'||root.classList.contains('ilg-qrfold'));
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
    const toolObserver=new MutationObserver(()=>{if(!rowsFrame)rowsFrame=win.requestAnimationFrame(()=>{rowsFrame=0;if(enabled&&visible('tools'))classifyTools();});});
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
    function finishAnimations(){const jq=win.jQuery;if(typeof jq==='function')for(const kind of ['chat','tools'])jq(menu(kind)).stop?.(true,true);}
    function nativeClick(kind){const button=trigger(kind);if(!button)return;routing=true;try{button.click();}finally{routing=false;}}
    function focusLauncher(){(classic ? trigger(pane) : plus)?.focus({preventScroll:true});}
    function updateBar(el, bar) {
        const active = el.id === 'extensionsMenu' ? 'tools' : el.id === 'qr--bar' ? 'quick' : 'chat';
        for (const button of bar.querySelectorAll('[role="tab"]')) {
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
    function cancelTabSlide(){
        tabSlide?.animation.cancel();
        tabSlide=null;
    }
    function tabLensGeometry(kind){
        const bar=bars.get(content(kind));
        const lens=bar?.querySelector('.ilg-composer-tab-lens');
        if(!lens)return null;
        const track=bar.getBoundingClientRect(),rect=lens.getBoundingClientRect();
        return track.width&&rect.width ? {lens,track,rect} : null;
    }
    function animateTabSlide(from,kind){
        const target=tabLensGeometry(kind);
        if(!from||!target||!target.lens.animate)return;
        // Menus remain native. Carry the painted lens position across their separate tracks.
        // Sampling the animated rect lets a rapid reversal continue where the lens is now.
        const ratio=target.track.width/from.track.width;
        const center=target.track.left+(from.rect.left+from.rect.width/2-from.track.left)*ratio;
        const distance=center-(target.rect.left+target.rect.width/2);
        const scale=from.rect.width*ratio/target.rect.width;
        if(Math.abs(distance)<.5 && Math.abs(scale-1)<.005)return;
        const animation=target.lens.animate([
            {transform:`translateX(${distance}px) scaleX(${scale})`},
            {transform:'none'},
        ],{duration:Math.min(330,190+Math.abs(distance)*.48),easing:'cubic-bezier(.18,.78,.22,1)'});
        tabSlide={animation,kind};moveLens?.();
        animation.onfinish=()=>{if(tabSlide?.animation===animation)tabSlide=null;};
    }
    function setLiveLens(next) {
        if(next===liveLens)return;
        const old=liveLens; liveLens=next;
        if(old)detachLens?.(old);
        if(next)attachLens?.(next);
    }
    function endDrag() {
        if(!gesture)return;
        const g=gesture;
        gesture=null;
        win.cancelAnimationFrame(g.frame);
        g.lens.style.removeProperty('translate');
        g.bar.classList.remove('ilg-tab-drag');
        g.preview?.classList.remove('ilg-tab-preview');
        if(g.capture.hasPointerCapture(g.id))g.capture.releasePointerCapture(g.id);
        if(g.moved)moveLens?.();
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
        g.lens.style.translate=`${x-g.home}px 0`;
        moveLens?.();
    }
    function wireDrag(bar,lens) {
        let suppressClick=false;
        bar.addEventListener('pointerdown',event=>{
            if(!event.isPrimary||event.button!==0||gesture)return;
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
            gesture={bar,lens,capture,id:event.pointerId,x:event.clientX,y:event.clientY,frame:0,moved:false};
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
            const active=bar.querySelector('[aria-selected="true"]').dataset.pane;
            const from=tabLensGeometry(active);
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
            const from=g.moved && motionAllowed() ? tabLensGeometry(active) : null;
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
            let matches = 0;
            for (const {button, name} of entries) {
                const show = words.every(word => name.includes(word));
                button.classList.toggle('ilg-quick-miss', !show);
                if (show) matches++;
            }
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
        function refreshEntries(tabs) {
            if (row.parentElement !== panel || empty.parentElement !== panel) tabs.after(row, empty);
            const buttons = [...panel.querySelectorAll('.qr--button')].filter(button =>
                !author(button) && !button.closest('[hidden], .displayNone, .qr--hidden'));
            const current = new Set(buttons);
            for (const {button} of entries) if (!current.has(button)) button.classList.remove('ilg-quick-miss');
            entries = buttons.map(button => ({button, name:normalize(
                (button.querySelector('.qr--button-label') || button).textContent
            )}));
            filter();
        }
        function release() {
            for (const {button} of entries) button.classList.remove('ilg-quick-miss');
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
        for(const [el,bar]of bars)updateBar(el,bar);
        const open=panes.find(visible),bar=open&&bars.get(content(open));
        if(gesture&&gesture.bar!==bar)endDrag();
        setLiveLens(bar?.querySelector('.ilg-composer-lens-glass')||null);
        toolObserver.disconnect();
        if(visible('tools')){classifyTools();toolObserver.observe(menu('tools'),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-nvwa-style','style']});}
    }
    function select(kind,{toggle=false,focus=false,dragFrom=null}={}){
        if(!enabled||!available(kind))return;
        cancelAnimationFrame(focusFrame);focusFrame=0;finishAnimations();
        if(toggle&&visible(kind)){nativeClick(kind);finishAnimations();focusLauncher();refresh();return;}
        const previous=panes.find(visible);
        const switching=previous&&previous!==kind;
        const from=motionAllowed() ? dragFrom||(switching?tabLensGeometry(previous):null) : null;
        if(switching)cancelTabSlide();
        for(const other of panes)if(other!==kind&&visible(other)){nativeClick(other);finishAnimations();}
        pane=kind;focusLauncher();if(!visible(kind))nativeClick(kind);finishAnimations();
        const el=content(kind);
        // Opening a QR pane already synchronizes the live button index via setQrOpen.
        if (el && (bars.get(el)?.parentElement !== el || (kind === 'quick' && quickSearch?.panel !== el))) decorate(el);
        refresh();
        if(from&&visible(kind))animateTabSlide(from,kind);
        if(focus)focusFrame=win.requestAnimationFrame(()=>{focusFrame=0;bars.get(content(kind))?.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});});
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
        if(!panes.some(kind=>visible(kind)&&(menu(kind)?.contains(target)||trigger(kind)?.contains(target)||plus?.contains(target))))return;
        if(target.closest?.('dialog,[role="dialog"],[role="alertdialog"],[data-nvwa-style="author"],.ctx-menu,.select2-container'))return;
        event.preventDefault();event.stopPropagation();cancelAnimationFrame(focusFrame);focusFrame=0;finishAnimations();
        for(const kind of panes)if(visible(kind))nativeClick(kind);finishAnimations();focusLauncher();refresh();
    }
    function updateTrackScroll(event){
        const panel=event.currentTarget;
        bars.get(panel)?.classList.toggle('ilg-composer-tabs-scrolled',panel.scrollTop>1);
    }
    function decorate(el){
        if(!enabled||!el.matches('#options .options-content,#extensionsMenu,#qr--bar')||author(el))return;
        let bar=bars.get(el);
        if(!bar){
            bar=doc.createElement('div');bar.className='ilg-composer-tabs';bar.setAttribute('role','tablist');bar.setAttribute('aria-label','输入工具');
            const lens=doc.createElement('span');lens.className='ilg-composer-tab-lens';lens.setAttribute('aria-hidden','true');bar.append(lens);
            const glass=doc.createElement('span');glass.className='ilg-composer-lens-glass';lens.append(glass);wireDrag(bar,lens);
            for(const kind of panes){const b=doc.createElement('button');b.type='button';b.dataset.pane=kind;b.textContent=labels[kind];b.setAttribute('role','tab');b.id='ilg-composer-tab-'+(el.id==='extensionsMenu'?'tools':el.id==='qr--bar'?'quick':'chat')+'-'+kind;b.setAttribute('aria-controls',kind==='chat'?'options':kind==='tools'?'extensionsMenu':'qr--bar');b.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();select(kind,{focus:true});});bar.append(b);}
            bar.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();const choices=panes.filter(available),active=el.id==='extensionsMenu'?'tools':el.id==='qr--bar'?'quick':'chat',i=choices.indexOf(active);select(event.key==='Home'?choices[0]:event.key==='End'?choices.at(-1):choices[(i+(event.key==='ArrowLeft'?-1:1)+choices.length)%choices.length],{focus:true});});bars.set(el,bar);
            el.addEventListener('scroll',updateTrackScroll,{passive:true});
        }
        bar.classList.toggle('ilg-composer-tabs-scrolled',el.scrollTop>1);
        updateBar(el,bar);if(bar.parentElement!==el)el.prepend(bar);
        if (el.id === 'qr--bar' && visible('quick')) {
            if (quickSearch?.panel !== el) {
                quickSearch?.release(); quickSearch = createQuickSearch(el);
            }
            quickSearch.refreshEntries(bar);
        }
    }
    function release(el){
        if (quickSearch?.panel === el) { quickSearch.release(); quickSearch = null; }
        const bar=bars.get(el);
        if(bar&&gesture?.bar===bar)endDrag();
        if(bar&&liveLens&&bar.contains(liveLens))setLiveLens(null);
        el.removeEventListener('scroll',updateTrackScroll);
        bar?.remove(); bars.delete(el);
        if(el===menu('tools')){toolObserver.disconnect();clearToolLayout();}
    }
    function ownAttribute(el,name,value){saved.push({el,name,before:el.getAttribute(name),value});el.setAttribute(name,value);}
    function setEnabled(value, separate=false){
        if(enabled && value && classic!==separate)setEnabled(false);
        if(value===enabled){if(value){syncQuickTrigger();refresh();}return;}
        if(!value){
            endDrag();setLiveLens(null);cancelTabSlide();
            observer.disconnect();toolObserver.disconnect();cancelAnimationFrame(focusFrame);cancelAnimationFrame(rowsFrame);focusFrame=rowsFrame=0;
            quickTrigger?.removeEventListener('click',quickClick,true);quickTrigger=null;
            plus?.removeEventListener('click',launcherClick,true);wand?.removeEventListener('click',toolsClick,true);doc.removeEventListener('keydown',keydown,true);
            finishAnimations();for(const kind of panes)if(visible(kind))nativeClick(kind);finishAnimations();enabled=false;root.classList.remove('ilg-merged-tools','ilg-tool-panels');
            for(const el of [...bars.keys()])release(el);for(const kind of panes)menu(kind)?.classList.remove('ilg-composer-open');clearToolLayout();
            for(const item of saved)if(item.el.getAttribute(item.name)===item.value||item.name==='aria-expanded'){if(item.before===null)item.el.removeAttribute(item.name);else item.el.setAttribute(item.name,item.before);}saved=[];plus=null;wand=null;return;
        }
        plus=doc.getElementById('options_button');wand=doc.getElementById('extensionsMenuButton');
        if(!plus||!wand||!menu('chat')||!menu('tools'))return;
        enabled=true;classic=separate;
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
