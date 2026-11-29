// Synthetic browser-only data: no personal database is read or modified.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.SPENDING_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const categories=['Housing','Utilities','Transportation','F&B','Family Support','Misc'];
const rows=Array.from({length:120},(_,i)=>({id:`synthetic-${i}`,category:categories[Math.floor(i/20)],detail:`Item ${i}`,note:'Synthetic performance fixture',amounts:Array(12).fill('10.00')}));
const year=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()));
const data={version:3,accounts:[],entries:[],rates:[],settings:{theme:'light',manualRateId:null,reportingCurrency:'USD'},spending:[{year,currency:'USD',revision:1,rows}]};
let requests=0;
await page.route('**/api/data',route=>{requests++;return route.fulfill({json:{data,warning:null}});});
await page.addInitScript(()=>{
 window.confirm=()=>true;
 const Original=Intl.NumberFormat;
 window.formatterConstructions=0;
 Intl.NumberFormat=new Proxy(Original,{construct(target,args){window.formatterConstructions++;return Reflect.construct(target,args);}});
});
try{
 await page.goto('http://127.0.0.1:3206');
 await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();
 await expect(page.locator('.spending-detail')).toHaveCount(120);
 await expect(page.getByTestId('spending-year-total')).toHaveText('$14,400.00');
 await page.evaluate(()=>{window.confirm=()=>false;document.querySelector('[aria-label="Remove Housing row 1"]').click();});
 await expect(page.locator('.spending-detail')).toHaveCount(120);
 await page.evaluate(()=>{window.confirm=()=>true;});
 // Include the first dirty-state update, not just repeated deletes on an already dirty sheet.
 const results=[];
 for(let i=0;i<3;i++){
  const measurement=await page.evaluate(async()=>{
   const button=document.querySelector('[aria-label="Remove Housing row 1"]');
   const id=button.closest('tr').dataset.spendingRow;
   const start=performance.now();window.formatterConstructions=0;
   button.click();
   while(document.querySelector(`[data-spending-row="${id}"]`))await new Promise(requestAnimationFrame);
   await new Promise(requestAnimationFrame);
   return {paintMs:Math.round(performance.now()-start),formatters:window.formatterConstructions};
  });
  results.push(measurement);
 }
 await expect(page.locator('.spending-detail')).toHaveCount(117);
 await expect(page.getByTestId('spending-year-total')).toHaveText('$14,040.00');
 await expect(page.locator('.spending-summary')).toContainText('Unsaved changes');
 await expect(page.getByLabel('Housing row 1 detailed category',{exact:true})).toHaveValue('Item 3');
 const gap=await page.locator('.spending-detail').evaluateAll(rows=>rows[1].getBoundingClientRect().top-rows[0].getBoundingClientRect().bottom);
 expect(gap).toBe(0);
 // Renumbered rows must still edit the correct record after memoization/deletion.
 await page.getByLabel('Jan Housing row 1 amount',{exact:true}).fill('10 + 5');
 await page.getByLabel('Jan Housing row 1 amount',{exact:true}).press('Tab');
 await expect(page.getByTestId('spending-year-total')).toHaveText('$14,045.00');
 await expect(page.locator('[data-spending-row="synthetic-3"] input[aria-label="Jan Housing row 1 amount"]')).toHaveValue('15.00');
 expect(requests).toBe(1);
 console.log(JSON.stringify({rows:120,results}));
 // Opt in to a generous timing budget; printed timings also support before/after comparisons.
 if(process.env.CHECK_SPENDING_PERFORMANCE==='1'){
  for(const result of results){expect(result.paintMs).toBeLessThan(500);expect(result.formatters).toBe(0);}
 }
}finally{await browser.close();}
