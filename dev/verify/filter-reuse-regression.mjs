import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const source = fs.readFileSync(new URL('index.js', root), 'utf8').replace(/\r\n/g, '\n');
// glass2.js 用 ES import 引入 control-material.js；vm 不支持 import，这里把依赖内联进去（不改产品代码）
const inlineImports = code => code.replace(/^import \{[^}]+\} from '\.\/control-material\.js';\n?/m,
    fs.readFileSync(new URL('control-material.js', root), 'utf8').replace(/\r\n/g, '\n').replace(/^export /gm, '') + '\n');
const engine = inlineImports(fs.readFileSync(new URL('glass2.js', root), 'utf8').replace(/\r\n/g, '\n'));
const passed = [];
const api = vm.runInNewContext(engine.replace(/^export /gm, '') + '\n({physicalFilter,resizePhysicalFilter})');
const options = { profile: 'lens', strength: 1, magnify: 3, blur: 8, saturate: 1.15,
    brightness: 1.02, contrast: 1, aberration: 3, edgeShade: 0.2, specular: 1,
    sharp: 4, fresnel: 0.1, caustic: 0.2 };
function filterFrom(html) {
    const images = [...html.matchAll(/<feImage\s+([^>]+)\/>/g)].map(match => {
        const attrs = Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
        return { attrs, getAttribute(name) { return attrs[name]; }, setAttribute(name, value) { attrs[name] = value; } };
    });
    return { images, querySelectorAll() { return images; } };
}
const tiled = { C: 40, scale: 80, tiles: Object.fromEntries(['t', 'b', 'l', 'r', 'tl', 'tr', 'bl', 'br'].map(k => [k, { d: 'displacement-' + k, n: 'normal-' + k }])) };
const full = { full: { d: 'full-displacement', n: 'full-normal' }, scale: 12 };
for (const maps of [tiled, full]) {
    const f = filterFrom(api.physicalFilter(maps, options, 374, 240, 135));
    const nodes = [...f.images];
    for (const [w, h] of [[374, 717], [624, 545], [374, 240]]) {
        api.resizePhysicalFilter(f, maps, w, h);
        const rebuilt = filterFrom(api.physicalFilter(maps, options, w, h, 135));
        assert.deepEqual(f.images.map(x => x.attrs), rebuilt.images.map(x => x.attrs), 'Resized map geometry must equal a fresh filter');
        assert(f.images.every((node, i) => node === nodes[i]), 'Keep existing image nodes');
    }
}
passed.push('Full and nine-slice geometry matches fresh filters across resize and back; nodes and image sources retained');

for (const spread of [0, .35, 3, 10, 40]) {
    const opts = {...options, aberration:spread};
    const before = api.physicalFilter(full,opts,271,54,135);
    const after = api.physicalFilter(full,{...opts,opaqueInput:true},271,54,135);
    const offsets = html => html.match(/<feDisplacementMap[^>]+>/g);
    assert.deepEqual(offsets(after),offsets(before));
    if (!spread) assert.equal(before,after);
    else {
        assert.equal((after.match(/mode="lighten"/g)||[]).length,2);
        assert.equal(before.includes('mode="lighten"'),false);
    }
}
passed.push('TT input keeps each colour displacement and leaves zero dispersion untouched');

const cropped = filterFrom(api.physicalFilter(tiled, options, 350, 2573, 135, {left:24,top:24,height:806}));
const rect = index => ['x','y','width','height'].map(name => Number(cropped.images[index].attrs[name]));
const C = tiled.C;
assert.deepEqual(rect(4), [24,24,C,C]);
assert.deepEqual(rect(6), [0,0,0,0]);
api.resizePhysicalFilter(cropped, tiled, 350, 2573, {left:24,top:-1000,height:806});
assert.deepEqual(rect(2), [24,0,C,806]);
assert.deepEqual(rect(4), [0,0,0,0]);
api.resizePhysicalFilter(cropped, tiled, 350, 2573, {left:24,top:-2200,height:806});
assert.deepEqual(rect(6), [24,373-C,C,C]);
assert.deepEqual(rect(4), [0,0,0,0]);
passed.push('A bounded long-row filter retains actual corners and never stretches sides beyond the viewport');

