"""Run from an operator-controlled machine. No uploads without --apply."""
import os, sys, json, hashlib, urllib.request, urllib.error, urllib.parse, re
from pathlib import Path
from datetime import datetime, timezone
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args): return None
opener=urllib.request.build_opener(NoRedirect)
def call(path,body=None):
    headers={'User-Agent':'NMR-Archive-Sync/0.2'}
    if path=='/api/archive':
        headers.update({'Authorization':'Bearer '+os.environ['ARCHIVE_KEY'],'Content-Type':'application/json'})
    req=urllib.request.Request(origin+path,data=json.dumps(body).encode() if body else None,
        headers=headers)
    with opener.open(req,timeout=60) as response:
        if path=='/api/archive': return json.load(response)
        return response.read(10000001)
def report_storage(level):
    # Only fixed labels go to public Actions logs. Never echo server text or keys.
    messages = {
        'normal': 'Below the image buffer warning threshold.',
        'warning': 'Warning (300 MB). Check the next sync and monitor the buffer in Reports.',
        'critical': 'Critical (400 MB). Check Reports and archive transfers now. Uploads may pause at 450 MB.',
        'unknown': 'Buffer status unavailable. Check the Worker deployment and Reports.',
    }
    if not isinstance(level, str) or level not in messages:
        level = 'unknown'
    message = messages[level]
    title = 'NMR image buffer before sync'
    if os.getenv('GITHUB_ACTIONS') == 'true' and level != 'normal':
        print(f'::warning title={title} ({level})::{message}')
    else:
        print(title, '-', message)
    summary = os.getenv('GITHUB_STEP_SUMMARY')
    if summary:
        try:
            with open(summary, 'a', encoding='utf-8') as out:
                out.write(f'## {title}\n\n{message}\n')
        except OSError:
            print('Could not save the storage summary. Continuing sync.')

def sync(apply):
    state=call('/api/archive')
    repo=state['repo']
    if repo!=os.environ['HF_DATASET'] or not re.fullmatch(r'[\w-]+/[\w-]+',repo): raise ValueError("Dataset mismatch")
    report_storage(state.get('storage_level'))
    prefix='https://huggingface.co/datasets/'+repo+'/resolve/main/'
    def relative(url):
        if not url.startswith(prefix+'images/'): raise ValueError('Invalid path')
        return url[len(prefix):]
    print(repo,len(state['items']),'uploads queued,',len(state['pending']),'removals queued')
    if not apply: return
    from huggingface_hub import HfApi, CommitOperationAdd, CommitOperationDelete
    api=HfApi(token=os.environ['HF_TOKEN'])
    if api.dataset_info(repo).private: raise ValueError('Expected a dedicated public dataset')
    def commit(ops,msg):
        if ops: api.create_commit(repo_id=repo,repo_type='dataset',operations=ops,commit_message=msg)
    paths=[relative(i['path']) for i in state['pending']]
    commit([CommitOperationDelete(path_in_repo=p) for p in paths if api.file_exists(repo,p,repo_type='dataset')],'Withdraw NMR images')
    for item in state['pending']: call('/api/archive',{'withdrawn':item['path']})
    ops=[]; items=[]
    for item in state['items']:
        raw=call('/image/'+item['id'])
        if len(raw)!=item['size'] or (item['digest'] and hashlib.sha256(raw).hexdigest()!=item['digest']):
            raise ValueError('Image verification failed')
        path=relative(item['url'])
        if not api.file_exists(repo,path,repo_type='dataset'):
            ops.append(CommitOperationAdd(path_in_repo=path,path_or_fileobj=raw))
        items.append(item)
        if sum(i['size'] for i in items)>=25000000: break
    if not items:return
    journal=Path('nmr-sync-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%f')+'.json')
    journal.write_text(json.dumps(items))
    commit(ops,'Archive NMR images')
    for item in items:
        call('/api/archive',{'id':item['id']})
        print('Verified',item['id'])
    journal.unlink()
if __name__=='__main__':
    origin=os.environ['NMR_ORIGIN'].rstrip('/')
    if not re.fullmatch(r'https://[a-zA-Z0-9.-]+',origin): raise ValueError('Expected HTTPS origin')
    sync(sys.argv[1:]==['--apply'])
