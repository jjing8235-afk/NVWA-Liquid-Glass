import fs from 'node:fs';
import vm from 'node:vm';
import {largeWebViewMessage} from '../../surface-policy.js';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../../index.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bodyOf = name => source.match(new RegExp('function ' + name + '\\([^]*?\n\}'))[0];
const defaults = vm.runInNewContext('(' + source.match(/const DEFAULTS = (\{[\s\S]*?\n\});/)[1] + ')', {
    PRESETS: { depth: ['', {}], natural: ['', {}] },
});
assert.equal(defaults.chatBackground, 'glass');
const normalize = source.match(/S.chatBackground = [^;]+;/)[0];
for (const value of [undefined, null, 'invalid', false, 12, 'glass', 'transparent']) {
    const S = { chatBackground: value, chatFontSize: 20 };
    vm.runInNewContext(normalize, { S });
    assert.equal(S.chatBackground, value === 'transparent' ? 'transparent' : 'glass');
    assert.equal(S.chatFontSize, 20);
}
const change = source.match(/document.getElementById\('ilg-opt-chatBackground'\).addEventListener\('change', e => \{([\s\S]*?)\n    \}\);/)[1];
for (const value of ['glass', 'transparent', 'invalid']) {
    const S = { chatBackground: 'glass', mesBlur: 8, mesTint: .7, chatVeil: 60 };
    const calls = [];
    vm.runInNewContext('(function(){' + change + '})()', {
        S, e: { target: { value } }, sync() { calls.push('sync'); },
        syncChatVeil() { calls.push('veil'); }, scheduleAdapt() { calls.push('adapt'); }, applySurfaceSettings() { calls.push('surface'); }, repaintAll() { calls.push('paint'); },
        ctx: { saveSettingsDebounced() { calls.push('save'); } },
    });
    assert.equal(S.chatBackground, value === 'transparent' ? 'transparent' : 'glass');
    assert.equal(S.mesBlur, 8);
    assert.equal(S.mesTint, .7);
    assert.equal(S.chatVeil, 60);
    assert.deepEqual(calls, value === 'invalid' ? ['sync'] : ['veil', 'surface', 'adapt', 'paint', 'save']);
}

