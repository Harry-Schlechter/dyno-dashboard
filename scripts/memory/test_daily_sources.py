import importlib.util
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

PATH = Path(__file__).with_name('daily_sources.py')
spec = importlib.util.spec_from_file_location('daily_sources', PATH)
daily = importlib.util.module_from_spec(spec); spec.loader.exec_module(daily)
BATCH_PATH = PATH.parents[1] / 'memory-import-history-batch.py'
bspec = importlib.util.spec_from_file_location('memory_import_history_batch', BATCH_PATH)
batch = importlib.util.module_from_spec(bspec); bspec.loader.exec_module(batch)

def manifest(sources):
    return {'version':1,'policy':'explicit-selection-only; no automatic imports','sources':sources}

class DailySourceTests(unittest.TestCase):
    def test_only_explicitly_selected_sources_are_included(self):
        sessions, docs = daily.selected_sources(manifest([
            {'type':'session','session_key':'owner:direct:1','session_id':'uuid-1','selected':True},
            {'type':'session','session_key':'group:2','selected':False},
            {'type':'document','path':'notes.md','selected':False}]))
        self.assertEqual(sessions,[{'session_key':'owner:direct:1','session_id':'uuid-1'}]); self.assertEqual(docs,[])

    def test_duplicate_and_malformed_selected_sources_fail_closed(self):
        with self.assertRaisesRegex(ValueError,'duplicate'):
            daily.selected_sources(manifest([{'type':'session','session_key':'x','session_id':'u','selected':True},
              {'type':'session','session_key':'x','session_id':'u','selected':True}]))
        with self.assertRaisesRegex(ValueError,'session_key'):
            daily.selected_sources(manifest([{'type':'session','selected':True}]))
        with self.assertRaisesRegex(ValueError,'session_id'):
            daily.selected_sources(manifest([{'type':'session','session_key':'x','selected':True}]))

    def test_selected_document_uses_bounded_shared_history_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); (root/'notes.md').write_text('A stable preference: concise answers.',encoding='utf-8')
            (root/'manifest.json').write_text(json.dumps(manifest([{'type':'document','path':'notes.md','selected':True}])))
            result=daily.prepare_daily_inputs(root/'manifest.json')
            self.assertEqual(result['sessions'],[])
            page=result['documents'][0]
            request=batch.build_extraction_request(page,'daily-incremental')
            mid=request['conversation_context'][0]['message_id']
            extraction=[{'supporting_messages':[{'message_id':mid,'evidence_excerpt':'A stable preference: concise answers.'}],
              'claims':[{'claim':'The owner prefers concise answers.','evidence_message_ids':[mid]}]}]
            prepared=batch.prepare_page(page,extraction,mode='daily-incremental')
            self.assertEqual(len(prepared['writes']),1)
            self.assertIn('selected-document:notes.md',prepared['writes'][0]['source_key'])
            expected=hashlib.sha256(page['messages'][0]['id'].encode()).hexdigest()[:32]
            self.assertIn(expected,prepared['writes'][0]['source_key'])

    def test_document_path_traversal_and_symlink_escape_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as outside:
            root=Path(tmp); (Path(outside)/'secret.txt').write_text('not to read')
            (root/'escape').symlink_to(Path(outside)/'secret.txt')
            for path in ('../secret.txt','escape'):
                with self.assertRaises((ValueError, FileNotFoundError)):
                    daily.read_selected_document(root,path)

    def test_document_size_and_invalid_utf8_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); (root/'large').write_bytes(b'x'*48001)
            (root/'bad').write_bytes(b'\xff')
            with self.assertRaisesRegex(ValueError,'1..48000'):
                daily.read_selected_document(root,'large')
            with self.assertRaises(UnicodeDecodeError): daily.read_selected_document(root,'bad')

if __name__ == '__main__': unittest.main()
