import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1050}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const base='http://127.0.0.1:3197';
const backup=await (await page.request.get(base+'/api/data')).json();
try{
 await page.goto(base);await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await page.getByRole('button',{name:'Update balance',exact:true}).click();
 await page.getByLabel('Total balance').fill('150,000,000');
 await page.getByRole('button',{name:'Save balance',exact:true}).click();
 await page.getByText('Balance saved permanently').waitFor();
 await page.reload();await page.getByText('150,000,000').first().waitFor();
 await page.getByRole('region',{name:/^Accounts/}).getByRole('button',{name:/Vietnam Bank/}).click();
 await page.getByRole('dialog').getByRole('button',{name:'Edit',exact:true}).click();
 await page.getByLabel('Total balance').fill('160,000,000');
 await page.getByRole('button',{name:'Save balance',exact:true}).click();
 await page.getByText('Balance saved permanently').waitFor();
 await expect(page.getByRole('button',{name:'Toggle color theme'})).toHaveCount(0);
 await page.emulateMedia({colorScheme:'dark'});
 await expect(page.locator('html')).toHaveCSS('color-scheme','light');
 await page.getByRole('button',{name:'Dismiss notification'}).click();
 await page.screenshot({animations:'disabled',path:'.runtime/desktop-light.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'.runtime/mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('heading',{name:'Backup & restore'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: desktop/mobile rendering, balance save/reload/edit, light appearance with dark OS preference, settings navigation, no JS errors.');
}finally{
 await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:backup.data}});
 await browser.close();
}