const spreadSource = source.match(/function physicalSpread\([^]*?\n\}/)[0];
function spreadFor(singlePassAvailable, glassStyle, ttDispersion) {
    return vm.runInNewContext(spreadSource + '\nphysicalSpread', {singlePassAvailable, S:{glassStyle,ttDispersion,pAberration:4}});
}
const single = spreadFor(true, 'original', false);
assert.equal(single(), 0);
assert.equal(single(.15), 0);
for (const spread of [spreadFor(true,'original',true), spreadFor(false,'original',false), spreadFor(true,'liquid-web',false)]) {
    assert.equal(spread(), 4);
    assert.equal(spread(.15), .15);
    assert.equal(spread(0), 0);
}
passed.push('Single displacement defaults to browser ST and Android TT original glass and leaves saved values untouched');

const body = source.match(/function buildPhysical\(it, el, w, h, r, blur = surfaceBlur\(it, el\)\) \{([\s\S]*?)\n\}/)?.[1];
assert(body);
let builds = 0, sizes = 0, bounds = 0, currentMap = tiled, angle = 135, lastOptions;
const settings = { profile: 'lens', pIor: 1.5, pMagnify: 3, pBezel: 40, pThickness: 30,
    pStrength: 1, pAberration: 3, pSaturate: 1.15, pBrightness: 1.02, pContrast: 1,
    pSpecular: 0, pSharp: 4, pEdgeShade: 0, pFresnel: 0, pCaustic: 0 };
let lightWrites = 0;
const lights = [{ dataset: { light: '1' }, setAttribute() { lightWrites++; } }];
const it = { kind: 'panel' }, plainElement={matches:()=>false,classList:{contains:()=>false}};
const surfaceBlur = source.match(/function surfaceBlur\(it, el\) \{[\s\S]*?\n\}/)[0];
const build = vm.runInNewContext(surfaceBlur + '\n(function(it,el,w,h,r,blur=surfaceBlur(it,el)){' + body + '})', {
    HOST_MENU_SEL:'host-menu', inputGlass: el => !!el.input, controlReadable: el => !!el.input, foldedMenuSurface: () => false, composerGlassSurface: el => el.composer === true,
    ARC_ONLY: { specular: 0, sharp: 4, edgeShade: 0, fresnel: 0, caustic: 0 },
    S: settings, KIND: { panel: { blur: () => 8, k: 0.7, bezelK: 1.1, thickK: 1.5 } },
    getMaps: (_w,_h,_r,options) => {lastOptions=options;return currentMap;}, lightAngle: () => angle, lightRow: () => 'matrix',
    separateInputCore: true, physicalSpread: vm.runInNewContext(spreadSource + "\nphysicalSpread", {singlePassAvailable:false, S:settings}),
    controlCoreFilter: (src, w, h, r, blur) => [src, w, h, r, blur].join(':'),
    physicalFilter(_maps, o) { builds++; return o.controlCore ? 'lens+core' : 'lens'; },
    resizePhysicalFilter() { sizes++; },
    filterOf(item) { bounds++; return item.filter ||= { querySelectorAll: () => lights }; },
});
build(it, plainElement, 374, 717, 20);
const filter = it.filter;
build(it, plainElement, 374, 717, 20);
assert.equal(builds, 1); assert.equal(sizes, 0); assert.equal(bounds, 1);
build(it, plainElement, 374, 600, 20);
assert.equal(builds, 1); assert.equal(sizes, 1); assert.equal(bounds, 2); assert.equal(it.filter, filter);
// 1.4.4-local.8 以后滤镜只保留弧度（ARC_ONLY），没有光照节点；换光源角度不应重建
angle = 90;
build(it, plainElement, 374, 600, 20);
assert.equal(builds, 1, 'Arc-only filters must not rebuild on a light-angle change');
settings.pAberration = 0;
build(it, plainElement, 374, 600, 20);
assert.equal(builds, 2);
currentMap = full;
build(it, plainElement, 374, 600, 20);
assert.equal(builds, 3);
it.physical = null;
build(it, plainElement, 374, 600, 20);
assert.equal(builds, 4);
passed.push('Unchanged material reuses nodes; resize only patches bounds; parameter, map and engine changes rebuild; arc-only light changes do not rebuild');

