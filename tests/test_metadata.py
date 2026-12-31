import json
import unittest
from publish_metadata import index

class IndexTests(unittest.TestCase):
    def test_credit(self):
        row = dict(id='NMR-A', contributor='example', license='CC BY 4.0',
                   rights_confirmed=True, condition='Apparently normal',
                   images=[dict(id=k,name='x.jpg',mime='image/jpeg',size=3) for k in ['ab','cd']])
        files = {'images/ab/ab/x.jpg','images/cd/cd/x.jpg'}
        rows = [json.loads(line) for line in index([row], files, 'https://example.org').splitlines()]
        self.assertEqual([r['image_id'] for r in rows], ['ab','cd'])
        self.assertTrue(all(r['sample_id']=='NMR-A' and r['contributor']=='example' and 'label' not in r for r in rows))
        self.assertEqual(index([], files, ''), b'')
        self.assertEqual(index([row], set(), ''), b'')
        with self.assertRaises(ValueError):
            index([dict(row, rights_confirmed=False)],files,'')
