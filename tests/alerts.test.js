import test from 'node:test';
import assert from 'node:assert/strict';
import {watchStorage} from '../public/storage-alerts.js';

// Offline browser doubles. Never request real notification permissions.
test('admin alert follows the counter, deduplicates desktop notices and stops at logout',async t=>{
 const buttons={}, notices=[];
 const node=()=>({
  dataset:{},hidden:false,textContent:'',setAttribute(name,value){this[name]=value},
  replaceChildren(){this.content=[]},append(...parts){this.content.push(...parts)},
  querySelector(name){return buttons[name]??=node()},remove(){this.removed=true}
 });
 let banner,tick,visibility,reads=0;
 const main={before(el){banner=el}},panel=node();
 const document={
  createElement:node, hidden:false, querySelector:s=>s==='main'?main:panel,
  addEventListener:(_,fn)=>visibility=fn, removeEventListener:()=>visibility=null
 };
 class Notice {
  static permission='default';
  static async requestPermission(){return 'granted'}
  constructor(title){notices.push(title)}
  close(){}
 }
 const old={};
 for(const [key,value] of Object.entries({document,location:{hash:'#reports'},window:{Notification:Notice},
   Notification:Notice,setInterval:(fn,ms)=>{assert.equal(ms,60000);tick=fn;return 1},clearInterval:()=>tick=null})){
  old[key]=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
 }
 t.after(()=>{for(const [k,prop] of Object.entries(old)){if(prop)Object.defineProperty(globalThis,k,prop);else delete globalThis[k]}});
 let data={level:'normal',used:0,cap:450000000};
 const watch=watchStorage(async path=>{
  assert.equal(path,'admin/storage?usage=only');reads++;
  if(!data)throw Error('offline');
  return data;
 });
 watch.mount(panel,data);
 assert.equal(banner.hidden,true);
 data={...data,used:300000000,level:'warning'};
 await tick();
 assert.equal(banner.hidden,false);
 assert.match(buttons.output.textContent,/300 MB reached/);
 assert.equal(notices.length,0);
 await buttons.button.onclick();
 await tick();
 assert.equal(notices.length,1);
 data={...data,used:400000000,level:'critical'};
 await tick();await tick();
 assert.equal(banner.dataset.level,'critical');
 assert.equal(buttons.progress.value,400000000);
 assert.equal(notices.length,2);
 data={...data,used:350000000,level:'warning'};
 await tick();
 assert.equal(notices.length,2);
 data=null;await tick();
 assert.equal(banner.dataset.level,'unknown');
 assert.equal(buttons.progress.hidden,true);
 data={level:'normal',used:1000,cap:450000000};
 await tick();
 assert.equal(banner.hidden,true);
 data={...data,used:300000001,level:'warning'};
 await tick();assert.equal(notices.length,3);
 await buttons.button.onclick();document.hidden=true;
 const count=reads;
 await tick();assert.equal(count,reads);
 document.hidden=false;visibility();assert.equal(reads,count+1);
 watch.stop();
 assert.equal(tick,null);
 assert.equal(visibility,null);
 assert.equal(banner.removed,true);
});