const composerItem={kind:'panel'},composerElement={...plainElement,composer:true};
build(composerItem,composerElement,344,478,30);
const composerBuilds=builds;
assert.equal(lastOptions.profile,'lens');assert.equal(lastOptions.magnify,1.35);assert.equal(lastOptions.blur,6);
settings.pBezel=80;settings.pMagnify=8;
build(composerItem,composerElement,344,478,30);
assert.equal(builds,composerBuilds,'Composer material must reuse its stable map despite unrelated global lens values');
passed.push('Composer sheets use the clear liquid lens and reuse the cached map');

const inputElement = { ...plainElement, input: true };
const draft = { kind: 'panel', draft: true, id: 'composer' };
build(draft, inputElement, 340, 54, 25);
assert.equal(draft.physical.splitCore, true);
assert.equal(draft.filter.innerHTML, 'lens');
assert.equal(draft.inputCore.id, 'composer-core');
const core = draft.inputCore.filter;
assert.equal(core.innerHTML, 'SourceGraphic:340:54:25:3');
const draftBounds = bounds;
build(draft, inputElement, 340, 54, 25);
assert.equal(bounds, draftBounds, 'Same-height typing must reuse both stages');
settings.pStrength += .1;
build(draft, inputElement, 340, 54, 25);
assert.equal(bounds, draftBounds + 1, 'A lens-only change must leave the mask alone');
for (const [h, r] of [[102, 25], [102, 30], [54, 25]]) {
    build(draft, inputElement, 340, h, r);
    assert.equal(draft.inputCore.filter, core);
    assert.equal(core.innerHTML, 'SourceGraphic:340:' + h + ':' + r + ':3');
}
const otherControl = { kind: 'panel' };
build(otherControl, inputElement, 340, 54, 25);
assert.equal(otherControl.filter.innerHTML, 'lens+core');
assert.equal(otherControl.inputCore, undefined);
passed.push('TT draft glass shares one refracted image, reuses its mask and follows height and radius changes; other controls keep one filter');

currentMap=tiled;
settings.pBezel=10;
const tall={kind:'panel',draft:true,id:'tall'};
build(tall,inputElement,270,174,28);
const tallBuilds=builds, tallSizes=sizes;
build(tall,inputElement,270,150,28);
assert.equal(builds,tallBuilds);
assert.equal(sizes,tallSizes+1);
assert.equal(tall.inputCore.filter.innerHTML,'SourceGraphic:270:150:28:3');
let selecting=false;
const prepareBody=source.match(/function preparingSelection[\s\S]*?function prepareShorterDraft\([\s\S]*?\n\}/)[0];
const pending=new Map(), warmed=[], masks=[], rims=[];
let serial=0;
const warm=vm.runInNewContext(prepareBody+';prepareShorterDraft',{
    S:{enabled:true,pThickness:30}, KIND:{bar:{thickK:1}},
    window:{requestIdleCallback:fn=>{pending.set(++serial,fn);return serial;},cancelIdleCallback:id=>pending.delete(id)},
    document:{getElementById:()=>({matches:()=>false,selectionStart:0,selectionEnd:selecting?1:0})}, getComputedStyle:()=>({lineHeight:'24px'}),
    getMaps:(w,h,r)=>warmed.push([w,h,r]),controlCoreFilter:(_,w,h)=>masks.push(h),
    reflections:{prepare:(w,h)=>rims.push(h)},
});
const runIdle=ms=>{
    const [id,fn]=pending.entries().next().value;
    pending.delete(id);
    fn({timeRemaining:()=>ms});
};
tall.renderPath='physical';
const connected={isConnected:true};
warm(tall,connected,270,174,28,{},40);
runIdle(1);
assert.equal(warmed.length,0);
while(pending.size)runIdle(10);
assert.deepEqual(warmed,[[270,150,28],[270,126,28],[270,102,28],[270,78,28],[270,54,27]]);
assert.deepEqual(masks,rims);
warm(tall,connected,270,174,28,{},40);
tall.draft=false;
runIdle(10);
assert.equal(pending.size,0);
assert.equal(warmed.length,5);
tall.draft=true;
selecting=true;
warm(tall,connected,270,174,28,{},40);
runIdle(10);
assert.equal(warmed.length,5);
assert.equal(pending.size,0);
passed.push('Draft resize reuses shared tiles, refreshes the mask and stops idle work after a draft change');

