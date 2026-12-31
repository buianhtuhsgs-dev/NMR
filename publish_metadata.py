"""Update the public image index. No write without --apply."""
import json
import os
import re
import sys
from pathlib import Path
from urllib.request import Request, urlopen

FIELDS = ('date', 'contributor', 'domain', 'condition', 'organism', 'medium',
          'batch', 'timepoint', 'culture', 'imaging', 'related', 'verification',
          'notes', 'evidence', 'license', 'terms_version')


def samples(origin):
    seen = set()
    for offset in range(0, 100001, 50):
        req = Request(f'{origin}/api/samples?offset={offset}',
                      headers={'User-Agent': 'NMR-Archive-Sync/0.3'})
        with urlopen(req, timeout=45) as response:
            page = json.load(response)['samples']
        for row in page:
            if row['id'] in seen:
                raise ValueError('Sample list changed during pagination')
            seen.add(row['id'])
            yield row
        if len(page) < 50:
            return
    raise ValueError('Pagination limit exceeded')


def index(rows, files, origin):
    result = {}
    for row in rows:
        if row.get('license') != 'CC BY 4.0' or row.get('rights_confirmed') is not True:
            raise ValueError('Check sharing permission')
        for image in row['images']:
            key = image['id']
            name = f"{key[:2]}/{key}/{image['name']}"
            if 'images/' + name not in files:
                continue  # unarchived buffer
            if name in result:
                raise ValueError('Repeated archive entry')
            result[name] = dict(file_name=name, image_id=key, sample_id=row['id'],
                record_url=origin+'/#sample/'+row['id'], image_url=origin+'/image/'+key,
                mime=image['mime'], size_bytes=image['size'],
                custom_json=json.dumps(row.get('custom', []), ensure_ascii=False),
                **{k: row.get(k) or '' for k in FIELDS})
    return ''.join(json.dumps(result[k], ensure_ascii=False)+'\n' for k in sorted(result)).encode()


def publish(apply):
    from huggingface_hub import HfApi, CommitOperationAdd
    repo, origin = os.environ['HF_DATASET'], os.environ['NMR_ORIGIN'].rstrip('/')
    if not re.fullmatch(r'https://[a-zA-Z0-9.-]+', origin):
        raise ValueError('Expected HTTPS origin')
    api = HfApi(token=os.environ['HF_TOKEN'])
    info = api.dataset_info(repo)
    if info.private:
        raise ValueError('Expected public archive')
    files = set(api.list_repo_files(repo, repo_type='dataset', revision=info.sha))

    def previous(path):
        if path not in files:
            return b''
        return Path(api.hf_hub_download(repo, path, repo_type='dataset',
                                        revision=info.sha)).read_bytes()

    data = index(samples(origin), files, origin)
    count = data.count(b'\n')
    print('Indexed images:', count)
    if count != sum(p.startswith('images/') and p.lower().endswith(('.png','.jpg','.jpeg','.webp')) for p in files):
        raise ValueError('Archive and public observations differ. Check pending transfers.')
    before = previous('images/metadata.jsonl')
    if before != data and apply:
        api.create_commit(repo_id=repo, repo_type='dataset', parent_commit=info.sha,
            operations=[CommitOperationAdd(path_in_repo='images/metadata.jsonl',path_or_fileobj=data)],
            commit_message='Refresh NMR attribution and observation metadata')
        print('Published image metadata')
        if Path(api.hf_hub_download(repo,'images/metadata.jsonl',repo_type='dataset',force_download=True)).read_bytes()!=data:
            raise ValueError('Metadata read-back failed')
        print('Metadata verified')
    else:
        print('Metadata unchanged' if before == data else 'Metadata update pending')


if __name__ == '__main__':
    publish(sys.argv[1:] == ['--apply'])
