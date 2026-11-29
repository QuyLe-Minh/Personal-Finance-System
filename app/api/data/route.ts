import {NextRequest,NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {database,read,write} from '@/lib/db';
import {accountSchema,amountInput,currentRate,dateSchema,rateSchema,today,validateDataset,currencySchema} from '@/lib/model';
import {updateFx} from '@/lib/fx-server';
import {normalizeSpendingSheet,spendingCsv,spendingYearSchema} from '@/lib/spending';
export const runtime='nodejs';export const dynamic='force-dynamic';
function guard(req:NextRequest){const host=req.headers.get('host')??'';if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))throw Error('Local access only');const origin=req.headers.get('origin');if(origin&&new URL(origin).host!==host)throw Error('Cross-origin requests are not allowed');}
export async function GET(req:NextRequest){try{guard(req);
const format=req.nextUrl.searchParams.get('export');
if(format==='spending-csv'||format==='spending-xlsx'){
 const year=spendingYearSchema.parse(Number(req.nextUrl.searchParams.get('year')));
 const sheet=read(database()).spending.find(s=>s.year===year);if(!sheet)throw Error('Save this spending year before exporting');
 const xlsx=format==='spending-xlsx';
 const content=xlsx?await (await import('@/lib/spending-export')).spendingXlsx(sheet):spendingCsv(sheet);
 return new NextResponse(content,{headers:{'Content-Type':xlsx?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv;charset=utf-8','Content-Disposition':`attachment; filename="spending-${year}.${xlsx?'xlsx':'csv'}"`,'Cache-Control':'no-store'}});
}
const warning=await updateFx();const d=read(database());if(req.nextUrl.searchParams.get('export')==='json')return new NextResponse(JSON.stringify(d,null,2),{headers:{'Content-Type':'application/json','Content-Disposition':'attachment; filename="wealth-backup.json"','Cache-Control':'no-store'}});if(req.nextUrl.searchParams.get('export')==='csv'){const quote=(v:string)=>'"'+(/^[=+@\-\t\r]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';const csv=[['Account','Currency','Date','Balance','Notes','Recorded at','FX snapshot ID'],...d.entries.map(e=>{const a=d.accounts.find(a=>a.id===e.accountId)!;return [a.name,a.currency,e.date,e.amount,e.notes,e.updatedAt,e.rateId??''];})].map(row=>row.map(quote).join(',')).join('\r\n');return new NextResponse(csv,{headers:{'Content-Type':'text/csv;charset=utf-8','Content-Disposition':'attachment; filename="wealth-history.csv"'}});}return NextResponse.json({data:d,warning},{headers:{'Cache-Control':'no-store'}});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Request failed'},{status:400});}}
export async function POST(req:NextRequest){try{guard(req);if(!req.headers.get('content-type')?.includes('application/json'))throw Error('JSON required');const raw=await req.text();if(raw.length>10000000)throw Error('Backup exceeds 10 MB limit');const body=JSON.parse(raw);if(body.action==='refresh'){const warning=await updateFx(true);return NextResponse.json({data:read(database()),warning});}const warning=body.action==='entry'?await updateFx():undefined;const db=database();const result=db.transaction(()=>{let d=read(db);const now=new Date().toISOString();switch(body.action){
case 'spending':{
 const sheet=normalizeSpendingSheet(body.sheet);const old=d.spending.find(s=>s.year===sheet.year);
 if(sheet.revision!==(old?.revision??0))throw Error('This year changed in another window. Reload the latest sheet before saving.');
 if(sheet.currency!==(old?.currency??'KRW'))throw Error('Spending currency is fixed; new sheets use KRW');
 const saved={...sheet,revision:(old?.revision??0)+1,updatedAt:now};d.spending=old?d.spending.map(s=>s.year===sheet.year?saved:s):[...d.spending,saved];break;
}
case 'account':{const old=d.accounts.find(x=>x.id===body.account.id);const a=accountSchema.parse({...old,...body.account,id:body.account.id||randomUUID()});if(old&&old.currency!==a.currency&&d.entries.some(e=>e.accountId===a.id))throw Error('Currency cannot change once balance history exists');d.accounts=old?d.accounts.map(x=>x.id===a.id?a:x):d.accounts.concat(a);break;}
case 'removeAccount':if(!d.accounts.some(a=>a.id===body.id))throw Error('Account not found');d.accounts=d.accounts.filter(a=>a.id!==body.id);d.entries=d.entries.filter(e=>e.accountId!==body.id);break;
case 'entry':{const a=d.accounts.find(a=>a.id===body.accountId);if(!a||a.archived)throw Error('Active account not found');const old=d.entries.find(e=>e.id===body.id);if(body.id&&!old)throw Error('Entry not found');if(old&&old.accountId!==a.id)throw Error('Account mismatch');const amount=amountInput(body.amount,a.currency);const date=dateSchema.parse(body.date);const notes=typeof body.notes==='string'?body.notes:'';if(notes.length>2000)throw Error('Notes are too long');const e={id:old?.id??randomUUID(),accountId:a.id,amount,date,notes,createdAt:old?.createdAt??now,updatedAt:now,rateId:old?old.rateId:currentRate(d)?.id??null,sequence:Math.max(0,...d.entries.map(e=>e.sequence))+1};d.entries=old?d.entries.map(x=>x.id===e.id?e:x):d.entries.concat(e);break;}
case 'removeEntry':d.entries=d.entries.filter(e=>e.id!==body.id);break;
case 'settings':{if(body.reportingCurrency===undefined)throw Error('No setting provided');d.settings.reportingCurrency=currencySchema.parse(body.reportingCurrency);break;}
case 'manual':{const previous=d.rates.find(r=>r.id===d.settings.manualRateId);if(previous)previous.manualEndedAt=now;const rate=rateSchema.parse({id:randomUUID(),date:today(),fetchedAt:now,source:'Manual',usd:body.usd,vnd:body.vnd,quotes:body.quotes});d.rates.push(rate);d.settings.manualRateId=rate.id;break;}
case 'clearManual':{const previous=d.rates.find(r=>r.id===d.settings.manualRateId);if(previous)previous.manualEndedAt=now;d.settings.manualRateId=null;break;}
case 'import':if(body.confirm!=='REPLACE')throw Error('Explicit replacement confirmation required');d=validateDataset(body.data);break;
default:throw Error('Unknown action');}write(db,d);return read(db);})();return NextResponse.json({data:result,warning});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Request failed'},{status:400});}}
