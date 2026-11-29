import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparePoints,historyAxis,historyDateAxis,HistoryPoint} from '../lib/chart';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDb,read,write} from '../lib/db';
const point=(date:string,exactValue:string|null,coverage='a',missing=0):HistoryPoint=>({date,exactValue,value:exactValue===null?null:Number(exactValue),coverage,missing,cachedFx:false,estimatedFx:false,fxLabel:'Daily FX'});
const days=(first:string,last:string)=>Array.from({length:(Date.parse(last)-Date.parse(first))/86400000+1},(_,i)=>point(new Date(Date.parse(first)+i*86400000).toISOString().slice(0,10),'100'));
test('date axis compresses long histories into calendar labels and adapts to narrow charts',()=>{
 const points=days('2025-10-03','2026-11-07');
 const desktop=historyDateAxis(points,600),mobile=historyDateAxis(points,220);
 assert.deepEqual(desktop.ticks,['2026-01-01','2026-04-01','2026-07-01','2026-10-01']);
 assert.equal(desktop.formatTick(desktop.ticks[0]),'Jan 26');
 assert.deepEqual(mobile.ticks,['2026-01-01','2026-07-01']);
 const years=historyDateAxis(days('2016-03-01','2026-11-07'),600);
 assert.ok(years.ticks.length<=7);assert.ok(years.ticks.every(date=>date.endsWith('-01-01')));
 assert.equal(years.formatTick('2020-01-01'),'2020');
 // Label thinning must not remove daily inspection points or change comparisons.
 assert.equal(points.length,401);assert.equal(comparePoints(points,0,400)?.available,true);
});
test('date axis handles short, empty, lone, leap-day and cross-year histories',()=>{
 assert.deepEqual(historyDateAxis([],600).ticks,[]);
 assert.deepEqual(historyDateAxis([point('2026-11-07','100')],600).ticks,['2026-11-07']);
 const leap=historyDateAxis(days('2024-02-27','2024-03-02'),600);
 assert.ok(leap.ticks.includes('2024-02-29'));assert.equal(leap.formatTick('2024-02-29'),'Feb 29');
 const crossing=historyDateAxis(days('2025-12-29','2026-01-04'),220);
 assert.deepEqual(crossing.ticks,['2025-12-29','2026-01-04']);
 assert.equal(crossing.formatTick('2026-01-04'),'Jan 4, 26');
});
test('chart scale fits visible values with padding and distinct labels for small movements',()=>{
 const points=[point('2026-01-01','100000000'),point('2026-01-02',null),point('2026-01-03','100020000')];
 const axis=historyAxis(points);
 assert.deepEqual(axis.domain,[99998000,100022000]);
 assert.notEqual(axis.formatTick(100005000),axis.formatTick(100010000));
 const wider=historyAxis([point('2025-01-01','1000'),...points]);assert.ok(wider.domain[0]<axis.domain[0]);
 assert.ok(axis.width>=68);assert.equal(points[0].exactValue,'100000000');
});
test('chart scale handles flat, zero, lone and missing values without inventing zero balances',()=>{
 assert.deepEqual(historyAxis([point('2026-01-01','500')]).domain,[495,505]);
 assert.deepEqual(historyAxis([point('2026-01-01','0')]).domain,[0,1]);
 assert.deepEqual(historyAxis([point('2026-01-01',null)]).domain,[0,1]);
 assert.deepEqual(historyAxis([]).domain,[0,1]);
 const zero=historyAxis([point('2026-01-01','0'),point('2026-01-02','100')]);assert.deepEqual(zero.domain,[0,110]);
 const tiny=historyAxis([point('2026-01-01','0.0001'),point('2026-01-02','0.0002')]);assert.ok(tiny.domain[0]>0);assert.ok(tiny.domain[1]>0.0002);
});
test('drag comparisons are chronological in either direction and use exact decimals',()=>{
 const points=[point('2026-01-01','9007199254740992.01'),point('2026-01-02','9007199254740992.03')];
 const forward=comparePoints(points,0,1),reverse=comparePoints(points,1,0);assert.deepEqual(forward,reverse);assert.ok(forward?.available);assert.equal(forward.difference,'0.02');
 const loss=comparePoints([point('2026-01-01','120'),point('2026-01-02','90')],0,1);assert.ok(loss?.available);assert.equal(loss.difference,'-30');assert.equal(loss.percent,'-25.00');
});
test('displayed totals compare across account coverage changes; zero and absent values stay distinct',()=>{
 const zero=comparePoints([point('2026-01-01','0'),point('2026-01-02','10')],0,1);assert.ok(zero?.available);assert.equal(zero.difference,'10');assert.equal(zero.percent,null);
 assert.equal(comparePoints([point('2026-01-01',null),point('2026-01-02','10')],0,1)?.available,false);
 const mixed=[{...point('2026-01-01','5','a',1),estimatedFx:true},point('2026-01-02','10','a,b')];
 const changed=comparePoints(mixed,0,1);assert.ok(changed?.available);assert.equal(changed.difference,'5');assert.equal(changed.percent,'100.00');assert.equal(changed.coverageChanged,true);assert.equal(changed.partial,true);
 assert.deepEqual(comparePoints(mixed,1,0),changed);
 const partial=comparePoints([point('2026-01-01','5','a',1),point('2026-01-02','10','a',1)],0,1);assert.ok(partial?.available);assert.equal(partial.partial,true);assert.equal(partial.percent,'100.00');
 assert.equal(partial.coverageChanged,false);
});
test('unchanged data generates no database writes, and settings/balance edits touch one row',()=>{
 const dir=mkdtempSync(join(tmpdir(),'incremental-write-'));try{
 const db=openDb(join(dir,'db.sqlite'));const d=read(db);write(db,d);const changes=()=>Number((db.prepare('SELECT total_changes() AS n').get() as {n:number}).n);
 let before=changes();write(db,d);assert.equal(changes()-before,0);
 d.settings.reportingCurrency='USD';before=changes();write(db,d);assert.equal(changes()-before,1);
 d.entries=[{id:'e',accountId:d.accounts[0].id,amount:'100',date:'2026-01-01',notes:'',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',rateId:null,sequence:1}];before=changes();write(db,d);assert.equal(changes()-before,1);
 d.entries[0].amount='200';before=changes();write(db,d);assert.equal(changes()-before,1);assert.equal(read(db).entries[0].amount,'200');
 before=changes();write(db,{...d,entries:[]});assert.equal(changes()-before,1);db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('restoring deleted records preserves exact exported ordering',()=>{
 const dir=mkdtempSync(join(tmpdir(),'restore-order-'));try{
 const db=openDb(join(dir,'db.sqlite'));const d=read(db);d.entries=[1,2,3].map(n=>({id:`e${n}`,accountId:d.accounts[0].id,amount:String(n*100),date:'2026-01-01',notes:'',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',rateId:null,sequence:n}));write(db,d);const backup=read(db);
 write(db,{...d,entries:d.entries.slice(1)});write(db,backup);assert.deepEqual(read(db),backup);
 const reordered={...backup,accounts:[...backup.accounts].reverse(),entries:[...backup.entries].reverse()};write(db,reordered);assert.deepEqual(read(db),reordered);db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
