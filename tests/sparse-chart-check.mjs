// Synthetic browser responses only; run a separate local server on port 3205.
import {chromium,expect} from '@playwright/test';

const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1280,height:960}});
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(new Date());
const yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const rate=(id,date)=>({id,date,source:'ExchangeRate-API',usd:'1400',vnd:'0.05',fetchedAt:date+'T00:00:00.000Z'});
let data={version:1,accounts:[{id:'bank',name:'Test bank',currency:'USD',archived:false}],entries:[{id:'entry',accountId:'bank',amount:'100.00',date:'2026-07-02',sequence:1,notes:'',rateId:null,createdAt:'2026-07-02T00:00:00.000Z',updatedAt:'2026-07-02T00:00:00.000Z'}],rates:[rate('today',today)],settings:{theme:'light',manualRateId:null,reportingCurrency:'KRW'}};
await page.route('**/api/data',route=>route.fulfill({json:{data,warning:null}}));
const chart=page.locator('.trend');
try{
 await page.goto('http://127.0.0.1:3205');
 await expect(chart.locator('.chart-availability')).toContainText('day(s) use estimated FX');
 await expect(chart.locator('.recharts-area-curve')).toHaveAttribute('d',/L/);
 await expect(chart.locator('.chart-caption')).not.toContainText('Estimated');
 await expect(chart.locator('.chart-readout')).toContainText('₩140,000');
 const slider=chart.getByRole('slider');await slider.focus();await slider.press('Home');
 await expect(chart.locator('.chart-readout')).toContainText('2026-07-02');
 await expect(chart.locator('.chart-readout strong')).toHaveText('₩140,000');
 await expect(chart.locator('.chart-readout')).toContainText('Estimated FX');
 await slider.press('Shift+End');await expect(chart.locator('.chart-readout')).toContainText('Includes estimated FX');
 await expect(chart.locator('.chart-caption')).toContainText('use estimated FX');
 await slider.press('Escape');
 await slider.press('End');await expect(chart.locator('.chart-readout strong')).toHaveText('₩140,000');
 await chart.screenshot({path:'.runtime/sparse-chart.png'});
 // Native history has values from July even without July FX.
 await page.getByRole('region',{name:/^Accounts/}).getByRole('button',{name:/Test bank/}).click();
 await expect(page.locator('.account-history-chart .recharts-area-curve')).toHaveAttribute('d',/L/);
 await expect(page.locator('.account-history-chart .chart-availability')).toHaveCount(0);
 await page.keyboard.press('Escape');
 // An actual historical rate beats the current-rate estimate on its own date.
 data={...data,rates:[{...rate('yesterday',yesterday),usd:'1300'},rate('today',today)]};await page.reload();
 await slider.focus();await slider.press('End');await slider.press('ArrowLeft');
 await expect(chart.locator('.chart-readout strong')).toHaveText('₩130,000');
 await expect(chart.locator('.chart-readout')).not.toContainText('Estimated FX');
 await expect(chart.locator('.recharts-area-curve')).toHaveAttribute('d',/L/);
 // Zero balances also get a continuous estimated history.
 data={...data,rates:[rate('today',today)],entries:[{...data.entries[0],amount:'0.00'}]};await page.reload();
 await expect(chart.locator('.recharts-area-curve')).toHaveAttribute('d',/L/);
 await expect(chart.locator('.chart-readout strong')).toHaveText('₩0');
 // Missing currency quotes in an existing historical rate remain missing.
 data={...data,accounts:[{...data.accounts[0],currency:'EUR'}],rates:[rate('old','2026-07-02'),{...rate('today',today),quotes:{EUR:'1500'}}]};await page.reload();
 await expect(chart.locator('.recharts-area-dot')).toHaveCount(1);
 await expect(chart.locator('.chart-availability')).toContainText('One valued day');
 // Dense native/manual history with a missing-quote gap still shows an isolated endpoint.
 data={...data,rates:[{...rate('manual','2026-07-02'),quotes:{EUR:'1500'},source:'Manual',manualEndedAt:yesterday+'T00:00:00.000Z'},rate('gap',yesterday),{...rate('today',today),quotes:{EUR:'1500'}}]};await page.reload();
 await expect(chart.locator('.recharts-reference-dot circle')).toHaveCount(1);
 // Missing FX explains the gap rather than asking for another balance entry.
 data={...data,rates:[]};await page.reload();
 await expect(chart.getByText('No converted values available')).toBeVisible();
 await expect(chart.getByText(/Your balances are saved/)).toBeVisible();
 await expect(chart.getByRole('button',{name:/Record a balance/})).toHaveCount(0);
 data={...data,accounts:[{...data.accounts[0],currency:'USD'}],rates:[rate('today',today)]};await page.reload();
 await page.setViewportSize({width:390,height:844});
 await expect(chart.locator('.recharts-area-curve')).toHaveAttribute('d',/L/);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 console.log('PASS: July history estimated using current FX, labeled comparisons, historical-rate priority, native history, zero, missing quotes and isolated points, no-FX state and mobile.');
}finally{await browser.close();}
