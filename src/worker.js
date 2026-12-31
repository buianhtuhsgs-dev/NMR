import {insert,localBytes,archive,imageBudget,locationFor,digest} from './storage.js';
const DOMAIN=['Microbial culture','Animal cell culture','Plant tissue culture','Organoid / 3D culture','Other'];
const CONDITIONS=['Apparently normal','Suspected abnormality','Confirmed contamination','Other confirmed abnormality','Unknown / uncertain'];
const EVIDENCE=['Not assessed','Visual observation','Independent laboratory confirmation','Other'];
const KINDS=['Additional observation','Correction','Verification evidence'];
const enc=new TextEncoder();
const random=()=>crypto.randomUUID();
const now=()=>new Date().toISOString();
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
class Http extends Error{constructor(status,message){super(message);this.status=status}}
const assert=(ok,status,message)=>{if(!ok)throw new Http(status,message)};
const cookie=(key,value,age)=>key+'='+encodeURIComponent(value)+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;
const cookies=r=>Object.fromEntries((r.headers.get('Cookie')||'').split(';').filter(v=>v.includes('=')).map(s=>{let i=s.indexOf('=');try{return [s.slice(0,i).trim(),decodeURIComponent(s.slice(i+1))]}catch{return ['', '']}}));
const hash=async x=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const bounded=(x,max)=>{assert(typeof x==='string'&&x.length<=max,400,'Invalid text field');return x.trim()};
const required=(x,max)=>{const v=bounded(x,max);assert(v.length>0,400,'Required field is missing');return v};
// SQLite evaluates both timestamps at write time, even after a slow upload.
const dbNow="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const dbYesterday="strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')";
const quotaMessage='Daily contribution limit reached. Try again later.';
const quota={samples:10,events:20,reports:10};
// Table names are fixed in code. The count and write share one SQLite statement.
const recentCount=table=>'SELECT COUNT(*) AS n FROM '+table+' WHERE github_id=? AND date>='+dbYesterday;
const ifRoom=table=>' WHERE ('+recentCount(table)+') < '+quota[table];
const first=(env,sql,...params)=>env.DB.prepare(sql).bind(...params).first();
const all=async(env,sql,...params)=>(await env.DB.prepare(sql).bind(...params).all()).results;
const run=(env,sql,...params)=>env.DB.prepare(sql).bind(...params).run();
async function user(req,env){const token=cookies(req).nmr_session;if(!token)return null;const row=await first(env,'SELECT github_id,login FROM sessions WHERE token=? AND expires>?',await hash(token),Date.now());return row?{id:row.github_id,login:row.login,admin:!!env.ADMIN_GITHUB_ID&&String(env.ADMIN_GITHUB_ID)===row.github_id}:null}
function requireUser(u){assert(u,401,'Sign in with GitHub first');return u}
function origin(req){assert(req.headers.get('Origin')===new URL(req.url).origin,403,'Origin verification failed')}
async function readJSON(req){assert((req.headers.get('Content-Length')||0)<=20000,413,'Payload too large');let body=await req.text();assert(body.length<=20000,413,'Payload too large');try{return JSON.parse(body)}catch{throw new Http(400,'Invalid JSON')}}
function existingSample(row){
 assert(!row.removed,410,'Prior contribution removed');
 return json({id:row.id});
}
function imageType(bytes){let b=new Uint8Array(bytes);if(b.length>=8&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47&&b[4]===0x0d&&b[5]===0x0a&&b[6]===0x1a&&b[7]===0x0a)return 'image/png';if(b.length>=4&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return 'image/jpeg';if(b.length>=12&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')return 'image/webp';return null}
function metadata(d){assert(d&&typeof d==='object',400,'Invalid metadata');assert(DOMAIN.includes(d.domain)&&CONDITIONS.includes(d.condition),400,'Choose a biological system and condition');assert(d.rights==='on'&&d.agreement==='on',400,'Confirm sharing rights and append-only terms');let v={domain:d.domain,condition:d.condition,license:'CC BY 4.0',rights_confirmed:true,terms_version:'2026-12-30'};for(const k of ['organism','medium','batch','timepoint','culture','imaging','related'])v[k]=bounded(d[k]??'',200);v.verification=bounded(d.verification??'',500);v.notes=bounded(d.notes??'',3000);v.evidence=d.evidence||EVIDENCE[0];assert(EVIDENCE.includes(v.evidence),400,'Invalid evidence option');assert(Array.isArray(d.custom)&&d.custom.length<=10,400,'Too many custom fields');v.custom=d.custom.map(pair=>{assert(Array.isArray(pair)&&pair.length===2,400,'Invalid custom field');return [required(pair[0],80),required(pair[1],250)]});return v}
async function captcha(token,env,url){assert(env.TURNSTILE_SECRET&&env.TURNSTILE_SITE_KEY,503,'Contribution verification is not configured');assert(typeof token==='string'&&token.length>0&&token.length<=2048,400,'Complete the verification challenge');let response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token})});let v=await response.json();assert(v.success===true&&v.hostname===url.hostname,400,'Verification failed; please retry')}
async function enrich(env,rows,events=false){if(!rows.length)return [];const ids=rows.map(r=>r.id);const images=await all(env,'SELECT id,sample_id,name,mime,size FROM images WHERE sample_id IN ('+ids.map(()=>'?').join(',')+')',...ids);let ev=events?await all(env,'SELECT sample_id,contributor,date,kind,text FROM events WHERE sample_id=? ORDER BY date',ids[0]):[];return rows.map(r=>({id:r.id,date:r.date,contributor:r.contributor,...JSON.parse(r.metadata),images:images.filter(i=>i.sample_id===r.id).map(i=>({id:i.id,name:i.name,mime:i.mime,size:i.size,url:'/image/'+i.id})),...(events?{events:ev}: {})}))}
async function oauth(req,env,url){if(url.pathname==='/auth/login'){assert(env.GITHUB_CLIENT_ID&&env.GITHUB_CLIENT_SECRET,503,'GitHub sign-in is not configured');const state=random()+random(), verifier=random()+random();const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(verifier))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const params=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:url.origin+'/auth/callback',state,code_challenge:challenge,code_challenge_method:'S256'});const h=new Headers({Location:'https://github.com/login/oauth/authorize?'+params,'Cache-Control':'no-store'});h.append('Set-Cookie',cookie('nmr_oauth_state',state,600));h.append('Set-Cookie',cookie('nmr_oauth_verifier',verifier,600));return new Response(null,{status:302,headers:h})}
if(url.pathname==='/auth/callback'){const c=cookies(req);assert(c.nmr_oauth_state&&c.nmr_oauth_verifier&&url.searchParams.get('state')===c.nmr_oauth_state&&url.searchParams.get('code'),403,'Invalid or expired login request');let r=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code:url.searchParams.get('code'),redirect_uri:url.origin+'/auth/callback',code_verifier:c.nmr_oauth_verifier})});let t=await r.json();assert(r.ok&&t.access_token,401,'GitHub login failed');let p=await fetch('https://api.github.com/user',{headers:{Authorization:'Bearer '+t.access_token,'User-Agent':'NMR Repository',Accept:'application/vnd.github+json'}});let g=await p.json();assert(p.ok&&g.id&&g.login,401,'GitHub identity unavailable');const token=random()+random();await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),env.DB.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(await hash(token),String(g.id),g.login,Date.now()+7*86400000)]);const h=new Headers({Location:'/#contribute','Cache-Control':'no-store'});h.append('Set-Cookie',cookie('nmr_session',token,604800));h.append('Set-Cookie',cookie('nmr_oauth_state','',0));h.append('Set-Cookie',cookie('nmr_oauth_verifier','',0));return new Response(null,{status:302,headers:h})}
throw new Http(404,'Not found')}
async function handle(req,env){const url=new URL(req.url),p=url.pathname,m=req.method;
if(p.startsWith('/auth/')){assert(m==='GET',405,'Method not allowed');return oauth(req,env,url)}
if(p.startsWith('/image/')){assert(m==='GET',405,'Method not allowed');const id=p.split('/')[2];const row=await first(env,'SELECT i.id,i.size,i.remote,i.digest,i.mime,i.bytes,i.name FROM images i JOIN samples s ON s.id=i.sample_id WHERE i.id=? AND s.removed=0',id);assert(row,404,'Image unavailable');
let image;
if(row.remote){
 const target=locationFor(env.HF_DATASET,row);
 assert(row.remote===target,502,'Archive location mismatch');
 const response=await fetch(target,{headers:{'Cache-Control':'no-cache'}});
 assert(response.status===200 && Number(response.headers.get('Content-Length'))<=row.size,502,'Archive unavailable');
 image=await response.arrayBuffer();
 assert(image.byteLength===row.size && await digest(image)===row.digest,502,'Archive verification failed');
}else{
 image=await localBytes(env.DB,row);
}
return new Response(image,{headers:{'Content-Type':row.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="'+row.name.replace(/[^a-zA-Z0-9._-]/g,'_')+'"'}})}
if(!p.startsWith('/api/'))return env.ASSETS.fetch(req);
if(!['GET','POST'].includes(m))throw new Http(405,'Method not allowed');if(p==='/api/archive'){
 const key=env.ARCHIVE_KEY;
 return archive(req,env,typeof key==='string'&&key.length>=32&&req.headers.get('Authorization')==='Bearer '+key);
}
if(m==='POST')origin(req);
let u=await user(req,env);
if(p==='/api/me'&&m==='GET')return json({user:u?{login:u.login,admin:u.admin}:null});
if(p==='/api/config'&&m==='GET')return json({turnstileSiteKey:env.TURNSTILE_SITE_KEY||'',observationsPer24h:quota.samples});
if(p==='/api/logout'&&m==='POST'){const tok=cookies(req).nmr_session;if(tok)await run(env,'DELETE FROM sessions WHERE token=?',await hash(tok));return json({ok:true},200,{'Set-Cookie':cookie('nmr_session','',0)})}
if(p==='/api/stats'&&m==='GET'){let a=await first(env,'SELECT COUNT(*) AS samples, COUNT(DISTINCT github_id) AS contributors FROM samples WHERE removed=0');let b=await first(env,'SELECT COUNT(*) AS images FROM images');return json({...a,...b})}
if(p==='/api/log'&&m==='GET')return json({entries:await all(env,'SELECT sample_id,date,actor,reason,(SELECT COUNT(*) FROM withdrawals w WHERE w.sample_id=moderation.sample_id) AS pending FROM moderation ORDER BY date DESC LIMIT 500')});
if(p==='/api/admin/storage'&&m==='GET'){
 assert(u?.admin,403,'Administrator only');
 const budget=await imageBudget(env.DB);
 if(url.searchParams.get('usage')==='only')return json(budget);
 return json({...budget,pending:(await first(env,'SELECT COUNT(*) AS n FROM withdrawals')).n,archived:(await first(env,'SELECT COUNT(*) AS n FROM images WHERE remote IS NOT NULL')).n});
}
if(p==='/api/admin/reports'&&m==='GET'){assert(u?.admin,403,'Administrator only');return json({reports:await all(env,'SELECT id,sample_id,date,reason FROM reports ORDER BY date DESC LIMIT 200')})}
if(p==='/api/samples'&&m==='GET'){let q=bounded(url.searchParams.get('q')||'',200),domain=url.searchParams.get('domain')||'',condition=url.searchParams.get('condition')||'',offset=Number(url.searchParams.get('offset')||0);assert(Number.isInteger(offset)&&offset>=0&&offset<=100000,400,'Invalid page');let where=['removed=0'],values=[];if(domain){assert(DOMAIN.includes(domain),400,'Invalid biological system');where.push('domain=?');values.push(domain)}if(condition){assert(CONDITIONS.includes(condition),400,'Invalid condition');where.push('condition=?');values.push(condition)}if(q){where.push('(instr(lower(id),lower(?))>0 OR instr(lower(metadata),lower(?))>0 OR instr(lower(contributor),lower(?))>0)');values.push(q,q,q)}return json({samples:await enrich(env,await all(env,'SELECT * FROM samples WHERE '+where.join(' AND ')+' ORDER BY date DESC,id DESC LIMIT 50 OFFSET ?',...values,offset))})}
if(p==='/api/samples'&&m==='POST'){requireUser(u);assert((req.headers.get('Content-Length')||0)<=13000000,413,'Upload too large');const f=await req.formData();let request_id=required(f.get('request_id'),100);assert(/^[a-zA-Z0-9-]+$/.test(request_id),400,'Invalid request ID');
// Short-circuit retries and already-full accounts before calling Turnstile.
// This snapshot is advisory. The batch below enforces the limit again.
const prior=await first(env,'SELECT usage.n,s.id,s.removed FROM ('+recentCount('samples')+
 ') AS usage LEFT JOIN samples s ON s.github_id=? AND s.request_id=?',u.id,u.id,request_id);
if(prior.id)return existingSample(prior);
assert(prior.n<quota.samples,429,quotaMessage);
let d;try{d=JSON.parse(required(f.get('metadata'),12000))}catch(e){if(e instanceof Http)throw e;throw new Http(400,'Invalid metadata')};const meta=metadata(d);if(meta.related){assert(/^NMR-[A-Z0-9-]+$/.test(meta.related)&&await first(env,'SELECT id FROM samples WHERE id=? AND removed=0',meta.related),400,'Related observation does not exist')}const files=f.getAll('images');assert(files.length>=1&&files.length<=10&&files.every(i=>i instanceof File&&i.size>0&&i.size<=10000000)&&files.reduce((s,i)=>s+i.size,0)<=12000000,413,'Image limits exceeded');await captcha(f.get('challenge'),env,url);
const id='NMR-'+random().replace(/-/g,'').slice(0,20).toUpperCase();
const statements=[env.DB.prepare(
 'INSERT INTO samples(id,github_id,contributor,date,domain,condition,metadata,request_id) '+
 'SELECT ?,?,?,'+dbNow+',?,?,?,?'+ifRoom('samples')
).bind(id,u.id,u.login,meta.domain,meta.condition,JSON.stringify(meta),request_id,u.id)];
for(const file of files){
 const bytes=await file.arrayBuffer(),mime=imageType(bytes);
 assert(mime&&mime===file.type,400,'File signature does not match supported image type');
 const name=random().slice(0,8)+'.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[mime]);
 statements.push(...await insert(env.DB,id,name,mime,bytes));
}
let failure;
try{
 const [sample]=await env.DB.batch(statements);
 if(sample.meta.changes===1)return json({id},201);
}catch(e){failure=e}
// A concurrent submission with the same request ID may have won the final slot.
const retry=await first(env,'SELECT id,removed FROM samples WHERE github_id=? AND request_id=?',u.id,request_id);
if(retry)return existingSample(retry);
if(!failure)throw new Http(429,quotaMessage);
if(String(failure).includes('storage budget'))throw new Http(503,'Free storage budget reached. Submissions are paused.');
throw failure;
}
if(p.startsWith('/api/profiles/')&&m==='GET'){let login=bounded(decodeURIComponent(p.split('/')[3]),100);return json({samples:await enrich(env,await all(env,'SELECT * FROM samples WHERE contributor=? AND removed=0 ORDER BY date DESC LIMIT 50',login))})}
let a=p.match(/^\/api\/samples\/(NMR-[A-Z0-9-]+)(?:\/(events|reports|remove))?$/);if(a){let [,id,action]=a;let row=await first(env,'SELECT * FROM samples WHERE id=? AND removed=0',id);assert(row,404,'Observation unavailable');if(!action&&m==='GET')return json({sample:(await enrich(env,[row],true))[0]});assert(m==='POST',405,'Method not allowed');requireUser(u);let d=await readJSON(req);
if(action==='events'){
 assert(KINDS.includes(d.kind),400,'Invalid event kind');
 const result=await run(env,'INSERT INTO events(id,sample_id,github_id,contributor,date,kind,text) '+
  'SELECT ?,?,?,?,'+dbNow+',?,?'+ifRoom('events'),random(),id,u.id,u.login,d.kind,required(d.text,3000),u.id);
 assert(result.meta.changes===1,429,quotaMessage);
 return json({ok:true},201);
}
if(action==='reports'){
 const result=await run(env,'INSERT INTO reports(id,sample_id,github_id,date,reason) '+
  'SELECT ?,?,?,'+dbNow+',?'+ifRoom('reports'),random(),id,u.id,required(d.reason,1000),u.id);
 assert(result.meta.changes===1,429,quotaMessage);
 return json({ok:true},201);
}
if(action==='remove'){assert(u.admin,403,'Administrator only');let reason=required(d.reason,1000);await env.DB.batch([env.DB.prepare('INSERT INTO moderation VALUES(?,?,?,?,?)').bind(random(),id,now(),u.login,reason),env.DB.prepare('UPDATE samples SET removed=1 WHERE id=?').bind(id),env.DB.prepare('DELETE FROM images WHERE sample_id=?').bind(id)]);return json({ok:true})}}
throw new Http(404,'Not found')}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){if(e instanceof Http)return json({error:e.message},e.status);console.error('NMR operation failed',e?.name);return json({error:'Operation unavailable. Free-tier resource limits or a temporary service error may be responsible.'},503)}}};
export {metadata,imageType};
