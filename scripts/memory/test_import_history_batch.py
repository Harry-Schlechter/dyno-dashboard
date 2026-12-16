import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent.parent / 'memory-import-history-batch.py'
spec = importlib.util.spec_from_file_location('memory_import_history_batch', SCRIPT)
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)


def history(messages, **extra):
    return {'sessionKey':'synthetic-session','messages':messages,'olderCursor':'cursor-older','newerCursor':'cursor-newer',
            'nextOffset':2,'hasMore':True,**extra}


def message(mid, text, role='user', owner=True):
    metadata={'id':mid,'senderIsOwner':owner} if role=='user' else {'id':mid}
    return {'id':mid,'role':role,'content':text,'timestamp':1796672516999,'__openclaw':metadata}


def group(support, claim='A supported memory.', cite=None, relationships=None):
    return {'supporting_messages':[{'message_id':mid,'evidence_excerpt':quote} for mid,quote in support],
            'claims':[{'claim':claim,'evidence_message_ids':cite or [mid for mid,_ in support]}],
            'relationships':relationships or []}


class HistoryBatchTests(unittest.TestCase):
    def test_multi_turn_source_preserves_each_owner_evidence_id(self):
        rows=[message('m1','I am weighing a daily job for chat review.'),
              message('m2','The historical backfill should probably use similar processing.'),
              message('a1','Assistant suggestion is context, not evidence.','assistant')]
        candidate=group([('m1','I am weighing a daily job for chat review.'),
                         ('m2','should probably use similar processing')],
                        'The user is considering a daily chat-review job and proposed similar processing for historical backfill.',
                        ['m1','m2'])
        result=batch.prepare_page(history(rows),[candidate])
        self.assertEqual(len(result['writes']),1)
        self.assertIn('[OpenClaw message m1]',result['writes'][0]['excerpt'])
        self.assertIn('[OpenClaw message m2]',result['writes'][0]['excerpt'])
        self.assertNotIn('assistant',result['writes'][0]['excerpt'])
        self.assertEqual(result['writes'][0]['source_type'],'import')
        self.assertTrue(result['checkpoint_proposal']['has_more'])
        self.assertEqual(result['processed_message_ids'],['m1','m2'])

    def test_native_extraction_request_uses_shared_contract_and_marks_evidence_owner(self):
        h=history([message('m1','User text.'),message('a1','Assistant context.','assistant'),message('m2','Other sender.',owner=False)])
        prompt=batch.build_extraction_request(h,'daily-incremental')
        self.assertEqual(prompt['mode'],'daily-incremental')
        self.assertTrue(any('assistant messages may provide context' in rule.lower() for rule in prompt['instructions']))
        by_id={m['message_id']:m for m in prompt['conversation_context']}
        self.assertTrue(by_id['m1']['owner_evidence'])
        self.assertFalse(by_id['a1']['owner_evidence'])
        self.assertFalse(by_id['m2']['owner_evidence'])
        self.assertIn('supporting_messages',prompt['output_contract']['item'])

    def test_overlapping_page_replay_dedupes_source_and_cursor_checkpoint(self):
        h=history([message('m1','I prefer tea.'),message('m2','My dog is Pip.')])
        candidate=group([('m1','I prefer tea.'),('m2','My dog is Pip.')])
        first=batch.prepare_page(h,[candidate])
        checkpoint=batch.commit_checkpoint(first,[first['writes'][0]['source_key']])
        second=batch.prepare_page(h,[candidate],checkpoint)
        self.assertEqual(second['writes'],[])
        self.assertEqual(second['rejected'][0]['reason'],'already_checkpointed_or_repeated')
        self.assertEqual(second['checkpoint_proposal']['completed_message_ids'],['m1','m2'])
        self.assertEqual(batch.next_history_request(first)['cursor'],'cursor-older')
        self.assertEqual(batch.next_history_request(batch.prepare_page(h,[],mode='daily-incremental'))['cursor'],'cursor-newer')

    def test_older_cursor_without_has_more_still_advances_history(self):
        h=history([message('m1','I prefer tea.')])
        h.pop('hasMore')
        result=batch.prepare_page(h,[])
        self.assertTrue(result['has_more'])
        self.assertEqual(batch.next_history_request(result)['cursor'],'cursor-older')

    def test_empty_extraction_advances_all_verified_owner_turns_after_ack(self):
        h=history([message('m1','Just checking.'),message('a1','No durable fact.','assistant')])
        prepared=batch.prepare_page(h,[])
        self.assertEqual(prepared['writes'],[])
        committed=batch.commit_checkpoint(prepared,[])
        self.assertEqual(committed['completed_message_ids'],['m1'])

    def test_rejects_unverified_owner_and_fabricated_evidence(self):
        with self.assertRaisesRegex(ValueError,'verified owner-authored'):
            batch.prepare_page(history([message('m1','Someone said this.',owner=False)]),
                [group([('m1','Someone said this.')])])
        with self.assertRaisesRegex(ValueError,'verbatim excerpt'):
            batch.prepare_page(history([message('m2','I prefer tea.')]),
                [group([('m2','User prefers tea.')])])
        with self.assertRaisesRegex(ValueError,'verified owner-authored'):
            batch.prepare_page(history([message('a1','Assistant said it.','assistant')]),
                [group([('a1','Assistant said it.')])])

    def test_partial_relationship_failure_withholds_checkpoint_and_exact_retry_is_idempotent(self):
        h=history([message('m1','Pip is my dog.')])
        c=group([('m1','Pip is my dog.')],'Pip is the user’s dog.',relationships=[
            {'from_entity_name':'Harry','to_entity_name':'Pip','relation':'owns','evidence_message_ids':['m1']}])
        prepared=batch.prepare_page(h,[c]); state={'writes':set(),'edges':set(),'fail_edge':True}
        def rpc(_url,_key,name,params):
            if name=='memory_write': state['writes'].add(params['payload']['source_key'])
            else:
                if state.pop('fail_edge',False): raise RuntimeError('synthetic edge write failure')
                state['edges'].add(params['p_source_key'])
            return {'ok':True}
        with self.assertRaisesRegex(RuntimeError,'synthetic edge'):
            batch.execute_page(prepared,rpc=rpc)
        self.assertEqual(len(state['writes']),1); self.assertEqual(state['edges'],set())
        with self.assertRaisesRegex(ValueError,'checkpoint withheld'):
            batch.commit_checkpoint(prepared,[])
        ack=batch.execute_page(prepared,rpc=rpc)
        self.assertEqual(len(state['writes']),1)
        self.assertEqual(len(state['edges']),1)
        self.assertEqual(batch.commit_checkpoint(prepared,ack)['completed_message_ids'],['m1'])

    def test_incomplete_page_and_wrong_checkpoint_mode_are_rejected(self):
        h=history([message('m1','I prefer tea.')],truncated=True)
        with self.assertRaisesRegex(ValueError,'incomplete'):
            batch.prepare_page(h,[])
        with self.assertRaisesRegex(ValueError,'mode mismatch'):
            batch.prepare_page(history([message('m1','I prefer tea.')]),[],{'session_key':'synthetic-session','mode':'daily-incremental'})


if __name__=='__main__': unittest.main()
