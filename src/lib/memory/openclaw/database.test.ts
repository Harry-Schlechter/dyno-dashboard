import { createMemoryDatabaseFromClient, MEMORY_OWNER_ID } from './database';
declare const describe: (name:string, fn:()=>void)=>void;
declare const test: (name:string, fn:()=>any)=>void;
declare const expect:any;
declare const jest:any;
function fakeClient(){
 const calls:any[]=[]; const chain:any={};
 for(const method of ['select','eq','order','limit','textSearch']) chain[method]=jest.fn((...args:any[])=>{calls.push([method,...args]);return chain;});
 chain.then=(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve);
 const client:any={from:jest.fn((table:string)=>{calls.push(['from',table]);return chain;}),rpc:jest.fn(async(name:string,args:any)=>({data:{name,args},error:null}))};
 return {client,calls};
}
describe('service-key memory adapter owner isolation',()=>{
 test('reads call only fixed-owner database RPCs; hostile input is a parameter',async()=>{
  const {client,calls}=fakeClient(); const db=createMemoryDatabaseFromClient(client,MEMORY_OWNER_ID);
  await db.recent(7); await db.search("'); OR user_id != 'other",5);
  expect(client.rpc).toHaveBeenNthCalledWith(1,'memory_recent',{p_limit:7});
  expect(client.rpc).toHaveBeenNthCalledWith(2,'memory_search',{p_query:"'); OR user_id != 'other",p_limit:5});
  expect(client.from).not.toHaveBeenCalled();
 });
 test('relationship preflight treats missing-source error as installed and schema-cache error as unavailable',async()=>{
  const {client}=fakeClient(); const db=createMemoryDatabaseFromClient(client,MEMORY_OWNER_ID);
  client.rpc.mockResolvedValueOnce({data:null,error:{message:'relationship source not found',code:'P0001'}});
  await expect(db.preflightRelationships()).resolves.toBeUndefined();
  expect(client.rpc).toHaveBeenCalledWith('memory_write_relationships',{p_source_type:'import',p_source_key:'__openclaw_relationship_writer_preflight__',p_relationships:[]});
  client.rpc.mockResolvedValueOnce({data:null,error:{message:'Could not find function in schema cache',code:'PGRST202'}});
  await expect(db.preflightRelationships()).rejects.toThrow(/unavailable/);
 });
 test('rejects alternate owners; write RPC cannot receive owner argument',async()=>{
  const {client}=fakeClient(); expect(()=>createMemoryDatabaseFromClient(client,'00000000-0000-0000-0000-000000000000')).toThrow(/owner/);
  const db=createMemoryDatabaseFromClient(client,MEMORY_OWNER_ID); await db.write({claims:[]});
  expect(client.rpc).toHaveBeenCalledWith('memory_write',{payload:{claims:[]}});
 });
});
