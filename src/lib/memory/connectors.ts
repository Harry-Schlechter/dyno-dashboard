import { MemoryImport } from './ingest';

export type LocalMemoryFile = { path: string; content: string; modifiedAt?: string };
export type ManifestEntry = { path: string; source_type: 'journal' | 'conversation'; source_key: string; sha256?: string };

// Convert explicitly selected local text files into reviewable source records.
// No filesystem access, implicit scanning, network calls, or automatic DB writes.
export function manifestForFiles(files: LocalMemoryFile[], sourceType: ManifestEntry['source_type']): ManifestEntry[] {
  return files.map(file => ({ path: file.path, source_type: sourceType, source_key: `${sourceType}:${file.path}` }));
}
export function journalFileToImport(file: LocalMemoryFile): MemoryImport {
  const name = file.path.split('/').pop() || 'Journal entry';
  const match = name.match(/(\d{4}-\d{2}-\d{2})/);
  const excerpt = file.content.trim();
  if (!excerpt) throw new Error('Selected journal file is empty.');
  return { source_type: 'journal', source_key: `journal:${file.path}`, title: name, excerpt, occurred_at: match?.[1], claims: [{ claim: excerpt }] };
}
export function conversationFileToImport(file: LocalMemoryFile): MemoryImport {
  const excerpt = file.content.trim();
  if (!excerpt) throw new Error('Selected conversation file is empty.');
  const name = file.path.split('/').pop() || 'Conversation';
  return { source_type: 'conversation', source_key: `conversation:${file.path}`, title: name, excerpt, claims: [{ claim: excerpt }] };
}
