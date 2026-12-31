export const cap=450000000;
// Decimal MB, matching the insert trigger. Count all pending bytes, even when
// the per-run archive batch is only the first 20 images.
export async function imageBudget(db) {
 try {
  const {bytes:used}=await db.prepare('SELECT bytes FROM storage_budget WHERE id=1').first();
  if(Number.isSafeInteger(used)&&used>=0) {
   const level=used>=400_000_000?'critical':used>=300_000_000?'warning':'normal';
   return {used,cap,level};
  }
 } catch {
  // Failure to read status must not block the operation that frees space.
 }
 return {used:null,cap,level:'unknown'};
}

export async function digest(bytes){
 const d=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export async function insert(db,id,name,mime,bytes){
 const key=crypto.randomUUID(), step=900000;
 // D1 executes this whole batch in order. If the quota prevented the parent
 // insert, skip all image and chunk writes without touching the byte counter.
 const ops=[db.prepare('INSERT INTO images(id,sample_id,name,mime,size,bytes,digest) '+
  'SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM samples WHERE id=?)')
  .bind(key,id,name,mime,bytes.byteLength,bytes.slice(0,step),await digest(bytes),id)];
 for(let i=step;i<bytes.byteLength;i+=step)
  ops.push(db.prepare('INSERT INTO chunks(image_id,part,data) '+
   'SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM images WHERE id=?)')
   .bind(key,i/step,bytes.slice(i,i+step),key));
 return ops;
}
export async function localBytes(db,row){
 const out=new Uint8Array(row.size);
 let pos=0;
 for(let part=0;pos<row.size;part++){
  const blob=part===0?row.bytes:(await db.prepare('SELECT data FROM chunks WHERE image_id=? AND part=?').bind(row.id,part).first())?.data;
  const data=new Uint8Array(blob);
  if(!data.length)throw Error('Missing image chunk');
  out.set(data,pos);pos+=data.length;
 }
 return out;
}
export function locationFor(repo,img){
 if(!/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/.test(repo))throw Error('Invalid HF dataset');
 return 'https://huggingface.co/datasets/'+repo+'/resolve/main/images/'+img.id.slice(0,2)+'/'+img.id+'/'+img.name;
}
export async function archive(request,env,authOK){
 const db=env.DB;
 const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
 if(!authOK||!env.HF_DATASET)return reply({error:"Archive disabled or unauthorized"},403);
 if(request.method==='GET'){
  const rows=(await db.prepare('SELECT i.id,i.name,i.size,i.digest FROM images i JOIN samples s ON s.id=i.sample_id WHERE i.remote IS NULL AND s.removed=0 ORDER BY s.date LIMIT 20').all()).results;
  const pending=(await db.prepare('SELECT path FROM withdrawals LIMIT 100').all()).results;
  return reply({repo:env.HF_DATASET,storage_level:(await imageBudget(db)).level,items:rows.map(i=>({...i,url:locationFor(env.HF_DATASET,i)})),pending});
 }
 const body=await request.json();
 if(body.withdrawn){
  const prefix='https://huggingface.co/datasets/'+env.HF_DATASET+'/resolve/main/images/';
  if(!body.withdrawn.startsWith(prefix)||!(await db.prepare('SELECT path FROM withdrawals WHERE path=?').bind(body.withdrawn).first()))return reply({error:'Unknown withdrawal'},404);
  const head=await fetch(body.withdrawn,{method:'HEAD',redirect:'manual'});
  if(head.status!==404)return reply({error:'Withdrawal not confirmed'},409);
  await db.prepare('DELETE FROM withdrawals WHERE path=?').bind(body.withdrawn).run();
  return reply({ok:true});
 }
 const row=await db.prepare('SELECT * FROM images WHERE id=? AND remote IS NULL').bind(body.id).first();
 if(!row)return reply({error:'Unavailable or already archived'},409);
 const target=locationFor(env.HF_DATASET,row);
 const expected=row.digest||await digest(await localBytes(db,row));
 const response=await fetch(target,{headers:{'Cache-Control':'no-cache'}});
 if(!response.ok||Number(response.headers.get('Content-Length'))>row.size)return reply({error:'Remote unavailable'},409);
 const copy=await response.arrayBuffer();
 if(copy.byteLength!==row.size||await digest(copy)!==expected)return reply({error:'Checksum mismatch'},409);
 const saved=await db.prepare('UPDATE images SET remote=?,bytes=zeroblob(0),digest=? WHERE id=? AND remote IS NULL RETURNING id').bind(target,expected,row.id).first();
 return saved?reply({ok:true}):reply({error:'Record changed'},409);
}
