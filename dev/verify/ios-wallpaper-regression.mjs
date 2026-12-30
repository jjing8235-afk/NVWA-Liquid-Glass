import assert from 'node:assert/strict';import {createIOSWallpaperRefraction,wallpaperPlacement} from '../../ios-wallpaper-refraction.js';
const base={width:400,height:300,imageWidth:200,imageHeight:200};
assert.deepEqual(wallpaperPlacement({...base,size:'cover'}),{width:400,height:400,x:0,y:-50});
assert.deepEqual(wallpaperPlacement({...base,size:'contain'}),{width:300,height:300,x:50,y:0});
assert.deepEqual(wallpaperPlacement({...base,size:'100% 100%'}),{width:400,height:300,x:0,y:0});
assert.deepEqual(wallpaperPlacement({...base,size:'50% auto',position:'left top'}),{width:200,height:200,x:0,y:0});
assert.deepEqual(wallpaperPlacement({...base,size:'auto 100%',position:'right bottom'}),{width:300,height:300,x:100,y:0});
assert.equal(wallpaperPlacement({...base,width:0}),null);assert.equal(wallpaperPlacement({...base,size:'calc(100% - 2px) auto'}),null);assert.equal(wallpaperPlacement({...base,position:'right 10px top 20px'}),null);
console.log('PASS wallpaper foreground cover/contain/stretch/position geometry and unsupported-layout fallback');

const wallpaperStyle={backgroundImage:'url("wallpaper.png")',backgroundSize:'cover',backgroundPosition:'50% 50%',backgroundRepeat:'no-repeat',filter:'brightness(0.94)'};
const backdrop={getBoundingClientRect:()=>({width:400,height:300,left:0,top:0})};
const hostClasses=new Set(), children=[];
const host={isConnected:true,classList:{add:name=>hostClasses.add(name),remove:name=>hostClasses.delete(name)},getBoundingClientRect:()=>({width:350,height:220,left:20,top:35}),prepend:plane=>children.unshift(plane)};
const doc={addEventListener(){},removeEventListener(){},createElement:()=>({classList:{toggle(name,on){this[name]=on;}},style:{setProperty(name,value){this[name]=value;}},setAttribute(){},append(el){this.child=el;},after(el){children.splice(children.indexOf(this)+1,0,el);},remove(){children.splice(children.indexOf(this),1);}})};
let bitmap;
const win={Image:class{constructor(){bitmap=this;this.naturalWidth=200;this.naturalHeight=200;}},getComputedStyle:()=>wallpaperStyle,addEventListener(){},removeEventListener(){}};
let disposed=0;
const layer=createIOSWallpaperRefraction({win,doc,background:()=>backdrop,hostClass:'crop-host',planeClass:'crop-plane',rimClass:'crop-rim',bleed:24,inheritSourceFilter:true,
    layoutPlane(_plane,_host,_rect,_bleed,rim,geometry){return rim?geometry.filter:'';},disposeRim(){disposed++;}});
