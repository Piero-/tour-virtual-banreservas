import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('Wrapped presence only counts visible publications and cleans up on exit',()=>{
 const requests=[],events={},windowEvents={};let tick,cleared=false;
 const document={visibilityState:'visible',addEventListener:(name,fn)=>events[name]=fn,removeEventListener:name=>delete events[name]};
 const window={addEventListener:(name,fn)=>windowEvents[name]=fn,removeEventListener:name=>delete windowEvents[name]};
 const context=vm.createContext({crypto:{randomUUID:()=> 'session-id'},localStorage:{getItem:()=> 'same-browser',setItem:()=>{}},document,window,fetch:(url,options)=>{requests.push({url,...JSON.parse(options.body)});return Promise.resolve();},setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>cleared=true});
 vm.runInContext(readFileSync(new URL('./src/wrapped-presence.js',import.meta.url),'utf8').replace('export function','function'),context);
 const stop=context.trackWrappedPresence('/publication/presence');assert.equal(requests[0].active,true);assert.equal(requests[0].viewerId,'same-browser');
 document.visibilityState='hidden';events.visibilitychange();assert.equal(requests.at(-1).active,false);
 document.visibilityState='visible';tick();assert.equal(requests.at(-1).active,true);
 windowEvents.pagehide();assert.equal(requests.at(-1).active,false);
 stop();assert.ok(cleared);assert.deepEqual(Object.keys(events),[]);assert.deepEqual(Object.keys(windowEvents),[]);
});
