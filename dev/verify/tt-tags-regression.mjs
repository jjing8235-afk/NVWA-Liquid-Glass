import assert from 'node:assert/strict';
import fs from 'node:fs';
import {patchTTMessageTags} from '../host-performance/chat-renderer-patch.mjs';
import {syncHostPerformance,disableHostPerformance,getHostPerformanceCapabilities} from '../../host-performance.js';

const original = process.env.NVWA_TT_TAGS ? fs.readFileSync(process.env.NVWA_TT_TAGS, 'utf8') : [
    '',
    'export function applyCharacterTagsToMessageDivs({ mesIds = [] } = {}) {',
    '    try {',
    '        const ids = Array.isArray(mesIds) ? mesIds : (mesIds == null ? [] : [mesIds]);',
    '        const messages = ids.length > 0',
    '            ? $(\'#chat > \' + ids.map(id => `.mes[mesid="${id}"]`).join(\', #chat > \'))',
    "            : $('#chat').children('.mes');",
    '    } catch (error) { throw error; }',
    '}',
].join('\n');
const patched = patchTTMessageTags(original);
assert.throws(()=>patchTTMessageTags(patched));
assert.throws(()=>patchTTMessageTags(original.replace('ids.length > 0','ids.length !== 0')));
const lookup = patched.slice(patched.indexOf('        const ids = Array.isArray(mesIds)'),patched.indexOf(';',patched.indexOf('const messages = rows ?'))+1);
const query = new Function('mesIds','document','$',lookup+'\nreturn messages;');
const rows = Array.from({length:70},(_,i)=>({classList:{contains:()=>i!==19}, getAttribute:()=>String(i)}));
const doc={getElementById:()=>({children:rows})};
const run=ids=>query(ids,doc,value=>value==='#chat'?{children:()=>rows}:value);
const ids=Array.from({length:40},(_,i)=>39-i);
const native=run(ids);
assert.equal(typeof native,'string');
globalThis[Symbol.for('nvwa.liquidGlass.messageTags')]=2;
syncHostPerformance(true,true);
assert.deepEqual(getHostPerformanceCapabilities(),{depthScan:false,messageTags:true,keyboard:false});
assert.deepEqual(run([...ids,1,100]),rows.slice(0,40).filter((_,i)=>i!==19));
assert.deepEqual(run([]),rows);
assert.equal(typeof run(ids.slice(0,31)),'string');
assert.equal(typeof run([...ids,'3']),'string');
assert.equal(typeof run(5),'string');
disableHostPerformance();
assert.equal(run(ids),native);
console.log('TT tag lookup passed, including native fallback and disable.');
