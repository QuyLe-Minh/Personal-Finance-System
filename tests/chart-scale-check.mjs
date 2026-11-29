// Synthetic browser-only data; no financial database writes.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.CHART_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const end=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(new Date());
const date=days=>new Date(Date.parse(end+'T00:00:00Z')-days*86400000).toISOString().slice(0,10);
const entry=(days,amount,i)=>({id:`e-${i}`,accountId:'a',date:date(days),amount,sequence:i,rateId:null,notes:'',createdAt:date(days)+'T00:00:00.000Z',updatedAt:date(days)+'T00:00:00.000Z'});
let data={version:3,spending:[],accounts:[{id:'a',name:'Scale test',currency:'KRW',archived:false}],entries:[[400,'100000'],[8,'100000000'],[5,'100010000'],[4,'100005000'],[3,'100020000'],[2,'100008000'],[0,'100015000']].map(([days,amount],i)=>entry(days,amount,i)),rates:[],settings:{theme:'light',manualRateId:null,reportingCurrency:'KRW'}};
const errors=[];let writes=0;page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/data',route=>{if(route.request().method()==='POST')writes++;return route.fulfill({json:{data,warning:null}});});
try{
 await page.goto(process.env.CHART_TEST_URL??'http://127.0.0.1:3202');
 const chart=page.locator('.trend');
 await chart.getByRole('button',{name:'1W',exact:true}).click();
 const curve=chart.locator('.recharts-area-curve');
 await expect.poll(()=>curve.evaluate(el=>el.getBBox().height)).toBeGreaterThan(130);
 const labels=()=>chart.locator('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value').allTextContents();
 const before=await labels();expect(before.length).toBeGreaterThan(1);expect(new Set(before).size).toBe(before.length);expect(before).not.toContain('0');
 const slider=chart.getByRole('slider',{name:'Chart date'});await slider.focus();await slider.press('Home');await slider.press('Shift+End');
 await expect(chart.getByTestId('range-change')).toHaveText('+₩15,000 (+0.02%)');expect(await labels()).toEqual(before);
 await slider.press('Escape');await expect(chart.getByTestId('period-change')).toHaveText('+₩15,000 (+0.02%)');
 await page.screenshot({path:'.runtime/chart-scale-desktop.png',fullPage:true,animations:'disabled'});
 await chart.getByRole('button',{name:'ALL',exact:true}).click();await expect.poll(async()=>JSON.stringify(await labels())).not.toBe(JSON.stringify(before));
 await chart.getByRole('button',{name:'1W',exact:true}).click();
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect.poll(()=>curve.evaluate(el=>el.getBBox().height)).toBeGreaterThan(110);
 await slider.scrollIntoViewIfNeeded();const box=await slider.boundingBox();await page.mouse.move(box.x+1,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width-1,box.y+box.height/2,{steps:6});await page.mouse.up();
 await expect(chart.getByTestId('range-change')).toHaveText('+₩15,000 (+0.02%)');
 await page.getByRole('navigation').getByRole('button',{name:'Accounts',exact:true}).click();await page.getByRole('button',{name:'Scale test',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Account and balance details'});await dialog.getByRole('button',{name:'1W',exact:true}).click();
 await expect.poll(()=>dialog.locator('.recharts-area-curve').evaluate(el=>el.getBBox().height)).toBeGreaterThan(110);
 await dialog.getByRole('button',{name:'Close dialog'}).click();
 // Flat and zero balances must remain flat and finite.
 for(const amount of ['100000000','0']){
  data={...data,entries:[entry(8,amount,1)]};await page.reload();await page.getByRole('navigation').getByRole('button',{name:'Dashboard',exact:true}).click();
  await expect(curve).toBeAttached();expect(await curve.getAttribute('d')).not.toMatch(/NaN|Infinity/);expect(await curve.evaluate(el=>el.getBBox().height)).toBeLessThan(1);
 }
 expect(writes).toBe(0);expect(errors).toEqual([]);
 console.log('PASS: narrow movements fill the chart, unique labels, range-specific scale, stable drag scale/exact comparisons, mobile alignment, account chart and flat/zero balances.');
}finally{await browser.close();}
