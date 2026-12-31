"""Publish the initial NMR card only over an empty card."""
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
if old and old.replace(' ', '').splitlines() != ['---','license:cc-by-4.0','---']:
    raise SystemExit('Existing card has additional content. Review manually.')
commit = api.create_commit(repo_id=repo,repo_type='dataset',parent_commit=rev,
    operations=[CommitOperationAdd(path_in_repo='README.md',path_or_fileobj=new)],
    commit_message='Document NMR observations, evidence, attribution and limitations')
assert Path(api.hf_hub_download(repo,'README.md',repo_type='dataset',revision=commit.oid)).read_bytes()==new
print('Card verified')
