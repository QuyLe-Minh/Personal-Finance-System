import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ExcelJS from 'exceljs';
import {emptySpendingSheet,spendingAmount,spendingTotals,spendingCsv,spendingSheetSchema,spendingCategories,SpendingSheet} from '../lib/spending';
import {spendingXlsx} from '../lib/spending-export';
import {openDb,read,write} from '../lib/db';
import {validateDataset} from '../lib/model';

const sheet=():SpendingSheet=>({year:2026,currency:'USD',revision:1,rows:[{id:'rent',category:'Housing',detail:'Rent',note:'Monthly rent',amounts:['110.00','60.00',...Array(10).fill(null)]},{id:'misc',category:'Misc',detail:'=1+1',note:'Comma, "quote"\nand a new line',amounts:['0.30',null,...Array(10).fill(null)]}]});
test('spending cells add exact decimals, reuse results, and reject unsafe/invalid expressions',()=>{
 assert.equal(spendingAmount('50 + 60','USD'),'110.00');assert.equal(spendingAmount('110.00 + 5','USD'),'115.00');
 assert.equal(spendingAmount('0.1 + 0.2','USD'),'0.30');assert.equal(spendingAmount('1,000 + 20','VND'),'1020');
 for(const value of ['50 +','-2','2 * 3','1e4','alert(1)','1,00','0.001','999999999999999 + 1'])assert.throws(()=>spendingAmount(value,'USD'));
 assert.throws(()=>spendingAmount('0.1','KRW'));assert.equal(spendingAmount('0','KRW'),'0');
});
test('monthly and yearly totals stay aligned across blank months and added category rows',()=>{
 const s=sheet();let total=spendingTotals(s.rows);assert.equal(total.monthly.length,12);assert.equal(total.monthly[0],'110.3');assert.equal(total.monthly[1],'60');assert.equal(total.year,'170.3');
 s.rows.push({id:'more',category:'Misc',detail:'Extra',note:'',amounts:[null,'5.00',...Array(10).fill(null)]});total=spendingTotals(s.rows);
 assert.equal(total.monthly[0],'110.3');assert.equal(total.monthly[1],'65');assert.equal(total.year,'175.3');
});
test('new spending years use fixed KRW',()=>{
 assert.deepEqual(emptySpendingSheet(2026),{year:2026,currency:'KRW',revision:0,rows:[]});
});
test('spending update timestamps survive database reopen and backup restore without inventing legacy dates',()=>{
 const stamped={...sheet(),updatedAt:'2026-01-01T16:30:00.000Z'};
 assert.throws(()=>spendingSheetSchema.parse({...stamped,updatedAt:'not a date'}));
 const dir=mkdtempSync(join(tmpdir(),'finance-spending-updated-'));
 try{
  const path=join(dir,'wealth.sqlite');let db=openDb(path);const initial=read(db);
  const legacy={...sheet(),year:2025};
  write(db,{...initial,spending:[stamped,legacy]});db.close();db=openDb(path);
  const backup=JSON.parse(JSON.stringify(read(db)));
  assert.deepEqual(backup.spending,[stamped,legacy]);
  write(db,{...initial,spending:[]});write(db,validateDataset(backup));
  assert.deepEqual(read(db).spending,[stamped,legacy]);db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('spending validation rejects duplicate rows, invalid years and fractional whole-currency amounts',()=>{
 const s=sheet();assert.throws(()=>spendingSheetSchema.parse({...s,rows:[...s.rows,s.rows[0]]}));
 assert.throws(()=>spendingSheetSchema.parse({...s,year:1800}));assert.throws(()=>spendingSheetSchema.parse({...s,currency:'KRW'}));
 assert.throws(()=>spendingSheetSchema.parse({...s,rows:[{...s.rows[0],amounts:['50 + 60',...Array(11).fill(null)]}]}));
});
test('cell notes validate independently and survive save, reopen, backup and older imports',()=>{
 const s=sheet();s.rows[0].cellNotes=['January note','February note',...Array(10).fill('')];
 s.rows[1].cellNotes=['', 'Note retained on a blank amount',...Array(10).fill('')];
 assert.deepEqual(spendingSheetSchema.parse(s),s);
 assert.throws(()=>spendingSheetSchema.parse({...s,rows:[{...s.rows[0],cellNotes:['too few']}]}));
 assert.throws(()=>spendingSheetSchema.parse({...s,rows:[{...s.rows[0],cellNotes:['x'.repeat(1001),...Array(11).fill('')]}]}));
 const dir=mkdtempSync(join(tmpdir(),'finance-cell-notes-'));
 try{
  const path=join(dir,'wealth.sqlite');let db=openDb(path);const initial=read(db);
  write(db,{...initial,spending:[s]});db.close();db=openDb(path);
  const backup=JSON.parse(JSON.stringify(read(db)));assert.equal(backup.version,3);assert.deepEqual(backup.spending,[s]);
  write(db,{...initial,spending:[]});write(db,validateDataset(backup));assert.deepEqual(read(db).spending,[s]);db.close();
  const old=validateDataset({...initial,version:2,spending:[sheet()]});assert.equal(old.version,3);assert.deepEqual(old.spending,[sheet()]);
  assert.equal(old.spending[0].rows[0].note,'Monthly rent');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('migration 3 preserves an existing database and spending survives backup/reopen/restore',()=>{
 const dir=mkdtempSync(join(tmpdir(),'finance-spending-'));try{
  const path=join(dir,'wealth.sqlite');let db=openDb(path);const initial=read(db);
  db.exec('DROP TABLE spending; DELETE FROM migrations WHERE version>=3');db.close();
  db=openDb(path);assert.deepEqual(read(db),initial);
  const d=read(db);d.spending=[sheet(),{...sheet(),year:2025,rows:[]}];write(db,d);db.close();db=openDb(path);assert.deepEqual(read(db),d);
  const backup=JSON.parse(JSON.stringify(read(db)));write(db,{...d,spending:[]});write(db,backup);assert.deepEqual(read(db),d);
  assert.throws(()=>write(db,{...d,spending:[sheet(),sheet()]}));assert.deepEqual(read(db),d);db.close();
  // A version-1 backup upgrades to version 3 with empty spending, not lost balances.
  const {spending,...old}=initial;const migrated=validateDataset({...old,version:1});assert.equal(migrated.version,3);assert.deepEqual(migrated.spending,[]);assert.deepEqual(migrated.accounts,initial.accounts);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('migration 4 and older backups preserve all rows while regrouping removed categories',()=>{
 assert.deepEqual(spendingCategories,['Housing','Utilities','Transportation','F&B','Family Support','Misc']);
 const dir=mkdtempSync(join(tmpdir(),'finance-categories-'));
 try{
  const path=join(dir,'wealth.sqlite');let db=openDb(path);const initial=read(db);
  const legacy={...sheet(),rows:['Phone+Internet','Food','Coffee','F&B'].map((category,i)=>({...sheet().rows[0],id:`row-${i}`,category,detail:category,note:`Note ${i}`}))};
  db.prepare('INSERT INTO spending(year,json,position) VALUES (?,?,?)').run(legacy.year,JSON.stringify(legacy),0);
  db.exec('DELETE FROM migrations WHERE version=4');db.close();db=openDb(path);
  const migrated=read(db);const expectedRows=legacy.rows.map((row,i)=>({...row,category:i===0?'Utilities':'F&B'}));
  assert.deepEqual(migrated,{...initial,spending:[{...legacy,revision:2,rows:expectedRows}]});
  assert.deepEqual(spendingTotals(migrated.spending[0].rows),spendingTotals(legacy.rows as SpendingSheet['rows']));
  db.close();db=openDb(path);assert.deepEqual(read(db),migrated);db.close();
  const restored=validateDataset({...initial,spending:[legacy]});
  assert.deepEqual(restored.spending[0],{...legacy,rows:expectedRows});
  const csv=spendingCsv(restored.spending[0]);
  assert.match(csv,/"Utilities","Phone\+Internet"/);assert.match(csv,/"F&B","Food"/);assert.match(csv,/"F&B","Coffee"/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('CSV exports months, exact totals, escaped notes and safe text cells',()=>{
 const csv=spendingCsv(sheet());assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/"Jan","Feb"/);assert.match(csv,/"'=1\+1"/);assert.match(csv,/"Comma, ""quote""\nand a new line"/);assert.match(csv,/"Total","","","110.3","60"/);
});
test('XLSX is a readable workbook with numeric amounts, frozen labels and total row',async()=>{
 const bytes=await spendingXlsx(sheet());const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(bytes) as never);
 const ws=book.getWorksheet('2026')!;assert.ok(ws);assert.equal(ws.getCell('A1').value,'Spending 2026 · USD');assert.equal(ws.getCell('D2').value,'Jan');assert.equal(ws.getCell('D3').value,110);
 assert.equal(ws.lastRow!.getCell(1).value,'Total');assert.equal(ws.lastRow!.getCell(4).value,110.3);assert.equal(ws.lastRow!.getCell(16).value,170.3);
 assert.equal(ws.views[0].state,'frozen');assert.equal(ws.getRows(1,ws.rowCount)!.find(row=>row.getCell(2).value==='=1+1')?.getCell(1).value,'Misc');
});
test('cell notes export as safe monthly CSV columns and Excel cell comments without changing amounts',async()=>{
 const s=sheet();s.rows[0].cellNotes=['=SUM(A1:A2)','February, "note"\nsecond line',...Array(10).fill('')];
 s.rows[1].cellNotes=['','Blank amount note',...Array(10).fill('')];
 const csv=spendingCsv(s);assert.match(csv,/"Jan note","Feb note"/);assert.match(csv,/"'=SUM\(A1:A2\)"/);assert.match(csv,/"February, ""note""\nsecond line"/);
 const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(await spendingXlsx(s)) as never);const ws=book.getWorksheet('2026')!;
 assert.equal(ws.getCell('D3').value,110);assert.equal(ws.getCell('E3').value,60);
 const noteText=(cell:ExcelJS.Cell)=>typeof cell.note==='string'?cell.note:cell.note?.texts?.map(text=>text.text).join('');
 assert.equal(noteText(ws.getCell('D3')),'=SUM(A1:A2)');assert.equal(noteText(ws.getCell('E3')),'February, "note"\nsecond line');
 const misc=ws.getRows(1,ws.rowCount)!.find(row=>row.getCell(2).value==='=1+1')!;
 assert.equal(misc.getCell(5).value,null);assert.equal(noteText(misc.getCell(5)),'Blank amount note');
 assert.equal(ws.lastRow!.getCell(16).value,170.3);
});
