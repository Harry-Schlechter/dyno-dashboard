import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent.parent / 'memory-import-extract-dry-run.py'
spec = importlib.util.spec_from_file_location('memory_import_extract_dry_run', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SingleSamplePreviewTests(unittest.TestCase):
    def test_keeps_evidence_uncertainty_and_disables_ingestion(self):
        row = {'id': 'msg-demo-1', 'message': {'role': 'user', 'timestamp': 1700000000000, 'content': 'Which camera did you suggest last month?'}}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'sample.jsonl'
            path.write_text(json.dumps(row) + '\n', encoding='utf-8')
            result = module.preview(path, 1, 'User asked about an earlier camera suggestion.', 'This question does not prove a suggestion was made or identify a model.', 'SAMPLE ONLY — synthetic fixture')
        self.assertEqual(result['mode'], 'dry-run-single-sample')
        self.assertFalse(result['import_eligible'])
        self.assertEqual(result['source']['message_id'], 'msg-demo-1')
        self.assertEqual(result['candidate']['evidence_excerpt'], row['message']['content'])
        self.assertIn('does not prove', result['candidate']['uncertainty'])
        self.assertIsNone(result['write_payload'])
        self.assertEqual(result['database_writes'], 0)
        self.assertFalse(result['deduplication']['automatic_merge'])

    def test_rejects_non_user_turn(self):
        row = {'id': 'msg-demo-2', 'message': {'role': 'assistant', 'content': 'assistant text'}}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'sample.jsonl'
            path.write_text(json.dumps(row) + '\n', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'user-authored'):
                module.preview(path, 1, 'claim', 'uncertain', 'SAMPLE ONLY')


if __name__ == '__main__':
    unittest.main()
