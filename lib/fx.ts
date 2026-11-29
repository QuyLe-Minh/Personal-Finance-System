import Decimal from 'decimal.js';
import {randomUUID} from 'node:crypto';
import {Dataset,Rate,rateSchema,rateIsStale} from './model';

// The open endpoint has no API key, billing account, or paid fallback.
export async function fetchRate(fetcher:typeof fetch=fetch){
 const response=await fetcher('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(10000),cache:'no-store'});
 if(!response.ok)throw Error('Exchange-rate provider unavailable');
 const p=await response.json();
 if(p.result!=='success'||p.base_code!=='USD'||p.rates?.USD!==1||!Number.isFinite(p.time_last_update_unix))throw Error('Invalid provider response');
 const updatedAt=new Date(p.time_last_update_unix*1000).toISOString();
 if(Date.parse(updatedAt)>Date.now()+300000)throw Error('Invalid provider timestamp');
 const nextUpdateAt=Number.isFinite(p.time_next_update_unix)&&p.time_next_update_unix>p.time_last_update_unix
   ?new Date(p.time_next_update_unix*1000).toISOString():undefined;
 const quotes:Record<string,string>={};
 for(const [code,value] of Object.entries(p.rates)){
  if(!/^[A-Z]{3}$/.test(code)||typeof value!=='number'||!Number.isFinite(value)||value<=0)throw Error('Invalid currency quote');
  quotes[code]=new Decimal(p.rates.KRW).div(value).toFixed(20);
 }
 return rateSchema.parse({quotes,updatedAt,nextUpdateAt,id:randomUUID(),date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(new Date(updatedAt)),fetchedAt:new Date().toISOString(),source:'ExchangeRate-API',usd:new Decimal(p.rates.KRW).toString(),vnd:new Decimal(p.rates.KRW).div(p.rates.VND).toFixed(20)});
}
export function needsRefresh(d:Dataset,now=Date.now()){
 const r=d.rates.filter(r=>r.source==='ExchangeRate-API').sort((a,b)=>b.fetchedAt.localeCompare(a.fetchedAt))[0];
 return !r||!r.quotes||rateIsStale(r,now)||now-Date.parse(r.fetchedAt)>=86400000;
}

// Coalesce simultaneous requests, retain cached data on failure, and avoid retry storms.
export function createFxRefresher(load:()=>Dataset,save:(rate:Rate)=>void,fetcher:typeof fetch=fetch,clock:()=>number=Date.now){
 let pending:Promise<string|null>|null=null;
 let lastAttempt=-Infinity;
 let lastWarning:string|null=null;
 return function refresh(force=false):Promise<string|null>{
  if(pending)return pending;
  if((!force&&!needsRefresh(load(),clock()))||clock()-lastAttempt<60000)return Promise.resolve(lastWarning);
  lastAttempt=clock();
  pending=(async()=>{
   try{const rate=await fetchRate(fetcher);save(rate);lastWarning=rateIsStale(rate,clock())?'The provider returned older rates. Cached conversions are marked outdated.':null;}
   catch{lastWarning='FX refresh failed. Cached rates, if available, remain in use.';}
   finally{pending=null;}
   return lastWarning;
  })();
  return pending;
 };
}

// Checks continue without a browser tab. The refresher decides if an API call is due.
export function scheduleFxRefresh(refresh:()=>Promise<string|null>,intervalMs=300000){
 const tick=()=>{void Promise.resolve().then(refresh).catch(()=>{/* A request or the next tick will retry. */});};
 tick();const timer=setInterval(tick,intervalMs);timer.unref?.();
 return ()=>clearInterval(timer);
}
