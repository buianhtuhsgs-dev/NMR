from unittest import TestCase,mock
import sys,types,hashlib,os,tempfile
import sync
class TestSync(TestCase):
 def test_batch(self):
  repo='test/archive'
  prefix='https://huggingface.co/datasets/'+repo+'/resolve/main/images/'
  item=dict(id='abc',url=prefix+'abc',size=3,digest=hashlib.sha256(b'123').hexdigest())
  state=dict(repo=repo,storage_level='critical',items=[item],pending=[dict(path=prefix+'old')])
  api=mock.Mock()
  api.dataset_info.return_value.private=False
  api.file_exists.side_effect=[True,False]
  module=types.SimpleNamespace(HfApi=lambda **kw:api,CommitOperationAdd=dict,CommitOperationDelete=dict)
  with mock.patch.dict(sys.modules,huggingface_hub=module),mock.patch.dict(os.environ,HF_DATASET=repo,HF_TOKEN='test'),mock.patch.object(sync,'call',side_effect=[state,{},b'123',{}]) as call:
   with tempfile.TemporaryDirectory() as tmp:
    old=os.getcwd()
    try:
     os.chdir(tmp);sync.sync(True);self.assertEqual(os.listdir(),[])
    finally: os.chdir(old)
   self.assertEqual(api.create_commit.call_count,2)
   self.assertEqual(call.call_args_list[-1].args[1],{'id':'abc'})

class TestStorageAlerts(TestCase):
 def test_public_summary_and_warnings(self):
  from pathlib import Path
  for level,fragment,warning in [('normal','Below',False),('warning','300 MB',True),
                                 ('critical','400 MB',True),(None,'unavailable',True),
                                 ('bad\\n::error::injection','unavailable',True),({},'unavailable',True)]:
   with self.subTest(level=level),tempfile.TemporaryDirectory() as tmp:
    summary=Path(tmp)/'summary'
    with mock.patch.dict(os.environ,GITHUB_ACTIONS='true',GITHUB_STEP_SUMMARY=str(summary)),mock.patch('builtins.print') as log:
     sync.report_storage(level)
    self.assertIn(fragment,summary.read_text())
    self.assertNotIn('injection',summary.read_text())
    self.assertEqual(str(log.call_args.args[0]).startswith('::warning '),warning)
    self.assertNotIn('injection',str(log.call_args))

 def test_summary_error_does_not_stop_transfer(self):
  with tempfile.TemporaryDirectory() as tmp,mock.patch.dict(os.environ,GITHUB_STEP_SUMMARY=tmp),mock.patch('builtins.print'):
   sync.report_storage('critical')
