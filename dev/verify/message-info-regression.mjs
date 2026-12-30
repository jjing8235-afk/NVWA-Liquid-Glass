import assert from 'node:assert/strict';
import { createMessageInfo, replyInfo } from '../../message-info.js';

const S = {enabled:true, floorMode:'top', showFirstToken:true, showOutputTime:true, showReplyTokens:true};
const message = {gen_started:new Date(10000), gen_finished:new Date(15000), mes:'abc',
    extra:{reasoning:'r', time_to_first_token:1200, token_count:320}};
assert.deepEqual(replyInfo(message,S), ['首字 1.2s','输出 ≈3.8s','320 tk']);
assert.deepEqual(replyInfo(message,S,{firstAt:11500}), ['首字 1.2s','输出 3.5s','320 tk']);
assert.deepEqual(replyInfo({...message,is_user:true},S), []);
assert.deepEqual(replyInfo({...message,is_system:true},S), []);
assert.deepEqual(replyInfo({...message,extra:{}},S), []);
assert.deepEqual(replyInfo({...message,extra:{time_to_first_token:NaN,token_count:-1}},S), []);
assert.deepEqual(replyInfo({...message,extra:{time_to_first_token:0}},S), ['首字 0.0s','输出 ≈5.0s']);
assert.deepEqual(replyInfo(message,{showReplyTokens:true}), ['320 tk']);
assert.deepEqual(replyInfo({...message,extra:{}},S,{wait:1200,firstAt:11200,estimated:true}), ['首字 ≈1.2s','输出 ≈3.8s']);

const handlers = {}, frames = [];
globalThis.requestAnimationFrame = fn => frames.push(fn);
globalThis.MutationObserver = class {observe(){} disconnect(){}};
globalThis.document = {createElement:()=>({getAttribute(k){return this[k]},setAttribute(k,v){this[k]=v},replaceChildren(...nodes){this.tags=nodes.map(n=>n.textContent)}})};
let badge, counts = 0;
const head = {append(node){badge=node},querySelector:()=>badge};
const row = {isConnected:true,matches:()=>true,getAttribute:k=>k==='mesid'?'0':'false',querySelector:()=>head};
const list = {querySelectorAll:()=>[row],querySelector:()=>row};
const host = {chat:[message],eventTypes:new Proxy({},{get:(_,key)=>key}),eventSource:{on:(event,fn)=>handlers[event]=fn},
    streamingProcessor:{messageId:0,timeStarted:new Date(10000),createdAt:new Date(10300),timeToFirstToken:1200},
    async getTokenCountAsync(text){counts++;assert.equal(text,'rabc');return 13}};
const flush = () => frames.splice(0).forEach(fn=>fn());
delete message.extra.token_count;
createMessageInfo(list,S,()=>host)();
flush();
assert.equal(counts,0);
handlers.GENERATION_STARTED();
for(let i=0;i<60;i++) handlers.STREAM_TOKEN_RECEIVED();
assert.equal(frames.length,0);
handlers.CHARACTER_MESSAGE_RENDERED(0);
await new Promise(resolve=>setTimeout(resolve,0));
flush();
assert.equal(counts,1);
assert.deepEqual(badge.tags,['首字 1.2s','输出 3.5s','≈13 tk']);
message.swipe_id=1;
message.extra={token_count:12};
handlers.MESSAGE_SWIPED(0);
flush();
assert.deepEqual(badge.tags,['12 tk']);
console.log('PASS reply metrics, timing, tokenizer and swipe isolation');
