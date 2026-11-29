// Isolated server only: WEALTH_DB=.runtime/date-picker-regression.sqlite npm start -- --port 3198
import {chromium,webkit,expect} from '@playwright/test';

const base='http://127.0.0.1:3198';
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await engine.launch();
 const api=await browser.newContext();
 const initial=(await (await api.request.get(base+'/api/data')).json()).data;
 try{
  for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:720},isMobile:mobile,hasTouch:mobile});
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base);
   await page.getByRole('button',{name:'Update balance',exact:true}).click();
   const dialog=page.getByRole('dialog');
   const date=dialog.locator('input[name="date"]');
   const trigger=dialog.getByRole('button',{name:/Effective date/});
   const calendar=dialog.getByRole('group',{name:'Choose effective date'});
   await dialog.getByLabel('Total balance').fill('12345');
   await trigger.click();
   // selectOption alone does not focus native selects and misses the Safari bug.
   await dialog.getByLabel('Calendar month').focus();
   await dialog.getByLabel('Calendar month').selectOption('7');
   await dialog.getByLabel('Calendar year').focus();
   await dialog.getByLabel('Calendar year').selectOption('2026');
   const day=dialog.getByRole('button',{name:'July 11, 2026',exact:true});
   if(mobile)await day.tap();else await day.click();
   await expect(date).toHaveValue('2026-07-11');
   await expect(trigger).toContainText('July 11, 2026');
   await expect(dialog.locator('.date-today')).toHaveCount(0);
   await expect(calendar).toBeHidden();
   await trigger.click();
   await expect(day).toHaveAttribute('aria-pressed','true');
   await day.focus();await day.press('ArrowRight');
   await expect(dialog.getByRole('button',{name:'July 12, 2026',exact:true})).toBeFocused();
   await page.keyboard.press('Enter');
   await expect(date).toHaveValue('2026-07-12');
   await trigger.click();await day.click();
   await trigger.click();await dialog.getByLabel('Total balance').click();
   await expect(calendar).toBeHidden();await expect(date).toHaveValue('2026-07-11');
   await trigger.click();await page.keyboard.press('Escape');
   await expect(calendar).toBeHidden();await expect(dialog).toBeVisible();
   await trigger.click();await dialog.getByRole('button',{name:'Yesterday',exact:true}).focus();
   await page.keyboard.press('Tab');
   await expect(calendar).toBeHidden();
   // A normal background reload must not reset an in-progress form date.
   const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/data')&&r.request().method()==='GET');
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await refreshed;
   await expect(date).toHaveValue('2026-07-11');
   const marker=`Date regression ${name} ${mobile?'touch':'mouse'}`;
   await dialog.getByRole('button',{name:'Add a note',exact:true}).click();
   await dialog.getByLabel('Notes (optional)',{exact:true}).fill(marker);
   const saved=page.waitForResponse(r=>r.url().endsWith('/api/data')&&r.request().method()==='POST');
   await dialog.getByRole('button',{name:'Save balance',exact:true}).click();
   const response=await saved;expect(response.ok()).toBe(true);
   expect((await response.json()).data.entries.find(e=>e.notes===marker).date).toBe('2026-07-11');
   await expect(dialog).toBeHidden();await page.reload();
   await page.getByRole('navigation').getByRole('button',{name:'History',exact:true}).click();
   await page.locator('tbody tr').filter({hasText:marker}).getByRole('button',{name:'Edit',exact:true}).click();
   await expect(date).toHaveValue('2026-07-11');await expect(trigger).toContainText('July 11, 2026');
   expect(errors).toEqual([]);
   await context.close();
   console.log(`PASS: ${name} ${mobile?'touch':'mouse'} July 11 selection, keyboard, dismissal, refresh, save, reload and edit.`);
  }
 }finally{
  const restored=await api.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:initial}});
  await browser.close();
  expect(restored.ok()).toBe(true);
 }
}
