// Mocked financial records only; run against a disposable local server.
import {chromium,expect} from '@playwright/test';
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const end='2026-11-07';
const date=days=>new Date(Date.parse(end+'T00:00:00Z')-days*86400000).toISOString().slice(0,10);
const entry=(days,amount,i)=>({id:`entry-${i}`,accountId:'a',amount,date:date(days),notes:'',sequence:i,rateId:null,createdAt:date(days)+'T00:00:00.000Z',updatedAt:date(days)+'T00:00:00.000Z'});
const initial={version:3,spending:[],accounts:[{id:'a',name:'Synthetic account',currency:'USD',archived:false}],entries:[[400,'100.00'],[181,'200.00'],[90,'300.00'],[8,'500.00'],[2,'450.00'],[0,'600.00']].map(([days,amount],i)=>entry(days,amount,i)),rates:[],settings:{theme:'light',manualRateId:null,reportingCurrency:'USD'}};
let data=structuredClone(initial),writes=0;
await page.clock.setFixedTime(new Date(end+'T03:00:00Z'));
await page.route('**/api/data',route=>{if(route.request().method()==='POST')writes++;return route.fulfill({json:{data,warning:null}});});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
try{
 await page.goto(process.env.CHART_TEST_URL??'http://127.0.0.1:3202');
 const summary=page.locator('.chart-period-change'),change=page.getByTestId('period-change');
 await expect(change).toHaveText('+$500.00 (+500.00%)');
 const dateLabels=page.locator('.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value');
 await expect(dateLabels).toHaveText(['Jan 26','Apr 26','Jul 26','Oct 26']);
 const dailySlider=page.getByRole('slider',{name:'Chart date'});
 await expect(dailySlider).toHaveAttribute('aria-valuemax','400');
 await dailySlider.focus();await dailySlider.press('Home');await dailySlider.press('ArrowRight');
 await expect(page.locator('.chart-readout')).toContainText(date(399));
 await dailySlider.press('Escape');
 await page.setViewportSize({width:390,height:844});
 await expect(dateLabels).toHaveText(['Jan 26','Jul 26']);
 await page.setViewportSize({width:1440,height:1000});
 await expect(dateLabels).toHaveText(['Jan 26','Apr 26','Jul 26','Oct 26']);
 for(const [range,expected,start] of [['6M','+$400.00 (+200.00%)',date(180)],['1M','+$300.00 (+100.00%)',date(30)],['1W','+$100.00 (+20.00%)',date(7)],['ALL','+$500.00 (+500.00%)',date(400)]]){
  await page.getByRole('button',{name:range,exact:true}).click();
  await expect(change).toHaveText(expected);await expect(summary).toContainText(`${start} → ${end}`);
  await expect(summary).toContainText(`${range==='ALL'?'All-time':range} change`);
 }
 await page.getByRole('button',{name:'6M',exact:true}).click();
 const slider=page.getByRole('slider',{name:'Chart date'});
 await slider.focus();await slider.press('Home');await slider.press('Shift+End');
 await expect(page.getByTestId('range-change')).toHaveText('+$400.00 (+200.00%)');
 await expect(change).toHaveText('+$400.00 (+200.00%)');
 await slider.press('Escape');await expect(page.getByTestId('range-change')).toHaveCount(0);await expect(change).toHaveText('+$400.00 (+200.00%)');
 data.entries.at(-1).amount='100.00';await page.reload();await page.getByRole('button',{name:'6M',exact:true}).click();
 await expect(change).toHaveText('-$100.00 (-50.00%)');await expect(change).toHaveClass('loss');
 data.entries[1].amount='0.00';await page.reload();await page.getByRole('button',{name:'6M',exact:true}).click();
 await expect(change).toHaveText('+$100.00 (—)');await expect(summary).toContainText('zero starting value');
 // Short history uses the displayed endpoints, not a fabricated six-month baseline.
 data=structuredClone(initial);data.entries=[entry(2,'100.00',1),entry(0,'150.00',2)];
 await page.reload();await page.getByRole('button',{name:'6M',exact:true}).click();
 await expect(change).toHaveText('+$50.00 (+50.00%)');await expect(summary).toContainText(`${date(2)} → ${end}`);
 await expect(page.getByText('No comparable balance last month',{exact:true})).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 data.entries=[entry(0,'150.00',1)];await page.reload();await expect(change).toHaveText('—');await expect(summary).toContainText('Two dated values');
 // Null endpoints stay unavailable; USD balance arrives later than the unconvertible EUR balance.
 data.accounts.push({id:'b',name:'Missing FX',currency:'EUR',archived:false});
 data.entries.push({...entry(2,'100.00',2),accountId:'b'});
 await page.reload();await expect(change).toHaveText('—');await expect(summary).toContainText('An endpoint has no converted value');
 expect(writes).toBe(0);expect(errors).toEqual([]);
 console.log('PASS: responsive calendar labels, daily inspection, selected-period endpoints, gain/loss, zero, short/single-day history, missing FX, selection/clear, mobile layout; no writes.');
}finally{await browser.close();}