const normalizeVeil = vm.runInNewContext(bodyOf('normalizeChatVeil') + ';normalizeChatVeil');
assert.equal(defaults.chatVeil,45);assert.equal(Object.hasOwn(defaults,'cardSolid'),false);
for (const [input,expected] of [[undefined,45],[null,45],['60',45],[NaN,45],[Infinity,45],[-10,0],[0,0],[44.6,45],[100,100],[130,100]]) assert.equal(normalizeVeil(input),expected);
const {createAppearanceBookmark}=await import('../../appearance-bookmark.js');
const bookmark=createAppearanceBookmark(defaults);
assert.equal(defaults.bubbleBlur, 3.5);
const blurContext = { DEFAULTS: defaults, MAX_INNER_GLASS_BLUR: 16 };
const normalizeBlur = vm.runInNewContext(bodyOf('normalizeBubbleBlur') + ';normalizeBubbleBlur', blurContext);
for (const [input, expected] of [[undefined, 3.5], ['8', 3.5], [null, 3.5], [NaN, 3.5], [Infinity, 3.5], [-1, 0], [0, 0], [8.3, 8.5], [30, 16]]) {
    assert.equal(normalizeBlur(input), expected);
}
const blurBookmark = bookmark.capture({ ...defaults, bubbleStyle: 'double', bubbleBlur: 0, chatVeil: 26 });
assert.equal(bookmark.read(blurBookmark).bubbleBlur, 0);
assert.equal(bookmark.read(blurBookmark).chatVeil, 26);
assert.equal(bookmark.read({ ...blurBookmark, values: { ...blurBookmark.values, bubbleBlur: 17 } }), null);
for (const enabled of [true, false]) for (const bubbleStyle of ['classic', 'double']) for (const bubbleBlur of [0, 8.5]) {
    const S = { enabled, bubbleStyle, bubbleBlur, chatVeil: 26, chatBackground: 'transparent', tint: .08, barBlur: .25 };
    const filterKey = '--ilg-bubble-inner-filter';
    const properties = new Map([[filterKey, 'blur(3.5px)'], ['--ilg-tint', 'transparent']]);
    const root = { style: { setProperty: (key, value) => properties.set(key, value), removeProperty: key => properties.delete(key) } };
    vm.runInNewContext(bodyOf('applyBubbleBlur') + ';applyBubbleBlur()', { S, root, normalizeBubbleBlur: normalizeBlur });
    assert.equal(properties.get(filterKey), enabled && bubbleStyle === 'double' && bubbleBlur ? 'blur(8.5px) saturate(var(--ilg-bubble-chroma, 1))' : undefined);
    assert.equal(properties.get('--ilg-tint'), 'transparent');
    assert.equal(S.chatVeil, 26);
    assert.equal(S.chatBackground, 'transparent');
    assert.equal(S.barBlur, .25);
    assert.equal(S.tint, .08);
}
const captured=bookmark.capture({...defaults,chatVeil:38,cardSolid:true});assert.equal(captured.values.chatVeil,38);assert(!Object.hasOwn(captured.values,'cardSolid'));
assert.equal(bookmark.read(captured).chatVeil,38);assert.equal(bookmark.read({...captured,values:{...captured.values,chatVeil:101}}),null);
const legacy=bookmark.read({...captured,values:{chatBackground:'glass',cardSolid:true}});assert.equal(legacy.chatBackground,'glass');assert(!Object.hasOwn(legacy,'cardSolid'));assert(!Object.hasOwn(legacy,'chatVeil'));
for(const mode of ['glass','transparent'])for(const enabled of[true,false])for(const level of[0,45,100]){
    const S={...defaults,enabled,chatBackground:mode,chatVeil:level},classes=new Set(),props={};
    const root={style:{setProperty(k,v){props[k]=v}},classList:{toggle(k,on){if(on)classes.add(k);else classes.delete(k)}}};
    vm.runInNewContext(bodyOf('applySurfaceSettings')+';applySurfaceSettings()',{S,root,lightBg:false,androidHost:false,KIND:{panel:{blur:()=>8}},normalizeChatVeil:normalizeVeil});
    assert.equal(classes.has('ilg-chat-reading'),enabled&&mode==='glass'&&level>0);assert.equal(props['--ilg-reading-level'],level/100);
}
const strengthChange=source.match(/veilRange.addEventListener\('input', \(\) => \{([^]*?)\n    \}\);/)[1];
const actions=[],strength={chatVeil:45};vm.runInNewContext('(function(){'+strengthChange+'})()',{S:strength,veilRange:{value:'74'},normalizeChatVeil:normalizeVeil,applySurfaceSettings(){actions.push('surface')},syncChatVeil(){actions.push('sync')},scheduleAdapt(){actions.push('adapt')},ctx:{saveSettingsDebounced(){actions.push('save')}}});assert.equal(strength.chatVeil,74);assert.deepEqual(actions,['surface','sync','adapt','save'],'Strength changes must not request glass-map rebuilds');

