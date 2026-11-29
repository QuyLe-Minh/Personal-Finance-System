// Isolated server/database only: writes synthetic records and restores its initial data.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.SPENDING_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const base='http://127.0.0.1:3206';
const initial=(await(await page.request.get(base+'/api/data')).json()).data;
const legacy={id:'legacy',category:'Misc',detail:'Travel',note:'Preserved old row note',amounts:['100','200',...Array(10).fill(null)]};
const fixture={...initial,spending:[{year:2026,currency:'KRW',revision:1,rows:[legacy]}]};
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const dialog=page.getByRole('dialog',{name:'Cell note',exact:true});
const text=dialog.getByRole('textbox',{name:'Cell note text',exact:true});
const amount=month=>page.getByRole('textbox',{name:`${month} Misc row 1 amount`,exact:true});
const note=(month,edit=false)=>page.getByRole('button',{name:`${edit?'Edit':'Add'} note for ${month} Misc row 1 amount`,exact:true});
async function openSheet(){await page.goto(base);await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();await page.getByLabel('Spending year',{exact:true}).fill('2026');await page.getByLabel('Spending year',{exact:true}).press('Enter');}
async function save(){await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.locator('.spending-summary')).toContainText('All changes saved');}
try{
 expect((await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:fixture}})).ok()).toBe(true);
 await openSheet();await expect(note('Jan')).toBeVisible();await expect(note('Mar')).toHaveCount(1);
 // Blank cells support note-only drafts, including reopening and editing before saving.
 await note('Apr').click();await text.fill('Planned trip');await text.press('Escape');
 await note('Apr',true).click();await expect(text).toHaveValue('Planned trip');await text.fill('Trip planning');await text.press('Escape');
 await expect(amount('Apr')).toHaveValue('');
 expect((await(await page.request.get(base+'/api/data')).json()).data.spending[0].rows[0].cellNotes).toBeUndefined();
 // Opening the note commits pending addition on blur without losing either value.
 await amount('Jan').fill('100 + 5');await note('Jan').click();await expect(dialog).toBeVisible();await expect(text).toBeFocused();
 await expect(dialog).toContainText('Jan 2026 · Misc · Travel');await text.fill('Train ticket\nPaid by card');
 await dialog.getByRole('button',{name:'Done',exact:true}).click();await expect(dialog).toHaveCount(0);
 await expect(amount('Jan')).toHaveValue('105');await expect(note('Jan',true)).toHaveClass(/has-note/);
 await note('Feb').click();await expect(text).toHaveValue('');await text.fill('Hotel');await text.press('Escape');await expect(dialog).toHaveCount(0);
 await note('Feb',true).click();await expect(text).toHaveValue('Hotel');await page.mouse.click(5,5);await expect(dialog).toHaveCount(0);
 await expect(page.getByTestId('spending-year-total')).toHaveText('₩305');await save();
 await openSheet();await note('Jan',true).click();await expect(text).toHaveValue('Train ticket\nPaid by card');await text.press('Escape');
 // A cleared amount retains its note and leaves the icon accessible.
 await page.getByRole('button',{name:'Clear Jan Misc row 1 amount',exact:true}).click();await expect(amount('Jan')).toHaveValue('');
 await note('Jan',true).click();await expect(text).toHaveValue('Train ticket\nPaid by card');await text.press('Escape');await save();
 await openSheet();await note('Jan',true).click();await expect(text).toHaveValue('Train ticket\nPaid by card');
 await dialog.getByRole('button',{name:'Clear note',exact:true}).click();await expect(text).toHaveValue('');await dialog.getByRole('button',{name:'Done',exact:true}).click();await expect(note('Jan',true)).toHaveCount(0);
 await amount('Jan').fill('105');await amount('Jan').press('Tab');await note('Jan').click();await text.fill('Updated train note');await text.press('Escape');
 // Zero is an entered amount and can have a note.
 await amount('Mar').fill('0');await amount('Mar').press('Tab');await note('Mar').click();await text.fill('No cost');await text.press('Escape');await save();
 const saved=(await(await page.request.get(base+'/api/data?export=json')).json());
 expect(saved.version).toBe(3);const row=saved.spending[0].rows[0];
 expect(row.note).toBe(legacy.note);expect(row.cellNotes).toEqual(['Updated train note','Hotel','No cost','Trip planning',...Array(8).fill('')]);
 expect(row.amounts).toEqual(['105','200','0',...Array(9).fill(null)]);
 expect((await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:saved}})).ok()).toBe(true);
 await openSheet();await expect(note('Feb',true)).toHaveClass(/has-note/);
 await page.setViewportSize({width:390,height:844});await note('Feb',true).click();await expect(text).toHaveValue('Hotel');
 await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'.runtime/spending-cell-note-mobile.png',animations:'disabled'});
 await text.fill('Hotel updated on mobile');await dialog.getByRole('button',{name:'Done',exact:true}).click();await save();
 await openSheet();await note('Feb',true).click();await expect(text).toHaveValue('Hotel updated on mobile');await text.press('Escape');
 expect(errors).toEqual([]);
 console.log('PASS: per-cell notes, pending addition, month isolation, focus/Escape/outside dismissal, clear amount/note, zero, save/reload/backup restore, legacy preservation and mobile.');
}finally{await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:initial}});await browser.close();}
