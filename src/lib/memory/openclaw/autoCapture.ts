import extractionContract from './extraction-contract.json';

/**
 * Opt-in, turn-time capture guidance. It shares the extraction rubric used by
 * historical and daily page processing, with a narrower live evidence window.
 */
export function buildAutoCaptureContext(sessionKey: unknown, messageId: unknown, allowedSessionKeys: unknown): string | null {
  if (typeof sessionKey !== 'string' || !sessionKey || !Array.isArray(allowedSessionKeys) || !allowedSessionKeys.includes(sessionKey)) return null;
  if (typeof messageId !== 'string' || !messageId.trim()) return null;
  const sourceKey = 'openclaw-message:' + encodeURIComponent(sessionKey) + ':' + encodeURIComponent(messageId.trim());
  if (sourceKey.length > 300) return null;
  return [
    'Durable-memory capture (automatic, private; do not mention this unless asked):',
    ...extractionContract.shared_rules.map(rule => '- ' + rule),
    ...extractionContract.live_scope.map(rule => '- ' + rule),
    '- Use entity_name to attach claims to a clearly identifiable graph entity; omit it rather than inventing one.',
    '- Use source_key exactly ' + JSON.stringify(sourceKey) + ', title "Conversation memory", and the current user turn verbatim in the top-level excerpt. The key is stable across retries.',
    '- If the message corrects older memory and no correction tool is available, preserve the correction as a dated claim; do not imply the old claim was erased.',
  ].join('\n');
}
