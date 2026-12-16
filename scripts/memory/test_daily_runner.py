import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

PATH=Path(__file__).with_name('daily_runner.py')
spec=importlib.util.spec_from_file_location('daily_runner',PATH)
runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)

def load_page(key):
    return {'sessionKey':key,'sessionId':'transcript-uuid','messages':[
        {'id':'owner-msg-1','role':'user','content':'I prefer concise answers.',
         '__openclaw':{'id':'owner-msg-1','senderIsOwner':True}}],
        'newerCursor':None,'hasMore':False}

class DailyRunnerTests(unittest.TestCase):
    def fixture(self, root):
        (root/'notes.md').write_text('My durable preference is concise answers.',encoding='utf-8')
        manifest={'version':1,'policy':'explicit-selection-only; no automatic imports','sources':[
            {'type':'session','session_key':'owner:direct:one','session_id':'transcript-uuid','selected':True},
            {'type':'document','path':'notes.md','selected':True},
            {'type':'session','session_key':'owner:group:two','selected':False}]}
        path=root/'manifest.json'; path.write_text(json.dumps(manifest)); return path

    def extractor(self, packet):
        evidence=[x for x in packet['conversation_context'] if x['owner_evidence']]
        if not evidence: return []
        source=evidence[0]
        quote=source['content'][:35]
        return [{'supporting_messages':[{'message_id':source['message_id'],'evidence_excerpt':quote}],
            'claims':[{'claim':'The owner prefers concise answers.','evidence_message_ids':[source['message_id']]}]}]

    def test_runs_only_selected_session_and_document_and_commits_checkpoints(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); manifest=self.fixture(root); fetches=[]; writes=[]
            def fetch(req):
                fetches.append(req); return load_page(req['sessionKey'])
            def write(batch):
                writes.extend(batch['writes']); return [x['source_key'] for x in batch['writes']]
            result=runner.run_daily(manifest_path=manifest,fetch_history=fetch,extract=self.extractor,
                write_batch=write,checkpoint_store=runner.FileCheckpointStore(root/'checkpoints'))
            self.assertTrue(result['complete']); self.assertEqual(len(fetches),1)
            self.assertEqual(len(writes),2)
            self.assertEqual([x['source_type'] for x in result['sources']],['session','document'])
            self.assertEqual(len(list((root/'checkpoints').glob('*.json'))),2)
            self.assertEqual(fetches[0]['sessionKey'],'owner:direct:one')
            replay=runner.run_daily(manifest_path=manifest,fetch_history=fetch,extract=self.extractor,
                write_batch=write,checkpoint_store=runner.FileCheckpointStore(root/'checkpoints'))
            self.assertTrue(replay['complete']); self.assertEqual(len(writes),2)

    def test_partial_writer_ack_does_not_save_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); manifest=self.fixture(root); store=runner.FileCheckpointStore(root/'cp')
            def fetch(req): return load_page(req['sessionKey'])
            with self.assertRaisesRegex(ValueError,'checkpoint withheld'):
                runner.run_daily(manifest_path=manifest,fetch_history=fetch,extract=self.extractor,
                    write_batch=lambda batch:[],checkpoint_store=store)
            self.assertEqual(list((root/'cp').glob('*.json')),[])

    def test_schedule_requires_explicit_cron_and_is_eastern_disabled(self):
        with self.assertRaises(ValueError): runner.schedule_spec('')
        spec=runner.schedule_spec('17 4 * * *')
        self.assertEqual(spec['tz'],'America/New_York')
        self.assertTrue(spec['disabled']); self.assertEqual(spec['payload_kind'],'agentTurn')

    def test_checkpoint_permissions_and_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            store=runner.FileCheckpointStore(Path(tmp)/'cp')
            value={'session_key':'s','mode':'daily-incremental','completed_message_ids':[]}
            store.save('s','daily-incremental',value)
            self.assertEqual(store.load('s','daily-incremental'),value)
            self.assertNotEqual(store.load('s','historical-backfill'),value)
            with self.assertRaisesRegex(ValueError,'out-of-scope'):
                store.save('elsewhere','daily-incremental',value)

if __name__=='__main__': unittest.main()
