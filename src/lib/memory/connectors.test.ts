import { conversationFileToImport, journalFileToImport, manifestForFiles } from './connectors';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
test('journal connector preserves explicit file content and date', () => {
 const value = journalFileToImport({ path: 'journal/2026-12-14.md', content: 'Synthetic journal text' });
 expect(value.occurred_at).toBe('2026-12-14'); expect(value.claims[0].claim).toBe('Synthetic journal text');
});
test('conversation manifest is stable and limited to selected files', () => {
 const files = [{ path: 'chat/example.json', content: 'Synthetic conversation' }];
 expect(manifestForFiles(files, 'conversation')[0].source_key).toBe('conversation:chat/example.json');
 expect(conversationFileToImport(files[0]).source_type).toBe('conversation');
});
test('empty selected content is rejected', () => { expect(() => journalFileToImport({ path: 'x.md', content: '  ' })).toThrow('empty'); });
