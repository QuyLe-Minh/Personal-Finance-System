import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Dataset,Rate,dailyHistory,valuation} from '../lib/model';
import {openDb,read,write,saveApiRate} from '../lib/db';
import {scheduleFxRefresh} from '../lib/fx';
const rate=(id:string,date:string,usd:string):Rate=>({id,date,usd,vnd:'0.05',source:'ExchangeRate-API',fetchedAt:date+'T08:00:00.000Z',updatedAt:date+'T00:00:00.000Z'});
function fixture():Dataset{return {version:3,spending:[],accounts:[{id:'a',name:'Bank',currency:'USD',archived:false}],entries:[{id:'entry',accountId:'a',amount:'100.00',date:'2026-01-01',notes:'',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',rateId:'day1',sequence:1}],rates:[rate('day1','2026-01-01','1400'),rate('day2','2026-01-02','1500')],settings:{theme:'light',reportingCurrency:'KRW',manualRateId:null}};}

test('unchanged native balance produces daily FX movement without new entries',()=>{
 const d=fixture();const points=dailyHistory(d,undefined,'2026-01-03');
 assert.deepEqual(points.map(p=>p.value),[140000,150000,150000]);
 assert.deepEqual(points.map(p=>p.date),['2026-01-01','2026-01-02','2026-01-03']);
 assert.equal(points[1].cachedFx,false);assert.equal(points[2].cachedFx,true);assert.match(points[2].fxLabel,/Cached FX from 2026-01-02/);
 assert.equal(d.entries.length,1);assert.equal(d.entries[0].amount,'100.00');
 d.settings.reportingCurrency='VND';assert.deepEqual(dailyHistory(d,undefined,'2026-01-02').map(p=>p.value),[2800000,3000000]);
 assert.deepEqual(dailyHistory(d,undefined,'2026-01-02','a',true).map(p=>p.value),[100,100]);
});
test('missing historical rates use latest API FX as a labeled estimate, ignoring entry links',()=>{
 const d=fixture();d.rates=d.rates.slice(1);d.entries[0].rateId='day2';
 const points=dailyHistory(d,undefined,'2026-01-02');assert.equal(points[0].value,150000);assert.equal(points[1].value,150000);
 assert.equal(points[0].estimatedFx,true);assert.equal(points[1].estimatedFx,false);assert.match(points[0].fxLabel,/Estimated/);
 assert.equal(valuation(d,'2026-01-01').estimatedFx,true);
 assert.equal(valuation(d,'2025-12-31').recorded,0);
 d.settings.reportingCurrency='USD';assert.equal(dailyHistory(d,undefined,'2026-01-02')[0].value,100);
 assert.equal(dailyHistory(d,undefined,'2026-01-02')[0].estimatedFx,false);
});
test('fallback updates only estimated history and does not persist derived data',()=>{
 const d=fixture();d.rates=d.rates.slice(1);d.rates.push(rate('latest','2026-01-04','1600'));
 const before=JSON.stringify(d);let points=dailyHistory(d,undefined,'2026-01-04');
 assert.deepEqual(points.map(p=>p.value),[160000,150000,150000,160000]);
 assert.deepEqual(points.map(p=>p.estimatedFx),[true,false,false,false]);
 assert.equal(points[2].cachedFx,true);assert.equal(JSON.stringify(d),before);
 d.rates.push(rate('new','2026-01-05','1700'));points=dailyHistory(d,undefined,'2026-01-04');
 assert.deepEqual(points.map(p=>p.value),[170000,150000,150000,160000]);
});
test('missing current quotes remain unavailable and future manual rates are not backfilled',()=>{
 const d=fixture();d.rates=[];
 assert.equal(dailyHistory(d,undefined,'2026-01-01')[0].value,null);
 d.rates=[{...rate('manual','2026-01-02','1700'),source:'Manual'}];d.settings.manualRateId='manual';
 assert.equal(dailyHistory(d,undefined,'2026-01-01')[0].value,null);
 d.rates=[rate('api','2026-01-02','1500')];d.settings.manualRateId=null;d.accounts[0].currency='EUR';
 assert.equal(dailyHistory(d,undefined,'2026-01-01')[0].value,null);
 assert.equal(dailyHistory(d,undefined,'2026-01-01')[0].estimatedFx,false);
});
test('range boundaries carry earlier balances and same-day rate corrections replace daily values',()=>{
 const d=fixture();d.rates.push({...rate('correction','2026-01-02','1550'),fetchedAt:'2026-01-02T10:00:00.000Z',updatedAt:'2026-01-02T09:00:00.000Z'});
 d.entries.push({...d.entries[0],id:'edit',amount:'200.00',date:'2026-01-02',sequence:2});
 const points=dailyHistory(d,'2026-01-02','2026-01-03');assert.deepEqual(points.map(p=>p.value),[310000,310000]);assert.equal(points.length,2);
});
test('manual override applies only within its recorded active dates',()=>{
 const d=fixture();d.rates.push({...rate('manual','2026-01-01','1000'),source:'Manual',manualEndedAt:'2026-01-02T02:00:00.000Z'});
 assert.deepEqual(dailyHistory(d,undefined,'2026-01-03').map(p=>p.value),[100000,150000,150000]);
 d.rates[2].manualEndedAt=undefined;d.settings.manualRateId='manual';assert.equal(valuation(d,'2026-01-03').total,'100000');
});
test('API polling deduplicates the same update and preserves daily history and linked IDs',()=>{
 const dir=mkdtempSync(join(tmpdir(),'daily-fx-'));try{
 const db=openDb(join(dir,'test.sqlite'));const d=fixture();write(db,d);
 saveApiRate(db,{...d.rates[0],id:'duplicate',fetchedAt:'2026-01-01T12:00:00.000Z'});
 assert.equal(read(db).rates.length,2);assert.equal(read(db).entries[0].rateId,'day1');
 saveApiRate(db,rate('day3','2026-01-03','1600'));
 assert.deepEqual(dailyHistory(read(db),undefined,'2026-01-03').map(p=>p.value),[140000,150000,160000]);
 const backup=JSON.parse(JSON.stringify(read(db)));write(db,backup);assert.equal(read(db).rates.length,3);db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('scheduler checks on startup and on timer without any browser request',async t=>{
 t.mock.timers.enable({apis:['setInterval']});let calls=0;
 const stop=scheduleFxRefresh(async()=>{calls++;return null;});await Promise.resolve();assert.equal(calls,1);
 t.mock.timers.tick(300000);await Promise.resolve();assert.equal(calls,2);
 stop();t.mock.timers.tick(300000);await Promise.resolve();assert.equal(calls,2);
});
