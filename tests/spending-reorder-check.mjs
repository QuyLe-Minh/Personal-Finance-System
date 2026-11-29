// Use an isolated server/database on port 3206. Restores its initial data on exit.
import {chromium,webkit,expect} from '@playwright/test';
const browser=await (process.env.SPENDING_BROWSER==='webkit'?webkit:chromium).launch();
const page=await browser.newPage({viewport:{width:1440,height:1200}});
const base='http://127.0.0.1:3206';
const initial=(await(await page.request.get(base+'/api/data')).json()).data;
const row=(id,category,amount)=>({id,category,detail:id,note:`Legacy ${id}`,amounts:[amount,...Array(11).fill(null)],cellNotes:[`Note ${id}`,...Array(11).fill('')]});
// Interleaved categories ensure movement follows visible siblings, not array neighbors.
const rows=[row('First','Misc','10'),row('Rent','Housing','100'),row('Second','Misc','20'),row('Power','Utilities','30'),row('Third','Misc','40')];
const fixture={...initial,spending:[{year:2026,currency:'KRW',revision:1,rows}]};
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const record=id=>page.locator(`[data-spending-row="${id}"]`);
const handle=id=>record(id).getByRole('button',{name:/^Drag .* to reorder$/});
async function drag(id,targetId,after=false,cancel=false){
 const start=await handle(id).boundingBox();
 const end=await record(targetId).boundingBox();
 await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
 await page.mouse.down();
 await page.mouse.move(start.x+start.width/2,end.y+end.height*(after?.75:.25),{steps:8});
 if(cancel)await page.keyboard.press('Escape');
 await page.mouse.up();
}
const noteDialog=page.getByRole('dialog',{name:'Cell note',exact:true});
const noteText=noteDialog.getByRole('textbox',{name:'Cell note text',exact:true});
const order=()=>page.locator('.spending-detail .spend-detail-name input').evaluateAll(inputs=>inputs.map(input=>input.value));
try{
 expect((await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:fixture}})).ok()).toBe(true);
 await page.goto(base);await page.getByRole('navigation').getByRole('button',{name:'Spending',exact:true}).click();
 await page.getByLabel('Spending year',{exact:true}).fill('2026');await page.getByLabel('Spending year',{exact:true}).press('Enter');
 await expect(page.getByRole('button',{name:/^Move .* (up|down)$/})).toHaveCount(0);
 await drag('First','Rent');
 await expect.poll(order).toEqual(['Rent','Power','First','Second','Third']);
 await drag('Third','First',false,true);
 await expect.poll(order).toEqual(['Rent','Power','First','Second','Third']);
 await drag('Third','First');
 await expect.poll(order).toEqual(['Rent','Power','Third','First','Second']);
 await drag('Third','Second',true);
 await expect.poll(order).toEqual(['Rent','Power','First','Second','Third']);
 await record('Second').getByRole('textbox',{name:'Jan Misc row 2 amount',exact:true}).fill('20 + 5');
 await drag('Second','First');
 await expect.poll(order).toEqual(['Rent','Power','Second','First','Third']);
 await expect(record('Second').getByRole('textbox',{name:'Jan Misc row 1 amount',exact:true})).toHaveValue('25');
 await record('Second').getByRole('button',{name:'Edit note for Jan Misc row 1 amount',exact:true}).click();
 await expect(noteText).toHaveValue('Note Second');await noteText.fill('Edited before saving');await noteText.press('Escape');
 await handle('Second').focus();await handle('Second').press('ArrowDown');
 await expect.poll(order).toEqual(['Rent','Power','First','Second','Third']);
 await drag('Third','Second');
 await expect.poll(order).toEqual(['Rent','Power','First','Third','Second']);
 await expect(page.getByTestId('spending-year-total')).toHaveText('₩205');
 expect((await(await page.request.get(base+'/api/data')).json()).data.spending[0].rows).toEqual(rows);
 // Newly added rows and blank-cell notes can be edited and moved before the first save.
 await page.getByRole('button',{name:'Add Misc detail',exact:true}).click();
 await page.getByLabel('Misc row 4 detailed category',{exact:true}).fill('New');
 await page.getByRole('button',{name:'Add note for Feb Misc row 4 amount',exact:true}).click();
 await noteText.fill('New unsaved note');await noteText.press('Escape');
 await page.setViewportSize({width:390,height:844});
 await page.locator('.spending-scroll').evaluate(el=>{el.scrollIntoView({block:'end',behavior:'instant'});el.scrollTo({left:0,top:el.scrollHeight,behavior:'instant'});});
 const newId=await page.getByLabel('Misc row 4 detailed category',{exact:true}).evaluate(el=>el.closest('tr').dataset.spendingRow);
 if(process.env.SPENDING_BROWSER==='webkit'){
  await drag(newId,'Second');
 }else{
  // Real touch input verifies touch-action and pointer capture, not just a small viewport.
  const touch=await page.context().newCDPSession(page);
  const start=await handle(newId).boundingBox(),end=await handle('Second').boundingBox();
  const x=start.x+start.width/2,y=start.y+start.height/2;
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let step=1;step<=8;step++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(end.y-y)*step/8}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await touch.detach();
 }
 await expect.poll(order).toEqual(['Rent','Power','First','Third','New','Second']);
 // Scroll February beyond the pinned labels and the final rows above the total footer.
 await page.locator('.spending-scroll').evaluate(el=>el.scrollTo({left:110,top:el.scrollHeight,behavior:'instant'}));
 await page.getByRole('button',{name:'Edit note for Feb Misc row 3 amount',exact:true}).click();
 await expect(noteText).toHaveValue('New unsaved note');await noteText.fill('Updated unsaved note');await noteText.press('Escape');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.locator('.spending-summary')).toContainText('All changes saved');
 const saved=(await(await page.request.get(base+'/api/data')).json()).data.spending[0];
 expect(saved.rows.filter(r=>r.category==='Misc').map(r=>r.detail)).toEqual(['First','Third','New','Second']);
 for(const original of rows){
  const expected=original.id==='Second'?{...original,amounts:['25',...Array(11).fill(null)],cellNotes:['Edited before saving',...Array(11).fill('')]}:original;
  expect(saved.rows.find(r=>r.id===original.id)).toEqual(expected);
 }
 expect(saved.rows.find(r=>r.detail==='New').cellNotes[1]).toBe('Updated unsaved note');
 await page.reload();
 await expect.poll(order).toEqual(['Rent','Power','First','Third','New','Second']);
 await page.locator('.spending-scroll').evaluate(el=>el.scrollTo({left:110,top:el.scrollHeight,behavior:'instant'}));
 await page.getByRole('button',{name:'Edit note for Feb Misc row 3 amount',exact:true}).click();
 await expect(noteText).toHaveValue('Updated unsaved note');await noteText.press('Escape');
 const csv=await(await page.request.get(base+'/api/data?export=spending-csv&year=2026')).text();
 expect(csv.indexOf('"Misc","First"')).toBeLessThan(csv.indexOf('"Misc","Third"'));
 expect(csv.indexOf('"Misc","Third"')).toBeLessThan(csv.indexOf('"Misc","New"'));
 expect(csv.indexOf('"Misc","New"')).toBeLessThan(csv.indexOf('"Misc","Second"'));
 expect(errors).toEqual([]);
 console.log('PASS: drag reorder, category boundaries, cancellation, draft amounts/notes, keyboard/mobile controls, save/reload and export order.');
}finally{await page.request.post(base+'/api/data',{data:{action:'import',confirm:'REPLACE',data:initial}});await browser.close();}
