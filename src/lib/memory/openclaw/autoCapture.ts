/**
 * Opt-in, turn-time capture guidance. Capture runs inside the current agent turn;
 * no transcript export or second-pass pipeline is involved.
 */
export function buildAutoCaptureContext(sessionKey: unknown, messageId: unknown, allowedSessionKeys: unknown): string | null {
  if (typeof sessionKey !== 'string' || !sessionKey || !Array.isArray(allowedSessionKeys) || !allowedSessionKeys.includes(sessionKey)) return null;
  if (typeof messageId !== 'string' || !messageId.trim()) return null;
  const sourceKey = 'openclaw-message:' + encodeURIComponent(sessionKey) + ':' + encodeURIComponent(messageId.trim());
  if (sourceKey.length > 300) return null;
  return [
    'Durable-memory capture (automatic, private; do not mention this unless asked):',
    '- Consider only the current user-authored message, not assistant text, tool output, quoted text, or earlier transcript messages as new evidence.',
    '- Save only durable, useful facts, explicit preferences, decisions, commitments, important events, or meaningful project/status changes. Ignore routine questions, transient logistics, speculation, and sensitive credentials/financial identifiers.',
    '- If there is nothing durable, do not call memory_write. Do not ask for per-message approval.',
    '- Preserve the user’s certainty, tense, and date precision; phrase the smallest supported claim and include a short verbatim source excerpt in the top-level `excerpt` field. Never turn a question or presupposition into a fact.',
    '- Use entity_name to attach claims to the existing graph entity when clearly identifiable; omit it rather than inventing an entity. Do not create claims from assistant paraphrases.',
    '- If useful new memory exists, call memory_write before answering, with source_type "conversation", source_key exactly ' + JSON.stringify(sourceKey) + ', title "Conversation memory", and one source-backed claim per item (maximum 20). This key is stable across retries of this admitted user message.',
    '- If the message corrects older memory and no correction tool is available, preserve the correction as a dated claim; do not silently overwrite or imply the old claim was erased.',
  ].join('\n');
}
