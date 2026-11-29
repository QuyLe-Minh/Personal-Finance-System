// All API requests are mocked; no personal records are read or changed.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.BALANCE_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1280,height:1000}});
const accounts=[{id:'usd',name:'Savings',currency:'USD',archived:false},{id:'krw',name:'Cash',currency:'KRW',archived:false},{id:'empty',name:'New account',currency:'VND',archived:false}];
const entry=(id,accountId,amount,date,sequence)=>({id,accountId,amount,date,sequence,notes:'',rateId:null,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z'});
let data={version:3,accounts,entries:[entry('usd-latest','usd','1234.56','2026-01-10',2),entry('usd-earlier','usd','900.00','2026-01-10',1),entry('usd-backdated','usd','50.00','2026-01-01',3),entry('zero','krw','0','2026-01-09',4)],rates:[],spending:[],settings:{theme:'light',manualRateId:null,reportingCurrency:'KRW'}};
const writes=[];
await page.route('**/api/data**',route=>{
 if(route.request().method()==='POST'){
  const payload=route.request().postDataJSON();writes.push(payload);
  if(payload.action!=='entry')throw Error('Unexpected write');
  data={...data,entries:[...data.entries,entry('saved',payload.accountId,payload.amount.replaceAll(',',''),payload.date,5)]};
 }
 return route.fulfill({json:{data,warning:null}});
});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const dialog=page.getByRole('dialog',{name:'Account and balance details'});
const previous=dialog.getByRole('status',{name:'Previous balance',exact:true});
const amount=dialog.getByLabel('Total balance',{exact:true});
const select=dialog.getByLabel('Account',{exact:true});
async function open(){await page.getByRole('button',{name:'Update balance',exact:true}).click();}
try{
 await page.goto(process.env.BALANCE_BASE_URL??'http://127.0.0.1:3000');await open();
 await expect(previous).toContainText('$1,234.56 USD');await expect(previous).toContainText('January 10, 2026');
 await expect(amount).toHaveValue('');
 await amount.fill('1500.25');await expect(previous).toContainText('$1,234.56 USD');
 await select.selectOption('krw');await expect(previous).toContainText('₩0 KRW');await expect(previous).toContainText('January 9, 2026');
 await select.selectOption('empty');await expect(previous).toHaveText('Previous balanceNo previous balance recorded');
 await select.selectOption('usd');await expect(previous).toContainText('$1,234.56 USD');
 await amount.fill('1500.25');await dialog.getByRole('button',{name:'Save balance',exact:true}).click();
 await expect(dialog).not.toBeVisible();expect(writes).toHaveLength(1);expect(writes[0].accountId).toBe('usd');
 await open();await expect(previous).toContainText('$1,500.25 USD');await expect(amount).toHaveValue('');
 await dialog.getByRole('button',{name:'Close dialog'}).click();
 // The account card uses the same reference, and zero remains distinct from no history.
 await page.getByRole('navigation').getByRole('button',{name:'Accounts',exact:true}).click();
 await page.locator('article.account').filter({has:page.getByRole('button',{name:'Cash',exact:true})}).getByRole('button',{name:'Update',exact:true}).click();
 await expect(select).toHaveValue('krw');await expect(previous).toContainText('₩0 KRW');
 await page.setViewportSize({width:390,height:844});
 await expect(previous).toBeInViewport();
 await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await page.screenshot({path:'.runtime/previous-balance-mobile.png'});
 await dialog.getByRole('button',{name:'Close dialog'}).click();
 // Editing history continues to prefill the original snapshot.
 await page.getByRole('navigation').getByRole('button',{name:'History',exact:true}).click();
 await page.getByRole('button',{name:'Edit',exact:true}).first().click();
 await expect(previous).toHaveCount(0);await expect(amount).toHaveValue('1,500.25');
 expect(errors).toEqual([]);
 console.log('PASS: previous balance, same-day ordering, backdated records, account switching, zero/empty history, save/reopen, account-card entry point, mobile layout and snapshot editing.');
}finally{await browser.close();}