const paintBody = source.match(/function paint\(el, geo\) \{([\s\S]*?)\n\}/)?.[1];
assert(paintBody);
let painted = 0;
const element = { isConnected: true, offsetWidth: 0, offsetHeight: 0, style: {}, classList: { toggle() {} } };
const hiddenItem = { kind: 'bar' };
vm.runInNewContext('(function(el, geo){' + paintBody + '})(el)', {
    lightScope: { visibility() {} },
    measure: e => ({ w: e.offsetWidth, h: e.offsetHeight, r: 0 }), messageSurface: e => e,
    controlSurface: () => false, controlReadable: () => false, cssGlassActive: () => false, webStyleEnabled: () => false,
    iosWallpaperRequested:()=>false, iosWallpaper:{release(){}}, webGlass: { release() {} }, reflections: { release() {} }, surfaceBlur: () => 1,
    el: element, visibleItems: new Set([element]), items: new Map([[element, hiddenItem]]), trackable: () => true,
    document: { body: { classList: { contains: () => false } } },
    KIND: { bar: { blur: () => 1 } }, S: { saturate: 1, brightness: 1 },
    setPhys() { painted++; },
});
assert.equal(painted, 0); assert.deepEqual(element.style, {});
assert(source.includes('it.physical = null;'), 'Legacy path must invalidate the physical-node cache');
passed.push('Zero-size hidden surfaces keep their valid filter untouched; legacy path invalidates physical cache');

const observerBody = source.match(/new MutationObserver\(muts => \{\n    if \(!S.enabled \|\| !S.fold \|\| dockOn\(\)\) return;([\s\S]*?)\n\}\)\.observe\(holder,/)?.[1];
assert(observerBody);
let folds = 0, layouts = 0, syncs = 0;
const holder = {};
const drawer = { parentElement: holder, classList: { contains: k => k === 'drawer' } };
const panel = { parentElement: drawer, closest: () => null };
const internal = { parentElement: panel, closest: () => null };
const process = vm.runInNewContext('(function(muts){' + observerBody + '})', {
    holder, applyFold() { folds++; },
    scheduleIslandLayout() { layouts++; }, syncFold() { syncs++; },
});
process([{ type: 'childList', target: internal }, { type: 'attributes', target: internal }]);
assert.deepEqual([folds, layouts, syncs], [0, 0, 0]);
process([{ type: 'attributes', target: panel }]);
assert.deepEqual([folds, layouts, syncs], [0, 0, 1]);
process([{ type: 'childList', target: holder }]);
process([{ type: 'childList', target: drawer }]);
assert.deepEqual([folds, layouts, syncs], [2, 2, 1]);
passed.push('Drawer internal changes do not regroup navbar; direct icon/panel additions and open-state changes still update');

console.log(JSON.stringify({ passed }, null, 2));
