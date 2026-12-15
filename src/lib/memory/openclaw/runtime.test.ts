import { createSupabaseUserTokenProvider } from './session';
import { createMemoryToolSet } from './toolset';
declare const test: (name: string, fn: () => any) => void;
declare const expect: any;
declare const jest: any;
const token=(exp:number)=>'x.'+btoa(JSON.stringify({exp}))+'.x';
test('refreshes expired user session and rotates secrets using mocked auth endpoint',async()=>{
 let state={accessToken:token(50),refreshToken:'refresh-test'}; const replace=jest.fn(async(v:any)=>{state=v}); const fetcher=jest.fn(async()=>new Response(JSON.stringify({access_token:token(500),refresh_token:'rotated'}),{status:200}));
 const p=createSupabaseUserTokenProvider({url:'https://example.supabase.co',anonKey:'public-anon',secrets:{read:async()=>state,replace},fetch:fetcher as any,now:()=>100});
 await expect(p.getAccessToken()).resolves.toBe(token(500)); expect(replace).toHaveBeenCalledWith({accessToken:token(500),refreshToken:'rotated'}); expect(fetcher).toHaveBeenCalledTimes(1);
});
test('tool set exposes read/write/search handlers lazily and fails closed without credentials',async()=>{
 const database:any={recent:async()=>['ok'],search:async(q:string)=>[q],write:async(v:any)=>({saved:v.claims.length})};
 const tools=createMemoryToolSet(()=>database);
 expect(tools.map(x=>x.name)).toEqual(['memory_recent','memory_write','memory_search']);
 expect(JSON.stringify(await tools[0].execute({}))).toContain('ok');
 expect(JSON.stringify(await tools[1].execute({source_type:'manual',source_key:'unit',title:'unit',claims:[{claim:'test'}]}))).toContain('saved');
 expect(JSON.stringify(await tools[2].execute({query:'zz'}))).toContain('zz');
 const calls=jest.fn(()=>{throw new Error('no credentials')});
 const closed=createMemoryToolSet(calls); expect(calls).not.toHaveBeenCalled();
 await expect(closed[0].execute({})).rejects.toThrow('no credentials');
});

test('auto-capture hook is registered only with session allowlist and returns no prompt for other sessions', () => {
 const on = jest.fn();
 const db: any = { recent: async()=>[], search: async()=>[], write: async()=>({}) };
 const writeTool: any = createMemoryToolSet(()=>db,true)[1];
 const built = writeTool.factory({ api: { on }, config: { autoCaptureSessionKeys: ['agent:general:imessage:direct:owner'] } });
 expect(on).toHaveBeenCalledTimes(1);
 const handler = on.mock.calls[0][1];
 expect(handler({ currentUserMessageId:'m-1' }, { sessionKey:'agent:general:imessage:direct:owner' }).appendSystemContext).toContain('memory_write');
 expect(handler({ currentUserMessageId:'m-2' }, { sessionKey:'agent:general:imessage:group:x' })).toBeUndefined();
 expect(built.name).toBe('memory_write');
});
