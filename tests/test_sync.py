from unittest import TestCase,mock
import sys,types,hashlib,os,tempfile
import sync
class TestSync(TestCase):
 def test_batch(self):
  repo='test/archive'
  prefix='https://huggingface.co/datasets/'+repo+'/resolve/main/images/'
  item=dict(id='abc',url=prefix+'abc',size=3,digest=hashlib.sha256(b'123').hexdigest())
  state=dict(repo=repo,items=[item],pending=[dict(path=prefix+'old')])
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
