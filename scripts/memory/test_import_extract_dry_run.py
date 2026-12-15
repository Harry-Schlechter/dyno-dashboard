import importlib.util
import json
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent.parent / 'memory-import-extract-dry-run.py'
spec = importlib.util.spec_from_file_location('memory_import_extract_dry_run', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
REVIEW_SCRIPT = SCRIPT.parent / 'memory-import-review.py'
review_spec = importlib.util.spec_from_file_location('memory_import_review', REVIEW_SCRIPT)
review_module = importlib.util.module_from_spec(review_spec)
review_spec.loader.exec_module(review_module)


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

    def test_openclaw_history_preview_preserves_provenance_without_write(self):
        message = {
            'id': 'message-123',
            'role': 'user',
            'content': 'Done booked with free cancellations til March 19.',
            'timestamp': 1796861085964,
            '__openclaw': {
                'senderIsOwner': True,
                'id': 'message-123',
                'transcriptPosition': {'source': 'transcript-token', 'rawSeq': 3517},
                'transport': {'channel': 'imessage', 'messageId': 'transport-456'},
            },
        }
        result = module.preview_history_message(
            message, 'agent:general:imessage:direct:+1', 'session-789',
            'User reports the booking has free cancellation through March 19.',
            'Year and cutoff time zone are not established by this turn.',
            'SAMPLE ONLY — test fixture',
        )
        self.assertEqual(result['source']['source_type'], 'openclaw-session-history')
        self.assertEqual(result['source']['session_key'], 'agent:general:imessage:direct:+1')
        self.assertEqual(result['source']['message_id'], 'message-123')
        self.assertEqual(result['source']['channel_message_id'], 'transport-456')
        self.assertEqual(result['source']['transcript_position'], 3517)
        self.assertEqual(result['candidate']['evidence_excerpt'], message['content'])
        self.assertFalse(result['import_eligible'])
        self.assertIsNone(result['write_payload'])
        self.assertEqual(result['database_writes'], 0)

    def test_history_preview_rejects_non_owner(self):
        message = {'role': 'user', 'content': 'not owner', '__openclaw': {'senderIsOwner': False, 'id': 'm'}}
        with self.assertRaisesRegex(ValueError, 'confirmed owner authorship'):
            module.preview_history_message(message, 'key', 'sid', 'claim', 'uncertain', 'SAMPLE')

    def test_history_preview_rejects_unknown_owner_attribution(self):
        message = {'role': 'user', 'content': 'unknown sender', '__openclaw': {'id': 'm'}}
        with self.assertRaisesRegex(ValueError, 'confirmed owner authorship'):
            module.preview_history_message(message, 'key', 'sid', 'claim', 'uncertain', 'SAMPLE')

    def test_approved_preview_becomes_existing_rpc_payload_only_on_exact_approval(self):
        message = {'id': 'message-1', 'role': 'user', 'content': 'I prefer calendar and tasks.', 'timestamp': 1796672516999,
                   '__openclaw': {'senderIsOwner': True, 'id': 'message-1', 'transport': {'channel': 'imessage', 'messageId': 'transport-1'},
                                  'transcriptPosition': {'source': 'transcript', 'rawSeq': 900}}}
        preview = module.preview_history_message(message, 'direct-session', 'session-1',
            'User wants calendar events and tasks retained in the planning flow.',
            'This records a request, not proof the interface was changed.', 'SAMPLE ONLY')
        with self.assertRaisesRegex(ValueError, 'decision=approve'):
            module.approved_memory_write_payload(preview, {'decision': 'review'})
        approval = {'decision': 'approve', 'source_key': preview['source']['source_key'],
                    'excerpt_sha256': preview['source']['excerpt_sha256'], 'approved_claim': preview['candidate']['claim']}
        payload = module.approved_memory_write_payload(preview, approval)
        self.assertEqual(payload, {'source_type': 'import', 'source_key': preview['source']['source_key'],
            'title': 'Historical message message-1', 'excerpt': message['content'],
            'occurred_at': preview['source']['occurred_at'], 'claims': [{'claim': preview['candidate']['claim']}]})
        self.assertEqual(len(payload['claims']), 1)
        self.assertNotIn('confidence', payload)
        self.assertNotIn('uncertainty', payload)

    def test_approval_cannot_be_replayed_for_changed_evidence_or_claim(self):
        message = {'id': 'm2', 'role': 'user', 'content': 'Keep calendar events.', 'timestamp': 1796672516999,
                   '__openclaw': {'senderIsOwner': True, 'id': 'm2'}}
        preview = module.preview_history_message(message, 'key', 'sid', 'Keep calendar events.', 'No implementation inferred.', 'SAMPLE')
        base = {'decision': 'approve', 'source_key': preview['source']['source_key'],
                'excerpt_sha256': preview['source']['excerpt_sha256'], 'approved_claim': preview['candidate']['claim']}
        for changes, error in [({'source_key': 'another'}, 'source key'),
                               ({'excerpt_sha256': '0' * 64}, 'evidence hash'),
                               ({'approved_claim': 'Changed after review'}, 'exactly match')]:
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                module.approved_memory_write_payload(preview, {**base, **changes})

    def test_exact_duplicate_groups_are_review_flags_not_merges(self):
        candidates = [{'source': {'source_key': 'same', 'excerpt_sha256': 'a'}},
                      {'source': {'source_key': 'same', 'excerpt_sha256': 'b'}},
                      {'source': {'source_key': 'other', 'excerpt_sha256': 'a'}}]
        result = module.exact_duplicate_review(candidates)
        self.assertEqual(result['source_key_duplicate_groups'], [[0, 1]])
        self.assertEqual(result['excerpt_hash_duplicate_groups'], [[0, 2]])
        self.assertFalse(result['semantic_matching'])
        self.assertFalse(result['automatic_merge_or_drop'])

    def test_review_cli_builds_payload_from_private_fixture_files_only(self):
        message = {'id': 'cli-message', 'role': 'user', 'content': 'Keep tasks in the home widget.', 'timestamp': 1796688201246,
                   '__openclaw': {'senderIsOwner': True, 'id': 'cli-message'}}
        preview = module.preview_history_message(message, 'direct', 'sid', 'Keep tasks in the home widget.',
            'Preference only; no implementation inferred.', 'SAMPLE ONLY')
        approval = {'decision': 'approve', 'source_key': preview['source']['source_key'],
                    'excerpt_sha256': preview['source']['excerpt_sha256'], 'approved_claim': preview['candidate']['claim']}
        with tempfile.TemporaryDirectory() as tmp:
            preview_path, approval_path = Path(tmp) / 'preview.json', Path(tmp) / 'approval.json'
            preview_path.write_text(json.dumps(preview), encoding='utf-8')
            approval_path.write_text(json.dumps(approval), encoding='utf-8')
            payload = review_module.build_payload(preview_path, approval_path)
        self.assertEqual(payload['source_type'], 'import')
        self.assertEqual(payload['source_key'], preview['source']['source_key'])
        self.assertEqual(payload['excerpt'], message['content'])
        self.assertEqual(payload['claims'][0]['claim'], preview['candidate']['claim'])

    def test_synthetic_history_to_approved_payload_cli_is_private_and_non_overwriting(self):
        message = {'id': 'e2e-message', 'role': 'user', 'content': 'Keep tasks in the home widget.', 'timestamp': 1796688201246,
                   '__openclaw': {'senderIsOwner': True, 'id': 'e2e-message', 'transport': {'channel': 'imessage', 'messageId': 'transport-e2e'},
                                  'transcriptPosition': {'source': 'synthetic', 'rawSeq': 3}}}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            message_path, preview_path = root / 'message.json', root / 'preview.json'
            approval_path, payload_path = root / 'approval.json', root / 'payload.json'
            message_path.write_text(json.dumps(message), encoding='utf-8')
            command = [sys.executable, str(SCRIPT.parent / 'memory-import-history-preview.py'),
                       str(message_path), '--session-key', 'synthetic-direct', '--session-id', 'synthetic-session',
                       '--claim', 'User wants tasks kept in the home widget.', '--uncertainty', 'This request does not prove implementation.',
                       '--label', 'SYNTHETIC FIXTURE ONLY', '--output', str(preview_path)]
            preview_run = subprocess.run(command, check=True, capture_output=True, text=True)
            self.assertEqual(preview_run.stdout, '')
            self.assertEqual(stat.S_IMODE(preview_path.stat().st_mode), 0o600)
            preview = json.loads(preview_path.read_text(encoding='utf-8'))
            approval_path.write_text(json.dumps({'decision': 'approve', 'source_key': preview['source']['source_key'],
                'excerpt_sha256': preview['source']['excerpt_sha256'], 'approved_claim': preview['candidate']['claim']}), encoding='utf-8')
            review_command = [sys.executable, str(REVIEW_SCRIPT), str(preview_path), '--approval', str(approval_path), '--output', str(payload_path)]
            review_run = subprocess.run(review_command, check=True, capture_output=True, text=True)
            self.assertEqual(review_run.stdout, '')
            self.assertEqual(stat.S_IMODE(payload_path.stat().st_mode), 0o600)
            payload = json.loads(payload_path.read_text(encoding='utf-8'))
            self.assertEqual(payload['source_type'], 'import')
            self.assertEqual(payload['source_key'], preview['source']['source_key'])
            self.assertEqual(payload['excerpt'], message['content'])
            self.assertEqual(payload['claims'][0]['claim'], preview['candidate']['claim'])
            self.assertEqual(payload['occurred_at'], preview['source']['occurred_at'])
            with self.assertRaises(subprocess.CalledProcessError):
                subprocess.run(command, check=True, capture_output=True, text=True)
            self.assertEqual(payload['claims'], [{'claim': 'User wants tasks kept in the home widget.'}])


if __name__ == '__main__':
    unittest.main()
