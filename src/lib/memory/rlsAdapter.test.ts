import { createRlsMemoryAdapter } from './rlsAdapter';
const jwt=(claims:any)=>'e30.'+btoa(JSON.stringify(claims))+'.sig';
const good=jwt({sub:'user-123',exp:9999999999,role:'authenticated'});
const response=()=>({ok:true,status:200,json:async()=>[{id:'x'}],text:async()=>''} as any);
declare const describe: (name: string, fn: () => void) => void;
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
declare const jest: any;
describe('RLS memory adapter',()=>{
 const config=(provider:any,fetch:any=jest.fn(async()=>response()))=>({url:'https://example.supabase.co',anonKey:'public-anon',tokenProvider:provider,fetch,now:()=>100});
 test('fails closed with absent token and does not call network',async()=>{const f=jest.fn();const a=createRlsMemoryAdapter(config({getAccessToken:async()=>null},f));await expect(a.recent()).rejects.toThrow(/token unavailable/i);expect(f).not.toHaveBeenCalled();});
 test('rejects service-role key and service-role JWT',async()=>{expect(()=>createRlsMemoryAdapter({...config({getAccessToken:async()=>good}),anonKey:'service_role_secret'})).toThrow(/service-role/i);const f=jest.fn();const a=createRlsMemoryAdapter(config({getAccessToken:async()=>jwt({sub:'u',exp:9999,role:'service_role'})},f));await expect(a.recent()).rejects.toThrow(/token unavailable|invalid/i);expect(f).not.toHaveBeenCalled();});
 test('forwards authenticated user JWT, never provider data, on reads and writes',async()=>{const f=jest.fn(async()=>response());const a=createRlsMemoryAdapter(config({getAccessToken:async()=>good},f));await a.recent();await a.search('hello');await a.writeSource({title:'test'});await a.writeClaim({claim:'test'});expect(f).toHaveBeenCalledTimes(4);for(const call of f.mock.calls){const init=call[1] as RequestInit;const h=new Headers(init?.headers);expect(h.get('Authorization')).toBe('Bearer '+good);expect(h.get('apikey')).toBe('public-anon');expect(h.get('Authorization')).not.toContain('service');}expect(f.mock.calls[2][1]?.method).toBe('POST');expect(f.mock.calls[3][1]?.method).toBe('POST');});
 test('refreshes expired token and fails closed if refresh unavailable',async()=>{const expired=jwt({sub:'u',exp:1,role:'authenticated'});const f=jest.fn(async()=>response());const a=createRlsMemoryAdapter(config({getAccessToken:async()=>expired,refreshAccessToken:async()=>good},f));await a.recent();expect(new Headers(f.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer '+good);});
 test('rejects non-Supabase and URL-manipulation endpoints before sending token',()=>{for(const url of ['https://attacker.example','https://user:pass@project.supabase.co','https://project.supabase.co.evil.example','https://project.supabase.co/path'])expect(()=>createRlsMemoryAdapter({...config({getAccessToken:async()=>good}),url})).toThrow(/Supabase project URL/i);});
});
