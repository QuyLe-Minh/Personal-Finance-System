import Decimal from 'decimal.js';
import { z } from 'zod';
import {spendingSheetSchema} from './spending';
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
import { currencies, currencyDecimals } from './currencies';
export { currencies } from './currencies';
export const currencySchema=z.string().refine(code=>currencies.includes(code),'Choose a supported currency');
export const seoulDate = (date:Date) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const today = () => seoulDate(new Date());
export const accountSchema=z.object({id:z.string().min(1),name:z.string().trim().min(1).max(100),country:z.string().trim().max(80).optional(),type:z.string().trim().max(100).optional(),currency:currencySchema,archived:z.boolean()});
export const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&s<=today(),'Choose a valid date on or before today');
const timestamp=z.string().datetime();
const positiveRate=z.string().max(100).regex(/^\d+(\.\d+)?$/).refine(s=>new Decimal(s).gt(0),'Rates must be positive');
export const rateSchema=z.object({id:z.string(),date:dateSchema,fetchedAt:timestamp,source:z.enum(['ExchangeRate-API','Manual']),usd:positiveRate,vnd:positiveRate,quotes:z.record(z.string().regex(/^[A-Z]{3}$/),positiveRate).optional(),updatedAt:timestamp.optional(),nextUpdateAt:timestamp.optional(),manualEndedAt:timestamp.optional()});
export const entrySchema=z.object({id:z.string().min(1),accountId:z.string().min(1),amount:z.string().regex(/^\d{1,15}(\.\d{1,4})?$/),date:dateSchema,notes:z.string().max(2000),createdAt:timestamp,updatedAt:timestamp,rateId:z.string().nullable(),sequence:z.number().int().nonnegative()});
// Theme is retained only as legacy backup metadata; the UI always uses light styling.
export const settingsSchema=z.object({theme:z.enum(['light','dark']),manualRateId:z.string().nullable(),reportingCurrency:currencySchema.default('KRW')});
export const backupSchema=z.preprocess(input=>typeof input==='object'&&input!==null&&'version' in input&&(input.version===1||input.version===2)?{...input,version:3}:input,z.object({version:z.literal(3),spending:z.array(spendingSheetSchema).max(1000).default([]),accounts:z.array(accountSchema).max(10000),entries:z.array(entrySchema).max(100000),rates:z.array(rateSchema).max(100000),settings:settingsSchema}));
export type Account=z.infer<typeof accountSchema>; export type Entry=z.infer<typeof entrySchema>; export type Rate=z.infer<typeof rateSchema>; export type Dataset=z.infer<typeof backupSchema>;
export function amountInput(input:string,currency:string){
 const s=input.trim(); const decimals=currencyDecimals(currency);
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,4})?$/.test(s))throw Error('Enter a non-negative amount with valid thousands separators');
 const d=new Decimal(s.replaceAll(',',''));
 if(d.gte('1000000000000000'))throw Error('Maximum balance is 999 trillion');
 if(d.decimalPlaces()>decimals)throw Error(decimals===0?`${currency} requires whole amounts`:`${currency} supports up to ${decimals} decimal places`);
 return d.toFixed(decimals);
}
export function latest(entries:Entry[],id:string,date:string){return entries.filter(e=>e.accountId===id&&e.date<=date).sort((a,b)=>b.date.localeCompare(a.date)||b.sequence-a.sequence)[0];}
export function exchangeRate(currency:string,rate?:Rate){if(currency==='KRW')return '1';if(!rate)return undefined;return currency==='USD'?rate.usd:currency==='VND'?rate.vnd:rate.quotes?.[currency];}
export function exchangeRatio(from:string,to:string,rate?:Rate){if(from===to)return new Decimal(1);const source=exchangeRate(from,rate),target=exchangeRate(to,rate);return source===undefined||target===undefined?null:new Decimal(source).div(target);}
export function convert(amount:string,currency:string,rate?:Rate,target='KRW'){const ratio=exchangeRatio(currency,target,rate);return ratio===null?null:new Decimal(amount).mul(ratio);}
export function rateIsStale(rate:Rate,now=Date.now()){if(rate.source==='Manual')return false;if(rate.nextUpdateAt)return now>=Date.parse(rate.nextUpdateAt);return now-Date.parse(rate.updatedAt??rate.date+'T00:00:00+09:00')>36*3600000||now-Date.parse(rate.fetchedAt)>=24*3600000;}
export function rateLookup(data:Dataset){
 const order=(a:Rate,b:Rate)=>a.date.localeCompare(b.date)||(a.updatedAt??a.fetchedAt).localeCompare(b.updatedAt??b.fetchedAt)||a.fetchedAt.localeCompare(b.fetchedAt);
 const api=data.rates.filter(r=>r.source==='ExchangeRate-API').sort(order);
 const manual=data.rates.filter(r=>r.source==='Manual').sort((a,b)=>order(b,a)).map(rate=>({rate,end:rate.manualEndedAt?seoulDate(new Date(rate.manualEndedAt)):undefined}));
 return (date:string)=>{
  const override=manual.find(({rate,end})=>rate.date<=date&&(end?date<end:rate.id===data.settings.manualRateId));
  if(override)return override.rate;
  let low=0,high=api.length;
  while(low<high){const mid=(low+high)>>>1;if(api[mid].date<=date)low=mid+1;else high=mid;}
  return api[low-1];
 };
}
export function rateForDate(data:Dataset,date:string){return rateLookup(data)(date);}
export function currentRate(data:Dataset){return rateForDate(data,today());}
// Use current API FX only before any historical rate exists. Do not replace
// historical/carry-forward rates or apply a future manual override backward.
function valuationRateLookup(data:Dataset){
 const historical=rateLookup(data),currentDate=today();
 const fallback=rateLookup({...data,rates:data.rates.filter(r=>r.source==='ExchangeRate-API')})(currentDate);
 return (date:string)=>{
  const recorded=historical(date);
  const estimate=!recorded&&date<currentDate?fallback:undefined;
  return {rate:recorded??estimate,estimatedFx:!!estimate};
 };
}
function valueBalances(accounts:Account[],getEntry:(id:string)=>Entry|undefined,rate:Rate|undefined,date:string,target:string,estimate=false){
 let total=new Decimal(0),missing=0,recorded=0;
 const ratios=new Map<string,Decimal|null>();
 const values=accounts.map(account=>{const entry=getEntry(account.id);if(!ratios.has(account.currency))ratios.set(account.currency,exchangeRatio(account.currency,target,rate));const ratio=ratios.get(account.currency)!;const value=entry&&ratio!==null?new Decimal(entry.amount).mul(ratio):null;if(entry)recorded++;if(value===null)missing++;else total=total.add(value);return {account,entry,value:value?.toString()??null};});
 const needsFx=values.some(v=>v.entry&&v.account.currency!==target);
 const estimatedFx=estimate&&values.some(v=>v.value!==null&&v.account.currency!==target);
 const cachedFx=needsFx&&rate?.source==='ExchangeRate-API'&&rate.date<date;
 const fxLabel=!needsFx?'No conversion needed':!rate?'FX unavailable':estimatedFx?`Estimated · latest API FX from ${rate.date}${rateIsStale(rate)?' (outdated)':''}`:rate.source==='Manual'?`Manual FX from ${rate.date}`:cachedFx?`Cached FX from ${rate.date}`:`Daily FX · ${rate.date}`;
 return {total:total.toString(),missing,recorded,values,rate,cachedFx,estimatedFx,fxLabel,needsFx,coverage:values.filter(v=>v.value!==null).map(v=>v.account.id).sort().join('\0')};
}
export function valuation(data:Dataset,date:string){
 const {rate,estimatedFx}=valuationRateLookup(data)(date);
 return valueBalances(data.accounts.filter(a=>!a.archived),id=>latest(data.entries,id,date),rate,date,data.settings.reportingCurrency,estimatedFx);
}
export function dailyHistory(data:Dataset,from:string|undefined,to:string,accountId?:string,native=false){
 const accounts=data.accounts.filter(a=>accountId?a.id===accountId:!a.archived);
 const ids=new Set(accounts.map(a=>a.id));
 const entries=data.entries.filter(e=>ids.has(e.accountId)).sort((a,b)=>a.date.localeCompare(b.date)||a.sequence-b.sequence);
 if(!entries.length)return [];
 const start=from&&from>entries[0].date?from:entries[0].date;
 const end=to<today()?to:today();
 const lookup=valuationRateLookup(data),effective=new Map<string,Entry>();
 const points=[];let cursor=0;let previous:ReturnType<typeof valueBalances>|undefined;let previousRate:Rate|undefined;let previousEstimate=false;
 for(let time=Date.parse(start+'T00:00:00Z');time<=Date.parse(end+'T00:00:00Z');time+=86400000){
  const date=new Date(time).toISOString().slice(0,10);
  let changed=false;
  while(cursor<entries.length&&entries[cursor].date<=date){changed=true;const e=entries[cursor++];effective.set(e.accountId,e);}
  const {rate,estimatedFx}=lookup(date);
  const v=!previous||changed||rate!==previousRate||estimatedFx!==previousEstimate?valueBalances(accounts,id=>effective.get(id),rate,date,native&&accounts.length===1?accounts[0].currency:data.settings.reportingCurrency,estimatedFx):previous;
  previous=v;previousRate=rate;previousEstimate=estimatedFx;
  const cachedFx=v.needsFx&&rate?.source==='ExchangeRate-API'&&rate.date<date;
  const fxLabel=cachedFx?`Cached FX from ${rate!.date}`:v.fxLabel;
  const exactValue=v.missing<accounts.length?v.total:null;
  points.push({date,value:exactValue===null?null:Number(exactValue),exactValue,coverage:v.coverage,missing:v.missing,fxLabel,cachedFx,estimatedFx:v.estimatedFx});
 }
 return points;
}
export function validateDataset(input:unknown){const d=backupSchema.parse(input);if(new Set(d.spending.map(s=>s.year)).size!==d.spending.length)throw Error('Duplicate spending years');for(const rows of [d.accounts,d.entries,d.rates])if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Duplicate record IDs');if(new Set(d.entries.map(e=>e.sequence)).size!==d.entries.length)throw Error('Duplicate update ordering');for(const e of d.entries){const a=d.accounts.find(a=>a.id===e.accountId);if(!a||e.rateId&&!d.rates.some(r=>r.id===e.rateId))throw Error('Broken snapshot reference');amountInput(e.amount,a.currency);}if(d.settings.manualRateId&&!d.rates.some(r=>r.id===d.settings.manualRateId&&r.source==='Manual'))throw Error('Invalid manual rate reference');return d;}

const moneyGrouping=new Intl.NumberFormat('en-US');
export function formatMoney(value:string|number|null|undefined,currency='KRW'){if(value==null)return '—';const d=new Decimal(value);if(!d.isFinite())return '—';const fixed=d.abs().toFixed(currencyDecimals(currency));const [whole,fraction]=fixed.split('.');const grouped=moneyGrouping.format(BigInt(whole));const sign=d.isNegative()&&!d.isZero()?'-':'';return currency==='USD'?`${sign}$${grouped}.${fraction}`:currency==='VND'?`${sign}${grouped} ₫`:currency==='KRW'?`${sign}₩${grouped}`:`${sign}${grouped}${fraction===undefined?'':'.'+fraction} ${currency}`;}
