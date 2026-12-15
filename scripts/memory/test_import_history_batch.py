import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent.parent / 'memory-import-history-batch.py'
spec = importlib.util.spec_from_file_location('memory_import_history_batch', SCRIPT)
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)


def history(messages, cursor='cursor-next', has_more=True):
    return {'sessionKey':'synthetic-session','messages':messages,'olderCursor':cursor,'nextOffset':2,'hasMore':has_more}


def message(mid, text, role='user', owner=True):
    return {'id':mid,'role':role,'content':text,'timestamp':1796672516999,
            '__openclaw':{'id':mid,'senderIsOwner':owner}}


class HistoryBatchTests(unittest.TestCase):
    def test_multi_message_batch_is_page_bounded_and_preserves_exact_sources(self):
        rows=[message('m1','I prefer tea.'),message('m2','My dog is named Pip.'),message('a1','You like coffee.','assistant')]
        candidates=[{'message_id':'m1','claims':[{'claim':'User prefers tea.','evidence_excerpt':'I prefer tea.'}]},
                    {'message_id':'m2','claims':[{'claim':'User’s dog is named Pip.','evidence_excerpt':'My dog is named Pip.'}]}]
        result=batch.prepare_page(history(rows),candidates)
        self.assertEqual(len(result['writes']),2)
        self.assertEqual(result['processed_message_ids'],['m1','m2'])
        self.assertEqual(result['writes'][0]['source_key'],'openclaw-session:synthetic-session:message:m1')
        self.assertEqual(result['writes'][1]['excerpt'],'My dog is named Pip.')
        self.assertEqual(result['checkpoint_proposal']['older_cursor'],'cursor-next')
        self.assertTrue(result['has_more'])
        self.assertNotIn('assistant',str(result['writes']))

    def test_overlapping_page_replay_dedupes_checkpointed_source(self):
        h=history([message('m1','I prefer tea.')])
        candidate=[{'message_id':'m1','claims':[{'claim':'User prefers tea.','evidence_excerpt':'I prefer tea.'}]}]
        first=batch.prepare_page(h,candidate)
        checkpoint=batch.commit_checkpoint(first, ['m1'])
        second=batch.prepare_page(h,candidate,checkpoint)
        self.assertEqual(second['writes'],[])
        self.assertEqual(second['rejected'],[{'message_id':'m1','reason':'already_checkpointed'}])
        self.assertEqual(second['checkpoint_proposal']['completed_message_ids'],['m1'])

    def test_repeated_message_in_one_extraction_is_deduped(self):
        h=history([message('m1','I prefer tea.')])
        c={'message_id':'m1','claims':[{'claim':'User prefers tea.','evidence_excerpt':'I prefer tea.'}]}
        result=batch.prepare_page(h,[c,c])
        self.assertEqual(len(result['writes']),1)
        self.assertEqual(result['rejected'],[{'message_id':'m1','reason':'already_checkpointed'}])

    def test_rejects_unverified_owner_and_fabricated_evidence(self):
        with self.assertRaisesRegex(ValueError,'verified owner-authored'):
            batch.prepare_page(history([message('m1','Someone said this.',owner=False)]),
                [{'message_id':'m1','claims':[{'claim':'Claim','evidence_excerpt':'Someone said this.'}]}])
        with self.assertRaisesRegex(ValueError,'verbatim excerpt'):
            batch.prepare_page(history([message('m2','I prefer tea.')]),
                [{'message_id':'m2','claims':[{'claim':'User prefers tea.','evidence_excerpt':'User prefers tea.'}]}])

    def test_partial_relationship_failure_withholds_checkpoint_and_retry_replays_idempotently(self):
        h=history([message('m1','Pip is my dog.')])
        c=[{'message_id':'m1','claims':[{'claim':'Pip is the user’s dog.','evidence_excerpt':'Pip is my dog.'}],
            'relationships':[{'from_entity_name':'Harry','to_entity_name':'Pip','relation':'owns','evidence_excerpt':'Pip is my dog.'}]}]
        prepared=batch.prepare_page(h,c)
        state={'writes':set(),'edges':set()}
        def rpc(_url,_key,name,params):
            if name=='memory_write': state['writes'].add(params['payload']['source_key'])
            else:
                if state.pop('fail_edge',False): raise RuntimeError('synthetic edge write failure')
                state['edges'].add(params['p_source_key'])
            return {'ok':True}
        state['fail_edge']=True
        with self.assertRaisesRegex(RuntimeError,'synthetic edge'):
            batch.execute_page(prepared,rpc=rpc)
        self.assertEqual(len(state['writes']),1)
        self.assertEqual(state['edges'],set())
        with self.assertRaisesRegex(ValueError,'checkpoint withheld'):
            batch.commit_checkpoint(prepared,[])
        ack=batch.execute_page(prepared,rpc=rpc)
        self.assertEqual(len(state['writes']),1)  # exact-key claim retry is idempotent
        self.assertEqual(len(state['edges']),1)
        self.assertEqual(batch.commit_checkpoint(prepared,ack)['completed_message_ids'],['m1'])

    def test_incomplete_history_page_is_not_accepted(self):
        h=history([message('m1','I prefer tea.')]); h['truncated']=True
        with self.assertRaisesRegex(ValueError,'incomplete'):
            batch.prepare_page(h,[])


if __name__ == '__main__': unittest.main()
