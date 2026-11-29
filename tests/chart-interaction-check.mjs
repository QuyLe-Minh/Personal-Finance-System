// Isolated test server only; never point this script at the financial database.
import {chromium,expect} from '@playwright/test';
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:1280,height:1000},hasTouch:true});
const page=await context.newPage();const base=process.env.CHART_TEST_URL??'http://127.0.0.1:3202';
const initial=(await(await page.request.get(base+'/api/data')).json()).data;
const end=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(new Date());
const dates=Array.from({length:5},(_,i)=>new Date(Date.parse(end+'T00:00:00Z')-(4-i)*86400000).toISOString().slice(0,10));
const fixture={...initial,accounts:[{id:'chart-a',name:'Chart interaction test',currency:'USD',archived:false}],entries:[{id:'chart-e',accountId:'chart-a',amount:'100.00',date:dates[0],notes:'Isolated browser test',createdAt:dates[0]+'T00:00:00.000Z',updatedAt:dates[0]+'T00:00:00.000Z',sequence:1,rateId:'chart-r0'}],rates:dates.map((date,i)=>({id:`chart-r${i}`,date,source:'ExchangeRate-API',usd:String([1000,1200,900,1100,1300][i]),vnd:'0.05',quotes:{USD:String([1000,1200,900,1100,1300][i]),VND:'0.05',KRW:'1'},fetchedAt:date+'T00:00:00.000Z',updatedAt:date+'T00:00:00.000Z',nextUpdateAt:new Date(Date.now()+86400000).toISOString()})),settings:{theme:'light',reportingCurrency:'KRW',manualRateId:null}};
const errors=[];page.on('pageerror',e=>errors.push(e.message));let writes=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/data'))writes++;});
const restore=async data=>{const r=await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data}});expect(r.ok()).toBe(true);};
try {
 await restore(fixture);await page.goto(base);await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await expect(page.getByLabel('Valuation date')).toHaveCount(0);
 await expect(page.getByLabel('Chart FX mode')).toHaveCount(0);
 const slider=page.getByRole('slider',{name:'Chart date'});const change=page.getByTestId('range-change');
 await expect(page.locator('.net-value')).toHaveText('₩130,000');
 const at=async index=>{const b=await slider.boundingBox();return {x:b.x+Math.max(1,Math.min(b.width-1,b.width*index/4)),y:b.y+b.height/2};};
 const drag=async(start,end)=>{await slider.scrollIntoViewIfNeeded();let a=await at(start),b=await at(end);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();};
 const before=writes;
 await drag(0,4);await expect(change).toHaveText('+₩30,000 (+30.00%)');
 await expect(page.locator('.chart-readout')).toContainText(`${dates[0]} → ${dates[4]}`);
 await expect(page.locator('.recharts-reference-area')).toHaveCount(1);
 await page.screenshot({path:'.runtime/stock-chart-selection.png',fullPage:true});
 await drag(4,0);await expect(change).toHaveText('+₩30,000 (+30.00%)');
 await drag(1,2);await expect(change).toHaveText('-₩30,000 (-25.00%)');
 await page.getByRole('button',{name:'Clear chart selection'}).click();await expect(change).toHaveCount(0);
 await slider.focus();await slider.press('Home');await slider.press('Shift+End');await expect(change).toHaveText('+₩30,000 (+30.00%)');
 await slider.press('Escape');await expect(change).toHaveCount(0);expect(writes).toBe(before);
 await slider.press('Home');await expect(page.locator('.chart-readout')).toContainText('₩100,000');
 await page.getByRole('button',{name:'1W',exact:true}).click();await expect(change).toHaveCount(0);
 await page.getByLabel('Reporting currency',{exact:true}).selectOption('USD');await page.getByText('Reporting currency updated').waitFor();await drag(0,4);await expect(change).toHaveText('+$0.00 (+0.00%)');
 await page.getByLabel('Reporting currency',{exact:true}).selectOption('KRW');await page.getByText('Reporting currency updated').waitFor();
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await slider.scrollIntoViewIfNeeded();const a=await at(0),b=await at(4);const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y}]});
 for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*i/8,y:a.y}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect(change).toHaveText('+₩30,000 (+30.00%)');
 await page.screenshot({path:'.runtime/stock-chart-mobile.png'});
 // Zero baseline: amount change is valid, percentage is explicitly unavailable.
 const zero=structuredClone(fixture);zero.entries[0].amount='0.00';zero.entries.push({...zero.entries[0],id:'chart-e2',amount:'100.00',date:dates[1],sequence:2});
 await restore(zero);await page.reload();await slider.waitFor();await drag(0,4);await expect(change).toHaveText('+₩130,000 (—)');await expect(page.locator('.chart-caption')).toContainText('starting value is zero');
 // Missing historical FX uses the labeled current-rate estimate.
 const missing=structuredClone(fixture);missing.entries[0].rateId=null;missing.rates=missing.rates.slice(1);
 await restore(missing);await page.reload();await slider.waitFor();await drag(0,4);await expect(page.locator('.chart-readout')).toContainText('Includes estimated FX');
 const after=(await(await page.request.get(base+'/api/data')).json()).data;expect(after.entries.length).toBe(1);expect(after.entries[0].amount).toBe('100.00');
 // A later first balance changes coverage; still compare the displayed totals.
 const added=structuredClone(missing);
 added.accounts.push({id:'later-account',name:'Later balance',currency:'KRW',archived:false});
 added.entries.push({...added.entries[0],id:'later-entry',accountId:'later-account',date:dates[2],amount:'10000',sequence:2});
 await restore(added);await page.reload();await slider.waitFor();
 await drag(0,4);await expect(change).toHaveText('+₩10,000 (+7.69%)');
 await expect(page.locator('.chart-readout')).toContainText('Account coverage changed');
 await expect(page.locator('.chart-readout')).toContainText('Partial totals');
 await expect(page.locator('.chart-readout')).toContainText('Includes estimated FX');
 await drag(4,0);await expect(change).toHaveText('+₩10,000 (+7.69%)');
 await page.getByRole('button',{name:'Clear chart selection'}).click();await slider.focus();await slider.press('Home');await slider.press('Shift+End');
 await expect(change).toHaveText('+₩10,000 (+7.69%)');
 expect(errors).toEqual([]);
 console.log('PASS: daily FX chart, forward/reverse/loss comparisons, clear, keyboard, touch, currency switch, zero, estimated FX and changing account coverage; dragging makes no writes.');
} finally {await restore(initial);await browser.close();}
