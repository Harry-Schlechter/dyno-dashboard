import importlib.util
import unittest
from pathlib import Path

PATH = Path(__file__).with_name('gateway_worker.py')
spec = importlib.util.spec_from_file_location('gateway_worker', PATH)
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


def page(cursor=None, has_more=False):
    return {'sessionKey':'agent:owner:direct:x', 'sessionId':'local-session',
      'messages':[{'id':'msg-1','role':'user','content':'I prefer concise replies.',
        '__openclaw':{'id':'msg-1','senderIsOwner':True}}],
      'olderCursor':cursor,'hasMore':has_more}


class WorkerTests(unittest.TestCase):
    def setUp(self):
        self.saved = {}
        self.requests = []

    def run_worker(self, *, write=None, max_pages=5, has_more=False):
        def fetch(req):
            self.requests.append(req)
            return page(cursor='cursor-next' if has_more else None, has_more=has_more)
        def extract(packet):
            self.assertEqual(packet['conversation_context'][0]['message_id'], 'msg-1')
            return [{'supporting_messages':[{'message_id':'msg-1','evidence_excerpt':'I prefer concise replies.'}],
              'claims':[{'claim':'The owner prefers concise replies.'}]}]
        def save(key, mode, cp): self.saved[(key,mode)] = cp
        return worker.run_source(session_key='agent:owner:direct:x',mode='historical-backfill',
          fetch_page=fetch,extract=extract,write_batch=write or (lambda b:[x['source_key'] for x in b['writes']]),
          load_checkpoint=lambda k,m:self.saved.get((k,m)),save_checkpoint=save,max_pages=max_pages)

    def test_success_writes_then_commits_checkpoint(self):
        result=self.run_worker()
        self.assertTrue(result['complete'])
        self.assertEqual(result['pages'],1)
        self.assertIn(('agent:owner:direct:x','historical-backfill'),self.saved)

    def test_write_failure_does_not_commit_checkpoint(self):
        with self.assertRaises(RuntimeError):
            self.run_worker(write=lambda batch: (_ for _ in ()).throw(RuntimeError('synthetic RPC failure')))
        self.assertEqual(self.saved,{})

    def test_partial_ack_does_not_commit_checkpoint(self):
        with self.assertRaises(ValueError): self.run_worker(write=lambda batch:[])
        self.assertEqual(self.saved,{})

    def test_mode_fenced_checkpoint(self):
        self.saved[('agent:owner:direct:x','historical-backfill')]={'session_key':'other','mode':'historical-backfill'}
        with self.assertRaises(ValueError): self.run_worker()

    def test_max_pages_returns_resume_request(self):
        result=self.run_worker(max_pages=1, has_more=True)
        self.assertFalse(result['complete'])
        self.assertIsNotNone(result['next_request'])

if __name__ == '__main__': unittest.main()