function element(classes = []) {
    const tokens = new Set(classes);
    const node = {
        isConnected: true, offsetWidth: 374, offsetHeight: 240, style: {getPropertyValue(k){return this[k] || '';},setProperty(k,v){this[k]=v;}}, children: [],
        classList: {
            contains: value => tokens.has(value),
            add: value => tokens.add(value), remove: value => tokens.delete(value),
            toggle(value, on) { if (on) tokens.add(value); else tokens.delete(value); },
        },
        matches() { return false; },
        get parentElement() { return this.parent || null; },
        setAttribute() {},
        prepend(child) { child.parent = node; node.children.unshift(child); },
        remove() {
            if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1);
            node.isConnected = false;
        },
    };
    return node;
}
// iPhone TT 402 x 778 @3: only the oversized, unprotected classic glass is bounded.
{
    const el = element(), it = {}, S = {bubbleStyle:'classic',glassStyle:'original'};
    let compatible = true, protectedRow = false, clip = true;
    el.matches = () => protectedRow;
    const release = () => {};
    const surface = vm.runInNewContext(bodyOf('messageSurface') + ';messageSurface', {
        S, isIOS:true, androidHost:false, devicePixelRatio:3, largeWebViewMessage,
        iosMaterialActive:()=>compatible, CSS:{supports:()=>clip}, matchMedia:()=>({matches:false}),
        document:{body:{matches:()=>true},createElement:()=>element()}, webGlass:{release},messageWallpaper:{release},
    });
    const long = {w:400,h:2845};
    const plane = surface(el,it,long);
    assert.notEqual(plane,el);assert.equal(plane.parentElement,it.backdropClip);
    assert.equal(surface(el,it,long),plane);assert.equal(el.children.length,1);
    assert.equal(surface(el,it,{w:344,h:161}),el);assert.equal(el.children.length,0);
    assert(!el.classList.contains('ilg-ios-classic-clip'));
    compatible=false;assert.equal(surface(el,it,long),el);compatible=true;
    protectedRow=true;assert.equal(surface(el,it,long),el);protectedRow=false;
    clip=false;assert.equal(surface(el,it,long),el);clip=true;
    S.bubbleStyle='double';surface(el,it,{...long,bubbleReading:true});
    assert.equal(it.backdropClip,null);assert.equal(it.backdrop.parentElement,el);
}

// A long double bubble becomes a compact editor before the keyboard resizes.
// The old row classes describe the previous paint, never the new geometry.
{
    const el = element(), it = {kind:'mes'}, S = {bubbleStyle:'double'};
    const root = element(['ilg-tt-android']);
    let editing = false;
    el.matches = selector => selector.includes('#curEditTextarea') ? editing : selector.includes('.ilg-message-viewport') && el.classList.contains('ilg-message-viewport');
    const api = vm.runInNewContext([bodyOf('messageGeometry'), bodyOf('messageSurface'),
        '({messageGeometry, messageSurface})'].join('\n'), {
        S, root, isIOS:false, androidHost:true, innerWidth:360, items:new Map([[el,it]]),
        radiusOf:()=>36, CSS:{supports:()=>true}, matchMedia:()=>({matches:false}),
        document:{body:{matches:()=>true},createElement:()=>element()},
        webGlass:{release(){}}, messageWallpaper:{release(){}},
    });
    const resize = h => {
        const geo = api.messageGeometry(el,358,h);
        it.largeWebView = largeWebViewMessage({webView:true,kind:'mes',width:358,height:h,dpr:3,previous:it.largeWebView});
        return api.messageSurface(el,it,geo);
    };
    const glass = resize(5579);
    assert.equal(glass.parentElement,it.backdropClip);
    const clip = it.backdropClip;
    S.engine = 'physical';
    glass.classList.add('ilg-message-wallpaper-host');
    editing = true;
    for (const height of [492, 491, 492, 644]) {
        assert.equal(resize(height),glass);
        assert.equal(glass.parentElement,clip,'Keep the reading background when the keyboard resizes');
        assert(el.classList.contains('ilg-bounded-editor'));
    }
    editing = false;
    resize(644);
    assert.equal(glass.parentElement,el,'Same-height short save must release the clip');
    assert(!el.classList.contains('ilg-bounded-editor'));
    editing = true;
    resize(492);
    assert.equal(it.backdropClip,null,'A normal short message keeps its own material');
    resize(5579);
    root.classList.remove('ilg-tt-android');
    resize(492);
    assert.equal(it.backdropClip,null,'Other Android hosts keep their normal editor');
    editing = false;
    for (const height of [686,523,5579,686,5579]) {
        assert.equal(resize(height) === glass, true, 'edit must retain the same background at height ' + height);
        assert.equal(glass.parentElement === (height > 1000 ? it.backdropClip : el), true);
        assert.equal(el.style.backdropFilter,'none');
    }
}

