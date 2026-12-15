import { buildAutoCaptureContext } from './autoCapture';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;

test('automatic capture only activates for explicitly allowlisted session and stable message ID', () => {
 const allowed = ['agent:general:imessage:direct:owner'];
 const prompt = buildAutoCaptureContext(allowed[0], 'message-123', allowed)!;
 expect(prompt).toContain('source_type "conversation"');
 expect(prompt).toContain('openclaw-message:agent%3Ageneral%3Aimessage%3Adirect%3Aowner:message-123');
 expect(prompt).toContain('Do not ask for per-message approval');
 expect(buildAutoCaptureContext('agent:general:imessage:group:other', 'message-123', allowed)).toBeNull();
 expect(buildAutoCaptureContext(allowed[0], undefined, allowed)).toBeNull();
 expect(buildAutoCaptureContext(allowed[0], 'message-123', [])).toBeNull();
});
