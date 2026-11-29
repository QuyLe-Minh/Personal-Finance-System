import Decimal from 'decimal.js';
import {z} from 'zod';
import {currencies,currencyDecimals} from './currencies';
Decimal.set({precision:40,rounding:Decimal.ROUND_HALF_UP});

export const spendingCategories=['Housing','Utilities','Transportation','F&B','Family Support','Misc'] as const;
// Keep saved sheets and older backups usable without discarding any detail rows.
export function migrateSpendingCategory(category:unknown){
 return category==='Phone+Internet'?'Utilities':category==='Food'||category==='Coffee'?'F&B':category;
}
export const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const spendingYearSchema=z.number().int().min(1900).max(2200);
const spendingRowSchema=z.object({
 id:z.string().min(1).max(100),category:z.preprocess(migrateSpendingCategory,z.enum(spendingCategories)),
 detail:z.string().trim().max(100),note:z.string().max(1000),
 amounts:z.array(z.string().regex(/^\d{1,15}(\.\d{1,4})?$/).nullable()).length(12),
 cellNotes:z.array(z.string().max(1000)).length(12).optional(),
});
export const spendingSheetSchema=z.object({
 year:spendingYearSchema,currency:z.string().refine(c=>currencies.includes(c),'Choose a supported currency'),
 revision:z.number().int().nonnegative(),rows:z.array(spendingRowSchema).max(1000),
 updatedAt:z.string().datetime().optional(),
}).superRefine((sheet,ctx)=>{
 if(new Set(sheet.rows.map(r=>r.id)).size!==sheet.rows.length)ctx.addIssue({code:'custom',message:'Duplicate spending row IDs'});
 if(!currencies.includes(sheet.currency))return;
 sheet.rows.forEach((row,i)=>row.amounts.forEach((amount,m)=>{
  if(amount!==null&&/^\d+(\.\d+)?$/.test(amount)&&new Decimal(amount).decimalPlaces()>currencyDecimals(sheet.currency))
   ctx.addIssue({code:'custom',path:['rows',i,'amounts',m],message:`${sheet.currency} supports ${currencyDecimals(sheet.currency)} decimal places`});
 }));
});
export type SpendingSheet=z.infer<typeof spendingSheetSchema>;
export type SpendingRow=SpendingSheet['rows'][number];
export const emptySpendingSheet=(year:number):SpendingSheet=>({year,currency:'KRW',revision:0,rows:[]});
export function spendingAmount(expression:string,currency:string){
 if(expression.length>1000)throw Error('This calculation is too long');
 const terms=expression.split('+').map(s=>s.trim());
 let total=new Decimal(0);
 for(const term of terms){
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?$/.test(term))throw Error('Enter an amount or addition, such as 50 + 60');
  const value=new Decimal(term.replaceAll(',',''));
  if(value.decimalPlaces()>currencyDecimals(currency))throw Error(`${currency} supports ${currencyDecimals(currency)} decimal places`);
  total=total.add(value);
 }
 if(total.gte('1000000000000000'))throw Error('Amount must be below 1,000,000,000,000,000');
 return total.toFixed(currencyDecimals(currency));
}
export function spendingTotals(rows:SpendingRow[]){
 const monthly=months.map((_,m)=>rows.reduce((sum,row)=>sum.add(row.amounts[m]??0),new Decimal(0)).toString());
 return {monthly,year:monthly.reduce((sum,n)=>sum.add(n),new Decimal(0)).toString()};
}
export function normalizeSpendingSheet(input:unknown){
 const sheet=spendingSheetSchema.parse(input);
 return {...sheet,rows:sheet.rows.map(row=>({...row,amounts:row.amounts.map(a=>a===null?null:new Decimal(a).toFixed(currencyDecimals(sheet.currency)))}))};
}
export function spendingExportRows(sheet:SpendingSheet,includeCellNotes=false){
 const rows:(string|null)[][]=[['Category','Detailed category','Note',...months,'Year total',...(includeCellNotes?months.map(m=>`${m} note`):[])]];
 const blankNotes=includeCellNotes?Array(12).fill(''):[];
 for(const category of spendingCategories){
  const items=sheet.rows.filter(r=>r.category===category);
  for(const item of items)rows.push([category,item.detail,item.note,...item.amounts,spendingTotals([item]).year,...(includeCellNotes?item.cellNotes??blankNotes:[])]);
  const totals=spendingTotals(items);rows.push([category,'Subtotal','',...totals.monthly,totals.year,...blankNotes]);
 }
 const total=spendingTotals(sheet.rows);rows.push(['Total','','',...total.monthly,total.year,...blankNotes]);
 return rows;
}
export function spendingCsv(sheet:SpendingSheet){
 const escape=(value:string|null)=>'"'+((value??'').match(/^[\s]*[=+@\-\t\r]/)?"'":"")+(value??'').replaceAll('"','""')+'"';
 return '\uFEFF'+[[`Spending ${sheet.year}`,`Currency: ${sheet.currency}`],...spendingExportRows(sheet,true)].map(row=>row.map(escape).join(',')).join('\r\n');
}