let cases = 0;
for (const mode of ['glass', 'transparent']) {
    for (const kind of ['plain', 'card', 'overlay']) {
        for (const engine of ['physical', 'legacy', 'css']) {
            for (const allowed of [false, true]) {
                for (const noBlur of [false, true]) {
                    const el = element(kind === 'plain' ? [] : [kind === 'card' ? 'ilg-card-renderer' : 'ilg-content-overlay']);
                    const it = { kind: 'mes', id: 'test-filter', visible: true };
                    const calls = [];
                    const sandbox = {
                        HOST_MENU_SEL: '#options',
                        S: { chatBackground: mode, engine, saturate: 1.6, brightness: 1.05 },
                        document: { createElement: () => element(), body: { classList: { contains: () => noBlur } } },
                        items: new Map([[el, it]]), trackable: () => true,
                        KIND: { mes: { blur: () => 3 } }, refractAllowed: () => allowed,
                        canRefract: () => allowed, isIOS: false, ttMobile:false,androidHost:false, androidWebView:false, devicePixelRatio:1,largeWebViewMessage:()=>false,iosMaterialActive:()=>false, radiusOf: () => 22,
                        setPhys(node, _item, on) { node.classList.toggle('ilg-phys', on); },
                        measure: () => ({ w: 300, h: 120, r: 22 }),
                        cssGlassActive: () => engine === 'css', webStyleEnabled: () => false, controlSurface: () => false, controlReadable: () => false, composerGlassSurface: () => false,
                        iosWallpaperRequested:()=>false, iosWallpaper:{release(){}}, messageWallpaper:{release(){}}, webGlass: { release() {}, paint() {} }, reflections: { release() {}, paint() {}, paintMessage() {} },
                        foldedMenuSurface: () => false,
                        buildPhysical() { calls.push('physical'); }, buildFilter() { calls.push('legacy'); },
                    };
                    const api = vm.runInNewContext(bodyOf('messageSurface') + '\n' + bodyOf('surfaceBlur') + '\n' + bodyOf('paint') + '\n({paint,messageSurface})', sandbox);
                    api.paint(el);
                    const surface = it.backdrop || el;
                    assert.equal(!!it.backdrop, kind !== 'plain');
                    if (kind !== 'plain') assert.equal(el.style.backdropFilter, 'none');
                    const filter = surface.style.backdropFilter === 'var(--ilg-message-active-filter)'
                        ? el.style.getPropertyValue('--ilg-message-near-filter') : surface.style.backdropFilter;
                    if (noBlur) {
                        assert.equal(surface.style.backdropFilter, 'none');
                        assert.deepEqual(calls, []);
                    } else if (engine === 'css') {
                        assert.deepEqual(calls, []);
                        assert.match(surface.style.backdropFilter, /var\(--ilg-reading-filter/);
                    } else if (allowed) {
                        assert.deepEqual(calls, [engine]);
                        assert(filter.includes('url(#test-filter)'));
                    } else {
                        assert(surface.style.backdropFilter.startsWith('blur(' + (mode === 'transparent' ? 0 : 3) + 'px)'), mode + ' ' + kind + ' got ' + surface.style.backdropFilter);
                    }
                    if (!noBlur) assert.match(filter, /var\(--ilg-reading-filter/, 'Every message engine carries the same CSS reading filter');
                    if (kind !== 'plain') {
                        const layer = it.backdrop;
                        api.paint(el);
                        assert.equal(it.backdrop, layer, 'Repeated paints reuse the layer');
                        assert.equal(el.children.length, 1);
                        el.classList.remove('ilg-card-renderer');
                        el.classList.remove('ilg-content-overlay');
                        api.messageSurface(el, it);
                        assert.equal(it.backdrop, null);
                        assert.equal(el.children.length, 0);
                    }
                    // Exercise both the sampled plane and the native fallback on a tall row.
                    if (mode === 'glass' && kind === 'plain' && !allowed && !noBlur) {
                        let sampled;
                        Object.assign(sandbox.S, { bubbleStyle: 'double', barBlur: 2, mesBlur: 7.25, pBrightness: 1.26, pContrast: 1.13, pSaturate: 1.32 });
                        Object.assign(sandbox, {
                            androidHost: true, innerWidth: 390, devicePixelRatio: 3, largeWebViewMessage,
                            CSS: { supports: () => true }, matchMedia: () => ({ matches: false }),
                        });
                        sandbox.document.body.matches = () => true;
                        sandbox.messageWallpaper.paint = (_, filter) => { sampled = filter; };
                        const geo = { w: 388, h: 8650, r: 40, bubbleReading: true };
                        api.paint(el, geo);
                        assert.equal(it.backdrop.parentElement, it.backdropClip);
                        for (const chain of [sampled, it.backdrop.style.backdropFilter]) {
                            assert.match(chain, /hypot\(7\.25px, var\(--ilg-bubble-inner-blur, 0px\)\)/);
                            assert.doesNotMatch(chain, /--ilg-reading-filter/);
                        }
                        assert.match(sampled, /--ilg-bubble-chroma/);
                        if (engine === 'physical') assert.match(sampled, /saturate\(1.32\) brightness\(1.26\) contrast\(1.13\)/);
                        sandbox.CSS.supports = (_, value) => !String(value).includes('hypot');
                        api.paint(el, geo);
                        assert.match(sampled, /max\(7\.25px, var\(--ilg-bubble-inner-blur, 0px\)\)/);
                        el.classList.add('ilg-card-renderer');
                        api.paint(el, { ...geo, bubbleReading: false });
                        assert.match(sampled, /--ilg-reading-filter/);
                        assert.doesNotMatch(sampled, /--ilg-bubble-(inner-blur|chroma)/);
                    }
                    cases++;
                }
            }
        }
    }
}

const physical = bodyOf('buildPhysical');
const settings = { chatBackground: 'glass', mesBlur: 3, profile: 'lens' };
const builds = [];
const build = vm.runInNewContext(bodyOf('physicalSpread') + '\n' + bodyOf('surfaceBlur') + '\n' + physical + '\n buildPhysical', {
    S: settings, singlePassAvailable:true,
    KIND: { mes: { blur: () => settings.mesBlur, bezelK: 1, thickK: 1, k: 1 }, bar: { blur: () => 1, bezelK: 1, thickK: 1, k: 1 } },
    ARC_ONLY: {}, HOST_MENU_SEL: '#options', inputGlass: () => false, composerGlassSurface: () => false,
    getMaps: () => ({}), lightAngle: () => 135, controlReadable: () => false, foldedMenuSurface: () => false,
    resizePhysicalFilter: () => false,
    filterOf: it => it.filter ||= { querySelectorAll: () => [] },
    physicalFilter(_maps, options) { builds.push(options.blur); return ''; },
});
build({ kind: 'mes' }, element(), 374, 240, 22);
settings.chatBackground = 'transparent';
build({ kind: 'mes' }, element(), 374, 240, 22);
build({ kind: 'bar' }, element(), 374, 50, 22);
settings.chatBackground = 'glass';
build({ kind: 'mes' }, element(), 374, 240, 22);
assert.deepEqual(builds, [3, 0, 1, 3]);
assert.equal(settings.mesBlur, 3, 'Transparent mode must not overwrite the user blur preference');

console.log(JSON.stringify({ passed: true, renderingCases: cases, checks: [
    'Settings retain defaults and reject invalid values without overwriting user parameters',
    'Reading strength is bounded, restores through bookmarks and ignores retired saved options',
    'Mode/disable/zero gate message-local reading treatment; strength updates avoid glass-map rebuilds',
    'Plain, card and fixed-overlay messages use the selected full engine in both modes',
    'Transparent removes message blur without disabling refraction or changing input blur',
    'Card layers are reused and removed when the message stops owning a card',
    'Long double bubbles share the live blur on sampled and fallback surfaces, excluding protected cards',
    'Host no-blur disables both rendering paths',
] }, null, 2));

const css = fs.readFileSync(new URL('../../style.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
assert(!css.includes('#sheld::before'), 'No reading layer may cover the chat shell');
assert(css.includes('.mes.ilg-glass {\n    --ilg-reading-alpha:'), 'Reading tint belongs to each message');
assert(!source.includes('layout.veil ='), 'Top foreground sampling must use the original wallpaper');
