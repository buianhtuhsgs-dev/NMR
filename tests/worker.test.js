import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import worker,{metadata,imageType} from '../src/worker.js';
const db=new DatabaseSync(':memory:');db.exec(fs.readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
db.exec(fs.readFileSync(new URL('../migrations/0002_storage.sql',import.meta.url),'utf8'));
function bind(sql,values=[]){let q=db.prepare(sql);const normalize=v=>v instanceof ArrayBuffer?new Uint8Array(v):v;let v=values.map(normalize);return {bind:(...args)=>bind(sql,args),first:async()=>q.get(...v),all:async()=>({results:q.all(...v)}),run:async()=>({meta:q.run(...v)}),_run:()=>({meta:q.run(...v)})}}
const env={DB:{prepare:bind,batch:async statements=>{db.exec('BEGIN');try{let results=statements.map(s=>s._run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}},ADMIN_GITHUB_ID:'100',TURNSTILE_SECRET:'fake-test',TURNSTILE_SITE_KEY:'test-key'};
const base='https://nmr.test';
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
await bind('INSERT INTO sessions VALUES(?,?,?,?)',[await hash('user-token'),'200','researcher',Date.now()+86400000]).run();
await bind('INSERT INTO sessions VALUES(?,?,?,?)',[await hash('admin-token'),'100','founder',Date.now()+86400000]).run();
const request=(path,{token,method='GET',body,origin=base}={})=>worker.fetch(new Request(base+path,{method,headers:{...(token?{Cookie:'nmr_session='+token}:{}),...(method==='POST'?{Origin:origin}:{}),...(typeof body==='string'?{'Content-Type':'application/json'}:{})},body}),env);
const meta={domain:'Microbial culture',condition:'Unknown / uncertain',rights:'on',agreement:'on',notes:'Demo test',custom:[['Angle','30 degrees']]};
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
function form(id='test-1'){let f=new FormData();f.set('metadata',JSON.stringify(meta));f.set('request_id',id);f.set('challenge','test');f.append('images',new File([png],'test.png',{type:'image/png'}));return f}
let saved;
test('metadata validation and file signature',()=>{assert.equal(metadata(meta).license,'CC BY 4.0');assert.throws(()=>metadata({...meta,rights:''}));assert.throws(()=>metadata({...meta,notes:'x'.repeat(3001)}));assert.equal(imageType(png), 'image/png');assert.equal(imageType(new Uint8Array([1,2,3])),null)});
test('public read endpoints and rejected anonymous writes',async()=>{let r=await request('/api/stats');assert.deepEqual(await r.json(),{samples:0,contributors:0,images:0});r=await request('/api/samples',{method:'POST',body:form()});assert.equal(r.status,401);r=await request('/api/samples',{method:'POST',token:'user-token',origin:'https://other.test',body:form()});assert.equal(r.status,403)});
test('add observation, repeat same request without duplicate, and read public image',async()=>{let previous=globalThis.fetch;globalThis.fetch=async (url)=>{assert.equal(String(url),'https://challenges.cloudflare.com/turnstile/v0/siteverify');return Response.json({success:true,hostname:'nmr.test'})};try{let r=await request('/api/samples',{token:'user-token',method:'POST',body:form()});assert.equal(r.status,201,await r.clone().text());saved=(await r.json()).id;r=await request('/api/samples',{token:'user-token',method:'POST',body:form()});assert.equal((await r.json()).id,saved);let s=(await (await request('/api/samples/'+saved)).json()).sample;assert.equal(s.contributor,'researcher');assert.equal(s.images.length,1);let image=await request(s.images[0].url);assert.equal(image.status,200);assert.deepEqual(new Uint8Array(await image.arrayBuffer()),png);assert.equal((await (await request('/api/samples?condition=Unknown%20%2F%20uncertain')).json()).samples.length,1)}finally{globalThis.fetch=previous}});
test('append, report, immutable original and admin-only removal',async()=>{assert.ok(saved);let r=await request('/api/samples/'+saved+'/events',{token:'user-token',method:'POST',body:JSON.stringify({kind:'Correction',text:'New observation'})});assert.equal(r.status,201);let s=(await (await request('/api/samples/'+saved)).json()).sample;assert.equal(s.notes,'Demo test');assert.equal(s.events[0].text,'New observation');assert.throws(()=>db.prepare('UPDATE samples SET metadata=? WHERE id=?').run('{}',saved));r=await request('/api/samples/'+saved+'/reports',{token:'user-token',method:'POST',body:JSON.stringify({reason:'review rights'})});assert.equal(r.status,201);r=await request('/api/admin/reports',{token:'user-token'});assert.equal(r.status,403);r=await request('/api/admin/reports',{token:'admin-token'});assert.equal((await r.json()).reports.length,1);r=await request('/api/samples/'+saved+'/remove',{token:'user-token',method:'POST',body:JSON.stringify({reason:'test removal'})});assert.equal(r.status,403);r=await request('/api/samples/'+saved+'/remove',{token:'admin-token',method:'POST',body:JSON.stringify({reason:'test removal'})});assert.equal(r.status,200,await r.clone().text());assert.equal((await request('/api/samples/'+saved)).status,404);assert.equal((await request(s.images[0].url)).status,404);assert.equal((await (await request('/api/log')).json()).entries[0].reason,'test removal');assert.equal(db.prepare('SELECT bytes FROM storage_budget').get().bytes,0)});
const mockChallenge=async()=>Response.json({success:true,hostname:'nmr.test'});
async function addLarge(key,n){
 const f=form(key),bytes=new Uint8Array(n);bytes.set(png);bytes[n-1]=42;
 f.set('images',new File([bytes],'large.png',{type:'image/png'}));
 const r=await request('/api/samples',{token:'user-token',method:'POST',body:f});
 return {status:r.status,id:(await r.json()).id,bytes}
}
test('10 MB round trip, no compression, cap rollback and quota recovery',async t=>{
 t.mock.method(globalThis,'fetch',mockChallenge);
 const a=await addLarge('large',10000000);assert.equal(a.status,201);
 const s=(await (await request('/api/samples/'+a.id)).json()).sample;
 const r=await request(s.images[0].url);assert.deepEqual(new Uint8Array(await r.arrayBuffer()),a.bytes);
 db.exec('UPDATE storage_budget SET bytes=449999999');
 assert.equal((await addLarge('blocked',150)).status,503);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM samples WHERE request_id='blocked'").get().n,0);
 db.exec('UPDATE storage_budget SET bytes=10000000');
 await request('/api/samples/'+a.id+'/remove',{method:'POST',token:'admin-token',body:'{"reason":"test"}'});
 assert.equal(db.prepare('SELECT count(*) n FROM chunks').get().n,0);
 assert.equal((await (await request('/api/admin/storage',{token:'admin-token'})).json()).used,0)
});
test('archive access, bad remote copies, verified offload and withdrawal queue',async t=>{
 let remote=new Uint8Array([1]),head=200;
 t.mock.method(globalThis,'fetch',async (url,options)=>url.includes('turnstile')?mockChallenge():options?.method==='HEAD'?new Response(null,{status:head}):new Response(remote));
 env.HF_DATASET='demo/nmr';env.ARCHIVE_KEY='a'.repeat(40);
 const call=body=>worker.fetch(new Request(base+'/api/archive',{headers:{Authorization:'Bearer '+env.ARCHIVE_KEY},method:body?'POST':'GET',body:body?JSON.stringify(body):null}),env);
 assert.equal((await request('/api/archive')).status,403);
 const a=await addLarge('archive',1000001);const item=(await (await call()).json()).items[0];
 const img='/image/'+item.id;
 assert.equal((await call({id:item.id})).status,409);
 assert.equal((await request(img)).status,200);
 remote=a.bytes;
 assert.equal((await call({id:item.id})).status,200);
 const served=await request(img);assert.equal(served.status,200);assert.equal(served.headers.get("Location"),null);
 assert.deepEqual(new Uint8Array(await served.arrayBuffer()),new Uint8Array(a.bytes));
 remote=new Uint8Array(a.bytes).slice();remote[0]^=1;assert.equal((await request(img)).status,502);remote=a.bytes;
 assert.equal(db.prepare('SELECT bytes FROM storage_budget').get().bytes,0);
 await request('/api/samples/'+a.id+'/remove',{method:'POST',token:'admin-token',body:'{"reason":"test"}'});
 assert.equal((await request(img)).status,404);
 assert.equal((await (await call()).json()).pending.length,1);
 assert.equal((await call({withdrawn:item.url})).status,409);
 head=404;assert.equal((await call({withdrawn:item.url})).status,200);
 assert.equal((await (await call()).json()).pending.length,0)
});

test('storage levels use the full private byte counter with inclusive thresholds',async t=>{
 const {storageView}=await import('../public/storage-alerts.js');
 const key='b'.repeat(40);
 const archiveEnv={...env,HF_DATASET:'demo/nmr',ARCHIVE_KEY:key};
 const state=async()=>worker.fetch(new Request(base+'/api/archive',{headers:{Authorization:'Bearer '+key}}),archiveEnv);
 const admin='/api/admin/storage',quick=admin+'?usage=only';
 for (const path of [admin,quick]) {
  for(const token of [undefined,'user-token']) assert.equal((await request(path,{token})).status,403);
 }
 const denied=await request('/api/archive');
 assert.equal(denied.status,403);
 assert.equal('storage_level' in await denied.json(),false);
 const original=db.prepare('SELECT bytes FROM storage_budget').get().bytes;
 const change=used=>db.prepare('UPDATE storage_budget SET bytes=? WHERE id=1').run(used);
 t.after(()=>change(original));
 for(const [used,level] of [[0,'normal'],[299999999,'normal'],[300000000,'warning'],[399999999,'warning'],
    [400000000,'critical'],[450000000,'critical'],[399999999,'warning'],[1,'normal']]){
  change(used);
  const status={used,cap:450000000,level};
  const detail=await (await request(admin,{token:'admin-token'})).json();
  assert.deepEqual(detail,{...status,archived:0,pending:0});
  const response=await request(quick,{token:'admin-token'});
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.deepEqual(await response.json(),status);
  const batch=await (await state()).json();
  assert.equal(batch.storage_level,level);
  assert.equal('used' in batch,false);
  assert.equal(storageView(detail).level,level);
  if(used===299999999)assert.match(storageView(detail).amount,/299.999999/);
 }
 assert.equal(storageView(null).level,'unknown');
 assert.equal(storageView({used:null,cap:450000000,level:'normal'}).level,'unknown');
 assert.equal(storageView({used:0,cap:450000000}).level,'unknown');
});

test('unavailable budget is never displayed as zero and does not block archive reads',async()=>{
 const failing={...env,DB:{prepare(sql){
  if(sql.includes('storage_budget'))throw Error('counter offline');
  return bind(sql);
 }},HF_DATASET:'demo/nmr',ARCHIVE_KEY:'a'.repeat(40)};
 const r=await worker.fetch(new Request(base+'/api/archive',{headers:{Authorization:'Bearer '+failing.ARCHIVE_KEY}}),failing);
 assert.equal(r.status,200);
 assert.equal((await r.json()).storage_level,'unknown');
});

async function quotaUser(id){
 const token='quota-'+id;
 await bind('INSERT INTO sessions VALUES(?,?,?,?)',[await hash(token),id,'member'+id,Date.now()+86400000]).run();
 return token;
}

// All requests pass the initial quota read before any are allowed to commit.
function simultaneousChallenges(t,n){
 let release;
 const ready=new Promise(resolve=>{release=resolve});
 t.mock.method(globalThis,'fetch',async()=>{
  if(--n===0)release();
  await ready;
  return mockChallenge();
 });
}
const postSample=(token,key)=>request('/api/samples',{method:'POST',token,body:form(key)});
const checkStatuses=(responses,accepted,denied)=>{
 assert.equal(responses.filter(r=>r.status===201).length,accepted);
 assert.equal(responses.filter(r=>r.status===429).length,denied);
};

test('a burst cannot exceed 10 per account or leave rejected image chunks',async t=>{
 const token=await quotaUser('510');
 t.mock.method(globalThis,'fetch',mockChallenge);
 const initial=await postSample(token,'initial');
 assert.equal(initial.status,201);
 const seed=(await initial.json()).id;
 const before=db.prepare('SELECT bytes FROM storage_budget').get().bytes;
 simultaneousChallenges(t,15);
 const image=new Uint8Array(900001);
 image.set(png);
 const results=await Promise.all(Array.from({length:15},(_,i)=>{
  const body=form('burst-'+i);
  body.append('images',new File([image],'chunked.png',{type:'image/png'}));
  return request('/api/samples',{method:'POST',token,body});
 }));
 checkStatuses(results,9,6);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM samples WHERE github_id='510'").get().n,10);
 assert.equal(db.prepare('SELECT bytes FROM storage_budget').get().bytes,before+9*(image.length+png.length));
 assert.equal(db.prepare('SELECT COUNT(*) n FROM chunks').get().n,9);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.equal((await postSample(token,'over-limit')).status,429);
 assert.equal((await (await postSample(token,'initial')).json()).id,seed);
 assert.equal((await postSample(await quotaUser('511'),'initial')).status,201);
});

test('concurrent requests with identical IDs share the last slot and can retry',async t=>{
 const token=await quotaUser('520');
 t.mock.method(globalThis,'fetch',mockChallenge);
 for(let i=0;i<9;i++)assert.equal((await postSample(token,'entry-'+i)).status,201);
 simultaneousChallenges(t,8);
 const replies=await Promise.all(Array.from({length:8},()=>postSample(token,'same')));
 assert.equal(replies.filter(r=>r.status===201).length,1);
 assert.equal(replies.filter(r=>r.status===200).length,7);
 const ids=await Promise.all(replies.map(async r=>(await r.json()).id));
 assert.equal(new Set(ids).size,1);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM images WHERE sample_id=?').get(ids[0]).n,1);
 await request('/api/samples/'+ids[0]+'/remove',{method:'POST',token:'admin-token',body:'{"reason":"test"}'});
 assert.equal((await postSample(token,'same')).status,410);
 assert.equal((await postSample(token,'over')).status,429);
});

test('events and reports have independent, atomic rolling quotas',async t=>{
 t.mock.method(globalThis,'fetch',mockChallenge);
 const token=await quotaUser('530');
 const id=(await (await postSample(token,'normal')).json()).id;
 for(const [path,limit,payload] of [
  ['events',20,{kind:'Correction',text:'Testing'}],
  ['reports',10,{reason:'Testing'}]
 ]){
  const post=()=>request('/api/samples/'+id+'/'+path,{token,method:'POST',body:JSON.stringify(payload)});
  const replies=await Promise.all(Array.from({length:limit+5},post));
  checkStatuses(replies,limit,5);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM '+path+' WHERE github_id=?').get('530').n,limit);
 }
});

test('entries older than 24 hours expire even when the Worker clock is stale',async t=>{
 const token=await quotaUser('540');
 for(let i=0;i<10;i++)db.prepare("INSERT INTO samples (id,github_id,contributor,date,domain,condition,metadata,request_id) VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','-25 hours'),?,?,?,?)")
  .run('old-'+i,'540','member540',meta.domain,meta.condition,'{}','old-'+i);
 t.mock.method(globalThis,'fetch',mockChallenge);
 const stale=Date.now()-2*86400000;
 t.mock.method(Date,'now',()=>stale);
 const r=await postSample(token,'today');
 assert.equal(r.status,201);
 const current=db.prepare("SELECT COUNT(*) n FROM samples WHERE github_id=? AND date>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')").get('540');
 assert.equal(current.n,1);
});

test('public form receives the enforced observation limit',async()=>{
 const config=await (await request('/api/config')).json();
 assert.equal(config.observationsPer24h,10);
});