layer.setEnabled(true);
assert.equal(layer.paint(host,'blur(6px)'),false,'Use native CSS while the bitmap is loading');
bitmap.onload();
assert.equal(layer.paint(host,'blur(6px)'),true);
assert(hostClasses.has('crop-host'));
assert.equal(children[0].className,'crop-plane');
assert.equal(children[0].style.backgroundPosition,'4px -61px');
assert.equal(children[0].style.inset,'-24px');
assert.equal(children[0].style['--ilg-wallpaper-bleed'],'24px','The inner glint follows the sampled crop without a rim');
assert.equal(children[0].style.filter,'brightness(0.94) blur(6px)');
assert.equal(children.length,1,'CSS fallback uses only the unshifted blur crop');
const [bodyCrop]=children;
const rimGeometry={filter:'url(#physical-rim)'};
assert.equal(layer.paint(host,'blur(6px)',rimGeometry),true);
assert.equal(children.length,2);
assert.equal(children[1].className,'crop-rim');
assert.equal(children[1].classList['ilg-rim-off'],false);
layer.paint(host,'blur(6px)',{filter:''});
assert.equal(children[1].hidden,true);
assert.equal(children[1].classList['ilg-rim-off'],true);
layer.paint(host,'blur(6px)',rimGeometry);
assert.equal(children[1].hidden,false);
assert.equal(children[1].classList['ilg-rim-off'],false);
assert.equal(children[1].style.backgroundPosition,bodyCrop.style.backgroundPosition);
assert.equal(children[1].style.filter,'brightness(0.94) url(#physical-rim)');
assert.equal(children[1].style['--ilg-wallpaper-bleed'],'24px');
assert.equal(layer.paint(host,'blur(6px)'),true);
assert.deepEqual(children,[bodyCrop],'Disabling the rim leaves the body crop in place');
assert.equal(disposed,1);
assert.equal(layer.paint(host,'blur(6px)',rimGeometry),true);
layer.setEnabled(false);
assert.equal(children.length,0);
assert.equal(disposed,2);
assert(!hostClasses.has('crop-host'));
console.log('PASS wallpaper crop preserves source placement and releases on disable');

// The long-message crop must survive live setting changes, and leave no sibling
// behind when the renderer falls back or a message shrinks.
host.after = sheet => children.push(sheet);
layer.setEnabled(true);
layer.paint(host, 'blur(3px)', rimGeometry, 'sheet');
bitmap.onload();
assert(layer.paint(host, 'blur(3px)', rimGeometry, 'sheet'));
const [outer, sheet] = children;
assert.equal(outer.className, 'crop-rim');
assert.equal(sheet.className, 'sheet');
assert.equal(sheet.child.className, 'crop-plane');
assert.equal(sheet.child.style.inset, undefined);
assert.equal(sheet.child.style.backgroundPosition, outer.style.backgroundPosition);
assert(layer.paint(host, 'blur(12px)', null, 'sheet'));
assert.deepEqual(children, [sheet]);
assert.equal(sheet.child.style.filter, 'brightness(0.94) blur(12px)');
assert(layer.paint(host, 'blur(2px)'));
assert.equal(children.length, 1);
assert.equal(children[0].className, 'crop-plane');
layer.setEnabled(false);
assert.equal(children.length, 0);
console.log('PASS native message sheet reuse, rim independence and teardown');

// A scroll in a sibling plugin must not schedule artwork or force chat layout.
const events = new Map(), frames = new Map(), phases = [];
let serial = 0;
Object.assign(doc, {
    addEventListener(type, fn) { events.set(type, fn); },
    removeEventListener(type, fn) { if (events.get(type) === fn) events.delete(type); },
});
win.requestAnimationFrame = fn => { frames.set(++serial,fn); return serial; };
win.cancelAnimationFrame = id => frames.delete(id);
const rows = [0, 1].map(i => ({ ...host,
    parentElement: { getBoundingClientRect() { phases.push('read' + i); return {i}; } },
}));
const test = createIOSWallpaperRefraction({win, doc, background: () => backdrop,
    layoutPlane(_plane, _el, _rect, _bleed, _rim, _geo, clip) { phases.push('write' + clip.i); },
});
test.setEnabled(true);
test.paint(rows[0], 'blur(6px)');
bitmap.onload();
for (const row of rows) test.paint(row, 'blur(6px)');
phases.length = 0;
const scroll = contains => events.get('scroll')({type:'scroll',target:{nodeType:1,contains}});
scroll(() => false);
assert.equal(frames.size, 0);
for(let i=0;i<10;i++)scroll(el => rows.includes(el));
assert.equal(frames.size, 1);
for(const fn of frames.values()) fn();
frames.clear();
assert.deepEqual(phases, ['read0','read1','write0','write1']);
scroll(() => true);
test.destroy();
assert.equal(events.size + frames.size, 0);
console.log('PASS independent popup scrolling, coalesced chat crops, read-before-write, cleanup');
