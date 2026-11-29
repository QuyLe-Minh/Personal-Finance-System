import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDb,read,write} from '../lib/db';
import {amountInput,formatMoney,convert,latest,valuation,validateDataset,Dataset,Entry,Rate,rateIsStale,exchangeRatio} from '../lib/model';
import {fetchRate,needsRefresh,createFxRefresher} from '../lib/fx';
const rate:Rate={id:'r',date:'2026-01-01',fetchedAt:'2026-01-01T00:00:00.000Z',source:'Manual',usd:'1400',vnd:'0.055'};
function fixture():Dataset{return {version:3,spending:[],accounts:[{id:'a',name:'Test',country:'Vietnam',type:'Cash',currency:'VND',archived:false}],entries:[],rates:[rate],settings:{theme:'light',manualRateId:'r',reportingCurrency:'KRW'}};}
function entry(id:string,amount:string,date:string,sequence:number):Entry{return {id,amount,date,sequence,accountId:'a',notes:'',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',rateId:'r'};}
test('exact decimal conversion and whole-currency validation',()=>{assert.equal(convert('150000000','VND',rate)?.toString(),'8250000');assert.equal(convert('0.01','USD',rate)?.toString(),'14');assert.equal(amountInput('150,000,000','VND'),'150000000');assert.equal(amountInput('0','KRW'),'0');for(const s of ['-1','NaN','1,00','1e5',''])assert.throws(()=>amountInput(s,'USD'));assert.throws(()=>amountInput('1.2','VND'));});
test('snapshots replace, carry forward, and never look ahead',()=>{const d=fixture();d.entries=[entry('1','100','2026-01-01',1),entry('2','110','2026-01-03',2)];assert.equal(valuation(d,'2026-01-02').total,'5.5');assert.equal(valuation(d,'2026-01-03').total,'6.05');assert.equal(valuation(d,'2025-12-31').recorded,0);assert.equal(valuation(d,'2025-12-31').missing,1);});
test('same-day latest update wins; edits and deletion restore previous effective state',()=>{const d=fixture();d.entries=[entry('1','100','2026-01-01',1),entry('2','200','2026-01-01',2)];assert.equal(latest(d.entries,'a','2026-01-01')?.amount,'200');d.entries[0].sequence=3;assert.equal(valuation(d,'2026-01-01').total,'5.5');d.entries=d.entries.filter(e=>e.id!=='1');assert.equal(valuation(d,'2026-01-01').total,'11');});
test('zero is recorded, and daily valuation does not depend on an entry FX link',()=>{const d=fixture();d.entries=[entry('1','0','2026-01-01',1)];assert.equal(valuation(d,'2026-01-01').missing,0);d.entries[0].amount='100';d.entries[0].rateId=null;assert.equal(valuation(d,'2026-01-01').total,'5.5');d.rates=[];assert.equal(valuation(d,'2026-01-01').missing,1);});
test('each account contributes once and archived accounts are excluded',()=>{const d=fixture();d.entries=[entry('1','100','2026-01-01',1)];d.accounts.push({...d.accounts[0],id:'b',currency:'KRW'});d.entries.push({...entry('2','1000','2026-01-01',2),accountId:'b'});assert.equal(valuation(d,'2026-01-01').total,'1005.5');d.accounts[0].archived=true;assert.equal(valuation(d,'2026-01-01').total,'1000');});
test('database persists across reopen, JSON restores exactly, invalid import is atomic',()=>{const dir=mkdtempSync(join(tmpdir(),'morrow-test-'));try{const path=join(dir,'db.sqlite');let db=openDb(path);assert.equal(read(db).accounts.length,5);assert.equal(read(db).entries.length,0);const d=fixture();d.entries=[entry('1','150000000','2026-01-01',1)];write(db,d);db.close();db=openDb(path);assert.deepEqual(read(db),d);const backup=JSON.parse(JSON.stringify(read(db)));write(db,{...d,entries:[]});write(db,backup);assert.deepEqual(read(db),d);assert.throws(()=>write(db,{...d,entries:[{...d.entries[0],accountId:'bad'}]}));assert.deepEqual(read(db),d);assert.throws(()=>validateDataset({...d,accounts:[...d.accounts,...d.accounts]}));db.close();}finally{rmSync(dir,{recursive:true,force:true});}});
test('FX fetch validates all currencies, failures preserve caller data',async()=>{const mock=(async()=>new Response(JSON.stringify({result:'success',base_code:'USD',rates:{USD:1,KRW:1400,VND:25000},time_last_update_unix:1767225600}))) as typeof fetch;const r=await fetchRate(mock);assert.equal(r.usd,'1400');assert.equal(r.vnd,'0.05600000000000000000');await assert.rejects(fetchRate((async()=>new Response('{}',{status:503})) as typeof fetch));await assert.rejects(fetchRate((async()=>new Response(JSON.stringify({result:'success',base_code:'USD',rates:{USD:1},time_last_update_unix:1767225600}))) as typeof fetch));const d=fixture();const before=JSON.stringify(d);await assert.rejects(fetchRate((async()=>{throw Error('offline');}) as typeof fetch));assert.equal(JSON.stringify(d),before);assert.ok(needsRefresh(d));});

test('money formatting preserves large cents and VND suffix',()=>{assert.equal(formatMoney('999999999999999.99','USD'),'$999,999,999,999,999.99');assert.equal(formatMoney('150000000','VND'),'150,000,000 ₫');assert.equal(formatMoney('-0.01','USD'),'-$0.01');});

test('accounts only require currency and a custom name; legacy metadata still restores',()=>{
 const d=fixture();d.accounts=[{id:'a',name:'Emergency cash / Travel',currency:'EUR',archived:false}];
 assert.equal(validateDataset(d).accounts[0].name,'Emergency cash / Travel');
 assert.equal(validateDataset(fixture()).accounts[0].country,'Vietnam');
 assert.throws(()=>validateDataset({...d,accounts:[{...d.accounts[0],currency:'INVALID'}]}));
});
test('additional currencies convert with their own quotes, and absent quotes stay missing',async()=>{
 const r=await fetchRate((async()=>new Response(JSON.stringify({result:'success',base_code:'USD',rates:{USD:1,KRW:1400,VND:25000,EUR:0.875,JPY:140},time_last_update_unix:1767225600}))) as typeof fetch);
 assert.equal(convert('10.25','EUR',r)?.toString(),'16400');
 assert.equal(convert('100','JPY',r)?.toString(),'1000');
 assert.equal(convert('10','EUR',rate),null);
 assert.equal(amountInput('1,234.56','EUR'),'1234.56');
 assert.equal(amountInput('1.234','KWD'),'1.234');
 assert.throws(()=>amountInput('1.5','JPY'));
 assert.throws(()=>amountInput('1.234','EUR'));
 assert.equal(formatMoney('1234.56','EUR'),'1,234.56 EUR');
 assert.equal(formatMoney('1.234','KWD'),'1.234 KWD');
});
test('new account metadata and full FX quotes survive a database and backup round trip',()=>{
 const dir=mkdtempSync(join(tmpdir(),'currency-test-'));try{
 const db=openDb(join(dir,'db.sqlite'));const d=fixture();
 d.accounts=[{id:'a',name:'Anything I choose',currency:'EUR',archived:false}];
 d.rates=[{...rate,quotes:{EUR:'1500'}}];d.entries=[entry('1','10.25','2026-01-01',1)];
 write(db,d);const exported=JSON.parse(JSON.stringify(read(db)));write(db,exported);
 assert.deepEqual(read(db),d);assert.equal(valuation(read(db),'2026-01-01').total,'15375');db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('cross-currency reporting supports both directions, zero, and same-currency without rates',()=>{
 const r={...rate,usd:'1400',vnd:'0.056',quotes:{EUR:'1600'}};
 assert.equal(convert('25000','VND',r,'USD')?.toString(),'1');
 assert.equal(convert('1','USD',r,'VND')?.toString(),'25000');
 assert.equal(convert('1400','KRW',r,'USD')?.toString(),'1');
 assert.equal(convert('10.50','USD',undefined,'USD')?.toString(),'10.5');
 assert.equal(convert('0','VND',r,'USD')?.toString(),'0');
 assert.equal(convert('8','EUR',r,'USD')?.toFixed(2),'9.14');
 assert.equal(convert('1','USD',r,'GBP'),null);
 assert.equal(exchangeRatio('GBP','GBP')?.toString(),'1');
});
test('daily valuation uses that day’s FX in the saved reporting currency',()=>{
 const d=fixture();d.settings.reportingCurrency='USD';d.settings.manualRateId=null;
 d.rates=[{...rate,source:'ExchangeRate-API',usd:'1400',vnd:'0.056'},{...rate,id:'new',source:'ExchangeRate-API',date:'2026-01-02',usd:'1500',vnd:'0.075'}];d.entries=[entry('1','25000','2026-01-01',1)];
 assert.equal(valuation(d,'2026-01-01').total,'1');assert.equal(valuation(d,'2026-01-02').total,'1.25');
 d.settings.reportingCurrency='EUR';assert.equal(valuation(d,'2026-01-01').missing,1);
 d.settings.reportingCurrency='VND';assert.equal(valuation(d,'2026-01-01').total,'25000');
});
test('legacy backups default to KRW and reporting currency survives reopen and restore',()=>{
 const old=JSON.parse(JSON.stringify(fixture()));delete old.settings.reportingCurrency;
 assert.equal(validateDataset(old).settings.reportingCurrency,'KRW');
 assert.throws(()=>validateDataset({...old,settings:{...old.settings,reportingCurrency:'BAD'}}));
 const dir=mkdtempSync(join(tmpdir(),'reporting-test-'));try{
 const path=join(dir,'db.sqlite');let db=openDb(path);const d=validateDataset(old);d.settings.reportingCurrency='USD';write(db,d);db.close();db=openDb(path);
 assert.equal(read(db).settings.reportingCurrency,'USD');const backup=JSON.parse(JSON.stringify(read(db)));write(db,backup);assert.deepEqual(read(db),d);db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('provider schedule determines when rates are due, independent of recent fetching',()=>{
 const now=Date.now();const d=fixture();const r:Rate={...rate,source:'ExchangeRate-API',quotes:{EUR:'1500'},fetchedAt:new Date(now).toISOString(),updatedAt:new Date(now-3600000).toISOString(),nextUpdateAt:new Date(now+3600000).toISOString()};d.rates=[r];
 assert.equal(needsRefresh(d,now),false);assert.equal(needsRefresh(d,now+3600000),true);
 assert.equal(rateIsStale({...r,nextUpdateAt:new Date(now-1).toISOString()},now),true);
 assert.equal(rateIsStale({...r,source:'Manual'},now),false);
});
test('free FX service coalesces requests, caches successful quotes and preserves cache on failure',async()=>{
 let now=Date.now(),calls=0;let fail=false;const d=fixture();d.rates=[];
 const fetcher=(async(input:RequestInfo|URL)=>{calls++;assert.equal(String(input),'https://open.er-api.com/v6/latest/USD');if(fail)throw Error('offline');return new Response(JSON.stringify({result:'success',base_code:'USD',rates:{USD:1,KRW:1400,VND:25000},time_last_update_unix:Math.floor(now/1000),time_next_update_unix:Math.floor(now/1000)+86400}));}) as typeof fetch;
 const refresh=createFxRefresher(()=>d,r=>d.rates.push(r),fetcher,()=>now);
 assert.deepEqual(await Promise.all([refresh(),refresh()]),[null,null]);assert.equal(calls,1);
 await refresh();assert.equal(calls,1);assert.ok(d.rates[0].nextUpdateAt);
 const cached=JSON.stringify(d.rates);now+=61000;fail=true;assert.match((await refresh(true))!,/refresh failed/);assert.equal(JSON.stringify(d.rates),cached);
 await refresh(true);assert.equal(calls,2);now+=61000;fail=false;assert.equal(await refresh(true),null);assert.equal(calls,3);
});
