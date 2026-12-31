"""Publish the NMR branding only over the verified previous card."""
from pathlib import Path
import os
from huggingface_hub import HfApi, CommitOperationAdd

repo = os.environ['HF_DATASET']
if repo != 'AnhTuBui/NMR':
    raise SystemExit('Use your own card when hosting a separate repository')
api = HfApi(token=os.environ['HF_TOKEN'])
rev = api.dataset_info(repo).sha
old = Path(api.hf_hub_download(repo, 'README.md', repo_type='dataset', revision=rev)).read_text().strip()
new = Path('DATASET_CARD.md').read_bytes()
if old == new.decode().strip():
    raise SystemExit(0)
import hashlib
if hashlib.sha256((old+'\n').encode()).hexdigest() != 'fc2bf2b602a0a6cd8458f61e095891cd23a8266225ccd2ffef38758eaac48116':
    raise SystemExit('Unexpected card revision, manual review required')
commit = api.create_commit(repo_id=repo,repo_type='dataset',parent_commit=rev,
    operations=[CommitOperationAdd(path_in_repo='README.md',path_or_fileobj=new)],
    commit_message='Add NMR logo and invitation for existing observations')
assert Path(api.hf_hub_download(repo,'README.md',repo_type='dataset',revision=commit.oid)).read_bytes()==new
print('Card verified')
