import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Dataset, validateDataset, settingsSchema } from './model';
import { migrateSpendingCategory } from './spending';
export function openDb(path=process.env.WEALTH_DB??resolve('data/wealth.sqlite')){mkdirSync(dirname(path),{recursive:true});const db=new Database(path);db.pragma('journal_mode = WAL');db.pragma('foreign_keys = ON');db.exec(`CREATE TABLE IF NOT EXISTS migrations(version INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS rates(id TEXT PRIMARY KEY,json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,rate_id TEXT REFERENCES rates(id),json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),json TEXT NOT NULL);`);
if(!db.prepare('SELECT 1 FROM migrations WHERE version=1').get())db.transaction(()=>{const accounts=[['Vietnam Bank','Vietnam','Cash','VND'],['Vietnam Investment Fund','Vietnam','Investment fund','VND'],['Vietnam Brokerage','Vietnam','Brokerage','VND'],['Korea Bank','South Korea','Cash','KRW'],['US Brokerage','United States','Brokerage','USD']];for(const [name,country,type,currency]of accounts){const a={id:randomUUID(),name,country,type,currency,archived:false};db.prepare('INSERT INTO accounts VALUES (?,?)').run(a.id,JSON.stringify(a));}db.prepare('INSERT INTO settings VALUES (1,?)').run(JSON.stringify({theme:'light',manualRateId:null}));db.prepare('INSERT INTO migrations VALUES (1)').run();})();
if(!db.prepare('SELECT 1 FROM migrations WHERE version=2').get())db.transaction(()=>{
 for(const table of ['accounts','rates','entries']){db.exec(`ALTER TABLE ${table} ADD COLUMN position INTEGER NOT NULL DEFAULT 0`);const rows=db.prepare(`SELECT id FROM ${table} ORDER BY rowid`).all() as {id:string}[];rows.forEach((row,index)=>db.prepare(`UPDATE ${table} SET position=? WHERE id=?`).run(index,row.id));}
 db.prepare('INSERT INTO migrations VALUES (2)').run();
})();
if(!db.prepare('SELECT 1 FROM migrations WHERE version=3').get())db.transaction(()=>{
 db.exec('CREATE TABLE spending(year INTEGER PRIMARY KEY,json TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0)');
 db.prepare('INSERT INTO migrations VALUES (3)').run();
})();
if(!db.prepare('SELECT 1 FROM migrations WHERE version=4').get())db.transaction(()=>{
 const sheets=db.prepare('SELECT year,json FROM spending').all() as {year:number;json:string}[];
 for(const stored of sheets){
  const sheet=JSON.parse(stored.json);
  let changed=false;
  const rows=sheet.rows.map((row:{category:string})=>{
   const category=migrateSpendingCategory(row.category);
   if(category!==row.category)changed=true;
   return {...row,category};
  });
  if(changed)db.prepare('UPDATE spending SET json=? WHERE year=?').run(JSON.stringify({...sheet,rows,revision:sheet.revision+1}),stored.year);
 }
 db.prepare('INSERT INTO migrations VALUES (4)').run();
})();return db;}
export function read(db:Database.Database):Dataset{const rows=(table:string)=> (db.prepare(`SELECT json FROM ${table}${table==='settings'?'':table==='spending'?' ORDER BY position, year':' ORDER BY position, id'}`).all() as {json:string}[]).map(r=>JSON.parse(r.json));return {version:3,spending:rows('spending'),accounts:rows('accounts'),entries:rows('entries'),rates:rows('rates'),settings:settingsSchema.parse(rows('settings')[0])};}
export function write(db:Database.Database,input:Dataset){
 const d=validateDataset(input);
 db.transaction(()=>{
  const old=(table:string)=>new Map((db.prepare(`SELECT id,json,position FROM ${table}`).all() as {id:string;json:string;position:number}[]).map(r=>[r.id,r]));
  const accounts=old('accounts'),rates=old('rates'),entries=old('entries');
  for(const [position,a] of d.accounts.entries()){const json=JSON.stringify(a),old=accounts.get(a.id);if(old?.json!==json||old.position!==position)db.prepare('INSERT INTO accounts(id,json,position) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json,position=excluded.position').run(a.id,json,position);accounts.delete(a.id);}
  for(const [position,r] of d.rates.entries()){const json=JSON.stringify(r),old=rates.get(r.id);if(old?.json!==json||old.position!==position)db.prepare('INSERT INTO rates(id,json,position) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json,position=excluded.position').run(r.id,json,position);rates.delete(r.id);}
  for(const [position,e] of d.entries.entries()){const json=JSON.stringify(e),old=entries.get(e.id);if(old?.json!==json||old.position!==position)db.prepare('INSERT INTO entries(id,account_id,rate_id,json,position) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id,rate_id=excluded.rate_id,json=excluded.json,position=excluded.position').run(e.id,e.accountId,e.rateId,json,position);entries.delete(e.id);}
  for(const id of entries.keys())db.prepare('DELETE FROM entries WHERE id=?').run(id);
  for(const id of accounts.keys())db.prepare('DELETE FROM accounts WHERE id=?').run(id);
  for(const id of rates.keys())db.prepare('DELETE FROM rates WHERE id=?').run(id);
  const oldSheets=new Map((db.prepare('SELECT year,json,position FROM spending').all() as {year:number;json:string;position:number}[]).map(s=>[s.year,s]));
  for(const [position,sheet] of d.spending.entries()){const json=JSON.stringify(sheet),old=oldSheets.get(sheet.year);if(old?.json!==json||old.position!==position)db.prepare('INSERT INTO spending(year,json,position) VALUES (?,?,?) ON CONFLICT(year) DO UPDATE SET json=excluded.json,position=excluded.position').run(sheet.year,json,position);oldSheets.delete(sheet.year);}
  for(const year of oldSheets.keys())db.prepare('DELETE FROM spending WHERE year=?').run(year);
  const settings=JSON.stringify(d.settings);
  const existing=db.prepare('SELECT json FROM settings WHERE id=1').get() as {json:string}|undefined;
  if(existing?.json!==settings)db.prepare('INSERT INTO settings VALUES (1,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json').run(settings);
 })();
}
let instance:Database.Database;export const database=()=>instance??=openDb();

// Keep one record per identical provider update; preserve IDs linked by old entries.
export function saveApiRate(db:Database.Database,rate:import('./model').Rate){
 return db.transaction(()=>{
  const previous=(db.prepare('SELECT json FROM rates').all() as {json:string}[]).map(row=>JSON.parse(row.json) as import('./model').Rate).find(r=>r.source===rate.source&&r.date===rate.date&&r.updatedAt===rate.updatedAt&&r.usd===rate.usd&&r.vnd===rate.vnd&&JSON.stringify(r.quotes)===JSON.stringify(rate.quotes));
  if(previous){const updated={...previous,fetchedAt:rate.fetchedAt,nextUpdateAt:rate.nextUpdateAt};db.prepare('UPDATE rates SET json=? WHERE id=?').run(JSON.stringify(updated),previous.id);return updated;}
  db.prepare('INSERT INTO rates(id,json,position) VALUES (?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM rates))').run(rate.id,JSON.stringify(rate));return rate;
 })();
}
