// Use an isolated database/server on port 3206. This test writes synthetic spending.
import {chromium,webkit,expect} from '@playwright/test';
import ExcelJS from 'exceljs';
import {readFile} from 'node:fs/promises';
const browser=await (process.env.SPENDING_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const base='http://127.0.0.1:3206';
const initial=(await (await page.request.get(base+'/api/data')).json()).data;
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const amount=(month,row)=>page.getByRole('textbox',{name:`${month} Misc row ${row} amount`,exact:true});
async function year(n){await page.getByLabel('Spending year',{exact:true}).fill(String(n));await page.getByLabel('Spending year',{exact:true}).press('Enter');}
async function save(){const button=page.getByRole('button',{name:'Save changes',exact:true});if(await button.isEnabled())await button.click();await expect(page.locator('.spending-summary')).toContainText('All changes saved');}
try{
 await page.goto(base);await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();
 expect(await page.getByRole('navigation').getByRole('button').allTextContents()).toEqual(['Dashboard','Spending','Accounts','History','Settings']);
 await year(2026);await expect(page.getByLabel('Spending currency',{exact:true})).toHaveText('KRW');
 await expect(page.locator('select[aria-label="Spending currency"]')).toHaveCount(0);
 await expect(page.locator('.spending-category')).toHaveCount(6);
 for(let n=1;n<=4;n++){await page.getByRole('button',{name:'Add Misc detail',exact:true}).click();await page.getByLabel(`Misc row ${n} detailed category`,{exact:true}).fill(`Item ${n}`);}
 await expect(page.getByPlaceholder('Add a note',{exact:true})).toHaveCount(0);
 await amount('Jan',1).fill('50 + 60');await amount('Jan',1).press('Enter');await expect(amount('Jan',1)).toHaveValue('110');
 await page.getByLabel('Misc row 1 detailed category',{exact:true}).click();await amount('Jan',1).click();await expect(amount('Jan',1)).toHaveValue('110');
 await amount('Jan',1).press('End');await amount('Jan',1).pressSequentially(' + 5');await amount('Jan',1).press('Enter');await expect(amount('Jan',1)).toHaveValue('115');
 await page.getByRole('button',{name:'Clear Jan Misc row 1 amount',exact:true}).click();await expect(amount('Jan',1)).toHaveValue('');
 await amount('Jan',1).fill('110');await amount('Jan',1).press('Tab');
 await amount('Jan',2).fill('20');await amount('Jan',2).press('Tab');
 await amount('Jan',3).fill('30');await amount('Jan',3).press('Tab');
 await amount('Feb',4).fill('40');await amount('Feb',4).press('Tab');
 await page.getByRole('button',{name:'Add Housing detail',exact:true}).click();
 await page.getByLabel('Housing row 1 detailed category',{exact:true}).fill('Rent');
 await page.getByLabel('Jan Housing row 1 amount',{exact:true}).fill('1000');await page.getByLabel('Feb Housing row 1 amount',{exact:true}).fill('1000');await page.getByLabel('Feb Housing row 1 amount',{exact:true}).press('Tab');
 await expect(page.getByTestId('spending-total-0')).toHaveText('₩1,160');await expect(page.getByTestId('spending-total-1')).toHaveText('₩1,040');await expect(page.getByTestId('spending-year-total')).toHaveText('₩2,200');
 const y=await page.locator('.spending-table tfoot td').evaluateAll(cells=>cells.map(c=>c.getBoundingClientRect().y));expect(new Set(y).size).toBe(1);
 await expect(page.getByRole('button',{name:'Excel',exact:true})).toBeDisabled();await save();
 // Simulate a previously saved note, which is now hidden in the editor.
 const legacy=(await(await page.request.get(base+'/api/data')).json()).data.spending.find(s=>s.year===2026);
 legacy.rows.find(r=>r.category==='Misc').note='Example note';
 expect((await page.request.post(base+'/api/data',{data:{action:'spending',sheet:legacy}})).ok()).toBe(true);
 await page.reload();await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();await year(2026);
 await expect(amount('Jan',1)).toHaveValue('110');await expect(page.getByLabel('Misc row 1 note',{exact:true})).toHaveCount(0);
 // Unsaved navigation is cancellable, and invalid arithmetic cannot be saved.
 await amount('Jan',1).fill('50 - 1');await amount('Jan',1).press('Tab');await expect(page.locator('.spending-workspace [role=alert]')).toContainText('Enter an amount or addition');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 const before=(await(await page.request.get(base+'/api/data')).json()).data.spending.find(s=>s.year===2026);expect(before.rows.find(r=>r.category==='Misc').amounts[0]).toBe('110');
 page.once('dialog',d=>d.dismiss());await page.getByRole('navigation').getByRole('button',{name:'Dashboard',exact:true}).click();await expect(page.getByLabel('Spending year',{exact:true})).toBeVisible();
 await amount('Jan',1).fill('110');await expect(amount('Jan',1)).toHaveValue('110');await amount('Jan',1).press('Tab');await expect(amount('Jan',1)).toHaveValue('110');await save();
 await page.getByLabel('Misc row 1 detailed category',{exact:true}).fill('Renamed item');await save();
 const preserved=(await(await page.request.get(base+'/api/data')).json()).data.spending.find(s=>s.year===2026);
 expect(preserved.rows.find(r=>r.category==='Misc').note).toBe('Example note');
 expect(preserved.rows).toEqual(legacy.rows.map(r=>r.id===preserved.rows.find(r=>r.category==='Misc').id?{...r,detail:'Renamed item'}:r));
 for(const format of ['CSV','Excel']){
  const download=page.waitForEvent('download');await page.getByRole('button',{name:format,exact:true}).click();
  const file=await download;expect(file.suggestedFilename()).toBe(`spending-2026.${format==='CSV'?'csv':'xlsx'}`);
  const path=`.runtime/${file.suggestedFilename()}`;await file.saveAs(path);
  if(format==='CSV'){const text=await readFile(path,'utf8');expect(text).toContain('"Jan","Feb"');expect(text).toContain('Example note');}
  else{const book=new ExcelJS.Workbook();await book.xlsx.readFile(path);const ws=book.getWorksheet('2026');expect(ws.lastRow.getCell(16).value).toBe(2200);expect(ws.getRows(1,ws.rowCount).some(row=>row.getCell(3).value==='Example note')).toBe(true);}
 }
 await year(2025);await expect(page.locator('.spending-detail')).toHaveCount(0);await page.getByRole('button',{name:'Add F&B detail',exact:true}).click();await page.getByLabel('Jan F&B row 1 amount',{exact:true}).fill('5');await page.getByLabel('Jan F&B row 1 amount',{exact:true}).press('Tab');await save();await year(2026);await expect(page.locator('.spending-detail')).toHaveCount(5);
 // Revision checks prevent another window's stale sheet overwriting saved data.
 const current=(await(await page.request.get(base+'/api/data')).json()).data;
 const stale=current.spending.find(s=>s.year===2026);
 expect(stale.currency).toBe('KRW');
 expect((await page.request.post(base+'/api/data',{data:{action:'spending',sheet:{...stale,currency:'USD'}}})).status()).toBe(400);
 expect((await page.request.post(base+'/api/data',{data:{action:'spending',sheet:{...stale,year:2024,revision:0,currency:'USD'}}})).status()).toBe(400);
 expect((await page.request.post(base+'/api/data',{data:{action:'spending',sheet:stale}})).ok()).toBe(true);
 expect((await page.request.post(base+'/api/data',{data:{action:'spending',sheet:stale}})).status()).toBe(400);
 const backup=await(await page.request.get(base+'/api/data?export=json')).json();expect(backup.version).toBe(3);expect(backup.spending).toHaveLength(2);expect(backup.spending.find(s=>s.year===2026).rows).toEqual(preserved.rows);expect(backup.entries).toEqual(initial.entries);
 expect((await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:backup}})).ok()).toBe(true);
 await page.screenshot({path:'.runtime/spending-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByLabel('Dec Misc row 1 amount',{exact:true}).scrollIntoViewIfNeeded();
 await page.locator('.spending-scroll').evaluate(el=>{el.scrollLeft=el.scrollWidth;});
 await expect(page.getByLabel('Dec Misc row 1 amount',{exact:true})).toBeInViewport();
 await page.screenshot({path:'.runtime/spending-mobile.png',fullPage:true});
 expect(errors).toEqual([]);
 console.log('PASS: yearly spending, aligned totals, addition/append/clear, validation, persistence, year switching, unsaved guard, CSV/XLSX, conflicts, backups, and mobile scrolling.');
}finally{await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:initial}});await browser.close();}
