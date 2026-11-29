// Isolated server/database only. Restores its initial data on exit.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.SPENDING_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1280,height:900},timezoneId:'America/New_York'});
const base='http://127.0.0.1:3206';
const initial=(await(await page.request.get(base+'/api/data')).json()).data;
const originalTime='2026-01-01T16:30:00.000Z';
const sheet={year:2026,currency:'KRW',revision:1,updatedAt:originalTime,rows:[{id:'test',category:'Housing',detail:'Rent',note:'',amounts:['100',...Array(11).fill(null)]}]};
const fixture={...initial,spending:[sheet,{year:2025,currency:'KRW',revision:1,rows:[]}]};
const updated=page.getByTestId('spending-last-updated');
const errors=[];page.on('pageerror',e=>errors.push(e.message));
async function year(value){await page.getByLabel('Spending year',{exact:true}).fill(String(value));await page.getByLabel('Spending year',{exact:true}).press('Enter');}
try{
 expect((await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:fixture}})).ok()).toBe(true);
 await page.goto(base);await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();await year(2026);
 await expect(updated).toHaveText(/^Last updated: 2 Jan 2026(?:,| at) 01:30 \(Seoul\)$/);
 await year(2025);await expect(updated).toHaveText('Last updated: Not recorded');
 await year(2024);await expect(updated).toHaveText('Last updated: Not saved yet');await year(2026);
 await page.getByLabel('Housing row 1 detailed category',{exact:true}).fill('Updated rent');
 await expect(page.locator('.spending-summary')).toContainText('Unsaved changes');
 await expect(updated.locator('time')).toHaveAttribute('datetime',originalTime);
 const before=Date.now();
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.locator('.spending-summary')).toContainText('All changes saved');
 await expect(page.getByRole('button',{name:'Save changes',exact:true})).toBeDisabled();
 const saved=(await(await page.request.get(base+'/api/data')).json()).data.spending.find(s=>s.year===2026);
 expect(Date.parse(saved.updatedAt)).toBeGreaterThanOrEqual(before);
 expect(saved.updatedAt).not.toBe(originalTime);
 await expect(updated.locator('time')).toHaveAttribute('datetime',saved.updatedAt);
 await page.reload();await expect(updated.locator('time')).toHaveAttribute('datetime',saved.updatedAt);
 // The server rejects stale saves without advancing the recorded update time.
 expect((await page.request.post(base+'/api/data',{data:{action:'spending',sheet}})).status()).toBe(400);
 const backup=(await(await page.request.get(base+'/api/data?export=json')).json());
 expect(backup.spending.find(s=>s.year===2026).updatedAt).toBe(saved.updatedAt);
 expect(backup.spending.find(s=>s.year===2025).updatedAt).toBeUndefined();
 // Note-only edits also advance the save timestamp.
 await page.getByRole('button',{name:'Add note for Jan Housing row 1 amount',exact:true}).click();
 await page.getByRole('textbox',{name:'Cell note text',exact:true}).fill('Note edit');
 await page.getByRole('button',{name:'Done',exact:true}).click();
 await expect(updated.locator('time')).toHaveAttribute('datetime',saved.updatedAt);
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.locator('.spending-summary')).toContainText('All changes saved');
 await expect(updated.locator('time')).not.toHaveAttribute('datetime',saved.updatedAt);
 await page.setViewportSize({width:390,height:844});await updated.scrollIntoViewIfNeeded();
 await expect(updated).toBeInViewport();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'.runtime/spending-last-updated-mobile.png'});
 expect(errors).toEqual([]);
 console.log('PASS: Seoul last-update display, legacy/new years, unsaved edits, server save time, reload/backup, failed saves, note edits and mobile layout.');
}finally{await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:initial}});await browser.close();}
