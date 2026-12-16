/** Host-owned secret boundary for a dedicated Supabase Auth user session. */
export interface SupabaseSessionSecretStore { read(): Promise<{ accessToken: string; refreshToken: string } | null>; replace(session: { accessToken: string; refreshToken: string }): Promise<void>; }
type Options = { url: string; anonKey: string; secrets: SupabaseSessionSecretStore; fetch?: typeof fetch; now?: () => number };
function jwtExp(token: string): number { try { return Number(JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp); } catch { return 0; } }
export function createSupabaseUserTokenProvider(options: Options) {
 let pending: Promise<string | null> | undefined; const fetcher = options.fetch ?? fetch; const now = options.now ?? (() => Math.floor(Date.now()/1000));
 const refresh = async (): Promise<string | null> => { const s = await options.secrets.read(); if (!s?.refreshToken || !s.accessToken) return null;
 const response = await fetcher(options.url.replace(/\/$/, '') + '/auth/v1/token?grant_type=refresh_token', { method:'POST', headers:{ apikey:options.anonKey, 'Content-Type':'application/json' }, body:JSON.stringify({refresh_token:s.refreshToken}) });
 if (!response.ok) return null; const next = await response.json() as {access_token?:unknown;refresh_token?:unknown}; if(typeof next.access_token!=='string'||typeof next.refresh_token!=='string') return null;
 await options.secrets.replace({accessToken:next.access_token,refreshToken:next.refresh_token}); return next.access_token; };
 return { async getAccessToken():Promise<string|null> { const s=await options.secrets.read(); if(!s?.accessToken)return null; if(jwtExp(s.accessToken)>now()+60)return s.accessToken; return this.refreshAccessToken(); }, refreshAccessToken():Promise<string|null> { if(!pending)pending=refresh().finally(()=>{pending=undefined}); return pending; } };
}
