// Mock every data request: safe to run against an existing development server.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.SPENDING_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
page.setDefaultTimeout(5000);
const year=2026;
const rows=Array.from({length:48},(_,i)=>({id:`layout-${i}`,category:i<24?'Housing':'Misc',detail:`Detail ${i+1}`,note:'',amounts:Array(12).fill('100'),cellNotes:Array.from({length:12},(_,m)=>`Note ${i+1}, month ${m+1}`)}));
const data={version:3,accounts:[],entries:[],rates:[],settings:{theme:'light',manualRateId:null,reportingCurrency:'KRW'},spending:[{year,currency:'KRW',revision:1,rows}]};
await page.route('**/api/data**',route=>route.fulfill({json:{data,warning:null}}));
const errors=[];page.on('pageerror',error=>errors.push(error.message));
await page.addInitScript(()=>{
 window.noteDialogEvents=[];
 for(const method of ['showModal','close']){
  const original=HTMLDialogElement.prototype[method];
  HTMLDialogElement.prototype[method]=function(...args){
   if(this.classList.contains('spending-note-dialog'))window.noteDialogEvents.push(method);
   return original.apply(this,args);
  };
 }
 document.addEventListener('close',event=>{
  if(event.target.classList?.contains('spending-note-dialog'))window.noteDialogEvents.push(`close event, open=${event.target.open}`);
 },true);
});
const dialog=page.getByRole('dialog',{name:'Cell note',exact:true});
const text=dialog.getByRole('textbox',{name:'Cell note text',exact:true});
async function reveal(rowId,month){
 await page.locator('.spending-scroll').evaluate((el,{rowId,month})=>{
  el.scrollIntoView({block:'center',behavior:'instant'});
  const row=el.querySelector(`[data-spending-row="${rowId}"]`);
  const cell=row.cells[month+1];
  const labels=row.cells[0].getBoundingClientRect().width;
  const bounds=el.getBoundingClientRect(),target=cell.getBoundingClientRect();
  el.scrollTo({left:el.scrollLeft+target.left-bounds.left-labels-1,top:el.scrollTop+target.top-bounds.top-85,behavior:'instant'});
 },{rowId,month});
}
try{
 await page.goto(process.env.SPENDING_BASE_URL??'http://127.0.0.1:3206');
 await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();
 await page.getByLabel('Spending year',{exact:true}).fill(String(year));await page.getByLabel('Spending year',{exact:true}).press('Enter');
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  await page.setViewportSize(viewport);
  for(const [rowIndex,month] of [[0,0],[20,10],[47,11]]){
   await reveal(`layout-${rowIndex}`,month);
   const button=page.locator(`[data-spending-row="layout-${rowIndex}"] .spend-note-button`).nth(month);
   // A real click must reach the icon, without forcing through pinned headers/labels.
   await button.click();
   await expect(text).toBeVisible();
   await expect(text).toHaveValue(`Note ${rowIndex+1}, month ${month+1}`);
   await expect(text).toBeFocused();
   await expect.poll(()=>dialog.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return el.open&&el.matches(':modal')&&r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth;
   })).toBe(true);
   await text.fill('Draft note visible while scrolled');
   await page.screenshot({path:`.runtime/note-layout-${viewport.width}.png`,animations:'disabled'});
   await dialog.getByRole('button',{name:'Done',exact:true}).click();
   await expect(dialog).toHaveCount(0);
   await expect(button).toBeFocused();
   await button.click();await expect(text).toHaveValue('Draft note visible while scrolled');
   await text.fill(`Note ${rowIndex+1}, month ${month+1}`);await text.press('Escape');
   await expect(dialog).toHaveCount(0);
  }
 }
 // A genuine native close must still dismiss the editor and return focus.
 const lastNote=page.locator('[data-spending-row="layout-47"] .spend-note-button').nth(11);
 await lastNote.click();await expect(text).toBeVisible();
 await dialog.evaluate(el=>el.close());await expect(dialog).toHaveCount(0);await expect(lastNote).toBeFocused();
 expect(errors).toEqual([]);
 console.log('PASS: note popup stays open and within viewport across long-sheet vertical/horizontal scrolling, desktop/mobile, repeated opening and draft edits.');
}catch(error){
 console.log('Dialog lifecycle:',await page.evaluate(()=>window.noteDialogEvents));
 await page.screenshot({path:'.runtime/note-layout-failure.png',animations:'disabled'});
 throw error;
}finally{await browser.close();}
