'use client';

import {memo,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDownToLine,ChevronLeft,ChevronRight,Plus,Save,StickyNote,Trash2,X} from 'lucide-react';
import SpendingCellNote from './spending-cell-note';
import SpendingRowHandle,{ReorderRow} from './spending-row-handle';
import {Dataset,formatMoney,today} from '@/lib/model';
import {SpendingRow,SpendingSheet,emptySpendingSheet,months,spendingAmount,spendingCategories,spendingTotals} from '@/lib/spending';

type RowPatch=Partial<SpendingRow>|((row:SpendingRow)=>Partial<SpendingRow>);

function AmountCell({value,note,currency,label,onChange,onError,onNote}:{value:string|null;note:string;currency:string;label:string;onChange:(value:string|null)=>void;onError:(message:string)=>void;onNote:()=>void}){
 const [focused,setFocused]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const entering=useRef(false);
 function calculate(){
  if(value===null||!value.trim()){onChange(null);return;}
  try{onChange(spendingAmount(value,currency));onError('');}catch(e){onError(`${label}: ${(e as Error).message}`);}
 }
 const display=useMemo(()=>{
  if(!focused&&value!==null){try{const [whole,fraction]=spendingAmount(value,currency).split('.');return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction===undefined?'':'.'+fraction);}catch{/* Keep invalid input visible for correction. */}}
  return value??'';
 },[value,currency,focused]);
 return <div className="spend-amount-cell">
  <input ref={input} aria-label={label} placeholder="—" autoComplete="off" value={display} maxLength={1000}
   onFocus={()=>{entering.current=true;setFocused(true);}}
   onClick={e=>{if(entering.current){e.currentTarget.setSelectionRange(e.currentTarget.value.length,e.currentTarget.value.length);entering.current=false;}}}
   onChange={e=>onChange(e.target.value||null)}
   onBlur={()=>{entering.current=false;setFocused(false);calculate();}}
   onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();calculate();}}}/>
  {value!==null&&<button type="button" className="spend-clear" aria-label={`Clear ${label}`} title="Clear amount" onPointerDown={e=>e.preventDefault()} onClick={()=>{onChange(null);onError('');input.current?.focus();}}><X size={12}/></button>}
  <button type="button" className={`spend-note-button${note?' has-note':''}`} aria-label={`${note?'Edit':'Add'} note for ${label}`} title={note||'Add cell note'} onClick={event=>{event.currentTarget.focus({preventScroll:true});onNote();}}><StickyNote size={12}/></button>
 </div>;
}

export default function Spending({data,busy,onSave,onDirty}:{data:Dataset;busy:boolean;onSave:(sheet:SpendingSheet)=>Promise<boolean>;onDirty:(dirty:boolean)=>void}){
 const [year,setYear]=useState(Number(today().slice(0,4)));
 const [yearInput,setYearInput]=useState(String(year));
 const stored=data.spending?.find(s=>s.year===year);
 const [draft,setDraft]=useState<SpendingSheet>(()=>stored??emptySpendingSheet(year));
 const [baseline,setBaseline]=useState(()=>JSON.stringify(draft));
 const [error,setError]=useState('');
 const [exporting,setExporting]=useState(false);
 const [noteCell,setNoteCell]=useState<{rowId:string;month:number}|null>(null);
 const openNote=useCallback((rowId:string,month:number)=>setNoteCell({rowId,month}),[]);
 const noteRow=noteCell?draft.rows.find(row=>row.id===noteCell.rowId):undefined;
 const serialized=useMemo(()=>JSON.stringify(draft),[draft]);
 const dirty=serialized!==baseline;
 const saving=useRef(false);
 const spreadsheet=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const scroller=spreadsheet.current;
  const month=scroller?.querySelector<HTMLElement>('.current-month');
  const labels=scroller?.querySelector<HTMLElement>('thead th:first-child');
  if(!scroller||!month||!labels)return;
  // Only on opening the tab: leave subsequent manual scrolling and edits alone.
  const left=scroller.scrollLeft+month.getBoundingClientRect().left-scroller.getBoundingClientRect().left-scroller.clientLeft-labels.getBoundingClientRect().width;
  scroller.scrollTo({left:Math.max(0,left),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 },[]);
 useEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
 useEffect(()=>()=>onDirty(false),[onDirty]);
 useEffect(()=>{
  if(!dirty&&!saving.current){const next=stored??emptySpendingSheet(year);setDraft(next);setBaseline(JSON.stringify(next));}
 },[stored,year,dirty]);
 useEffect(()=>{
  if(!dirty)return;
  const handler=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);
 },[dirty]);
 function changeYear(next:number){
  if(!Number.isInteger(next)||next<1900||next>2200){setError('Enter a year from 1900 to 2200');setYearInput(String(year));return;}
  if(next===year)return;
  if(dirty&&!confirm('Discard unsaved spending changes before changing year?')){setYearInput(String(year));return;}
  const sheet=data.spending?.find(s=>s.year===next)??emptySpendingSheet(next);
  setYear(next);setYearInput(String(next));setDraft(sheet);setBaseline(JSON.stringify(sheet));setError('');
 }
 const updateRow=useCallback((id:string,patch:RowPatch)=>{setDraft(s=>({...s,rows:s.rows.map(r=>r.id===id?{...r,...(typeof patch==='function'?patch(r):patch)}:r)}));},[]);
 const deleteRow=useCallback((id:string)=>{
  if(confirm('Remove this detail row and all its monthly amounts?'))setDraft(s=>({...s,rows:s.rows.filter(r=>r.id!==id)}));
 },[]);
 const reorderRow=useCallback<ReorderRow>((id,targetId,after)=>{
  setDraft(sheet=>{
   const source=sheet.rows.find(row=>row.id===id),target=sheet.rows.find(row=>row.id===targetId);
   if(!source||!target||source===target||source.category!==target.category)return sheet;
   const siblings=sheet.rows.filter(row=>row.category===source.category&&row.id!==id);
   const destination=siblings.findIndex(row=>row.id===targetId)+(after?1:0);
   siblings.splice(destination,0,source);
   // Preserve other categories' positions even when the saved array is interleaved.
   let index=0;
   const rows=sheet.rows.map(row=>row.category===source.category?siblings[index++]:row);
   return rows.every((row,i)=>row===sheet.rows[i])?sheet:{...sheet,rows};
  });
 },[]);
 function addRow(category:SpendingRow['category']){
  const id=crypto.randomUUID();setDraft(s=>({...s,rows:[...s.rows,{id,category,detail:'',note:'',amounts:Array(12).fill(null)}]}));
  requestAnimationFrame(()=>document.getElementById(`spend-detail-${id}`)?.focus());
 }
 function normalize(){return {...draft,rows:draft.rows.map(row=>({...row,amounts:row.amounts.map(a=>a===null||!a.trim()?null:spendingAmount(a,draft.currency))}))};}
 async function save(){
  try{const next=normalize();saving.current=true;setError('');
   if(await onSave(next)){const saved={...next,revision:next.revision+1};setDraft(saved);setBaseline(JSON.stringify(saved));}
  }catch(e){setError((e as Error).message);}finally{saving.current=false;}
 }
 async function download(format:'csv'|'xlsx'){
  setExporting(true);setError('');
  try{const response=await fetch(`/api/data?export=spending-${format}&year=${year}`);if(!response.ok)throw Error((await response.json()).error);
   const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download=`spending-${year}.${format}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setError((e as Error).message);}finally{setExporting(false);}
 }
 // Preview valid additions without storing expressions or losing invalid drafts.
 const evaluated=useMemo(()=>draft.rows.map(row=>({...row,amounts:row.amounts.map(a=>{try{return a===null?null:spendingAmount(a,draft.currency);}catch{return null;}})})),[draft.rows,draft.currency]);
 const totals=useMemo(()=>spendingTotals(evaluated),[evaluated]);
 const subtotals=useMemo(()=>Object.fromEntries(spendingCategories.map(category=>[category,spendingTotals(evaluated.filter(r=>r.category===category))])),[evaluated]);
 return <section className="spending-workspace">
  <div className="spending-toolbar">
   <div className="spending-year"><button className="icon" aria-label="Previous spending year" disabled={busy||year<=1900} onClick={()=>changeYear(year-1)}><ChevronLeft size={18}/></button>
    <label>Year<input aria-label="Spending year" inputMode="numeric" value={yearInput} maxLength={4} disabled={busy} onChange={e=>setYearInput(e.target.value)} onBlur={()=>changeYear(Number(yearInput))} onKeyDown={e=>{if(e.key==='Enter')changeYear(Number(yearInput));}}/></label>
    <button className="icon" aria-label="Next spending year" disabled={busy||year>=2200} onClick={()=>changeYear(year+1)}><ChevronRight size={18}/></button>
   </div>
   <div className="spending-currency">Sheet currency<span className="spending-currency-value" aria-label="Spending currency">{draft.currency}</span></div>
   <div className="spending-actions">
    <button disabled={dirty||!stored||exporting||busy} onClick={()=>download('csv')}><ArrowDownToLine size={15}/> CSV</button>
    <button disabled={dirty||!stored||exporting||busy} onClick={()=>download('xlsx')}><ArrowDownToLine size={15}/> Excel</button>
    <button className="primary" disabled={busy||(!dirty&&!!stored)} onClick={save}><Save size={15}/>{busy?'Saving…':'Save changes'}</button>
   </div>
  </div>
  <div className="spending-summary"><div><span>{year} spending</span><strong>{formatMoney(totals.year,draft.currency)}</strong><small data-testid="spending-last-updated">Last updated: {stored?.updatedAt?<time dateTime={stored.updatedAt}>{new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(stored.updatedAt))} (Seoul)</time>:stored?'Not recorded':'Not saved yet'}</small></div><p role="status">{dirty?'Unsaved changes · Save before exporting':stored?'All changes saved':'New year · Add details to start'}<small>Type 50 + 60, then Enter or Tab. Reopen the cell to add to its result; × clears it.</small></p></div>
  <p className="spending-guide">Add a detail row, then enter its monthly amounts. Drag the grip beside a detail to move its row within a category. Click any cell’s note icon to edit its note, even before entering an amount; green icons have notes. Save changes keeps your amounts, notes and row order.</p>
  {error&&<p className="alert error" role="alert">{error}</p>}
  <fieldset disabled={busy} className="spending-fieldset">
   <div ref={spreadsheet} className="spending-scroll" tabIndex={0} role="region" aria-label={`${year} monthly spending spreadsheet`}>
    <table className="spending-table"><caption className="sr-only">{year} spending in {draft.currency}. Categories and details with January through December amounts.</caption>
     <colgroup><col className="spending-label-col"/>{months.map(m=><col key={m} className="spending-month-col"/>)}<col className="spending-month-col"/></colgroup>
     <thead><tr><th scope="col">Category / detail</th>{months.map((m,i)=><th scope="col" key={m} className={year===Number(today().slice(0,4))&&i===Number(today().slice(5,7))-1?'current-month':''}>{m}</th>)}<th scope="col">Year total</th></tr></thead>
     <tbody>{spendingCategories.map(category=>{
      const rows=draft.rows.filter(r=>r.category===category);
      return <CategoryRows key={category} category={category} rows={rows} currency={draft.currency} subtotal={subtotals[category]} onAdd={()=>addRow(category)} onUpdate={updateRow} onError={setError} onDelete={deleteRow} onNote={openNote} onReorder={reorderRow}/>;
     })}</tbody>
     <tfoot><tr><th scope="row">Total</th>{totals.monthly.map((value,i)=><td key={i} data-testid={`spending-total-${i}`}>{formatMoney(value,draft.currency)}</td>)}<td data-testid="spending-year-total">{formatMoney(totals.year,draft.currency)}</td></tr></tfoot>
    </table>
   </div>
  </fieldset>
  {noteCell&&noteRow&&<SpendingCellNote key={`${year}:${noteCell.rowId}:${noteCell.month}`} title={`${months[noteCell.month]} ${year} · ${noteRow.category}${noteRow.detail?' · '+noteRow.detail:''}`} value={noteRow.cellNotes?.[noteCell.month]??''} onClose={()=>setNoteCell(null)} onChange={value=>updateRow(noteCell.rowId,row=>({cellNotes:months.map((_,m)=>m===noteCell.month?value:row.cellNotes?.[m]??'')}))}/>}
 </section>;
}

function CategoryRows({category,rows,currency,subtotal,onAdd,onUpdate,onDelete,onError,onNote,onReorder}:{category:SpendingRow['category'];rows:SpendingRow[];currency:string;subtotal:ReturnType<typeof spendingTotals>;onAdd:()=>void;onUpdate:(id:string,patch:RowPatch)=>void;onDelete:(id:string)=>void;onError:(message:string)=>void;onNote:(id:string,month:number)=>void;onReorder:ReorderRow}){
 return <><tr className="spending-category"><th scope="row"><span>{category}</span><button className="text" aria-label={`Add ${category} detail`} onClick={onAdd}><Plus size={14}/> Add detail</button></th>{subtotal.monthly.map((n,i)=><td key={i}>{formatMoney(n,currency)}</td>)}<td>{formatMoney(subtotal.year,currency)}</td></tr>
  {rows.map((row,index)=><DetailRow key={row.id} row={row} label={`${category} row ${index+1}`} currency={currency} onUpdate={onUpdate} onDelete={onDelete} onError={onError} onNote={onNote} onReorder={onReorder}/>)}
 </>;
}

// Unchanged rows keep their inputs and skip rendering when another row is edited/deleted.
const DetailRow=memo(function DetailRow({row,label,currency,onUpdate,onDelete,onError,onNote,onReorder}:{row:SpendingRow;label:string;currency:string;onUpdate:(id:string,patch:RowPatch)=>void;onDelete:(id:string)=>void;onError:(message:string)=>void;onNote:(id:string,month:number)=>void;onReorder:ReorderRow}){
   const total=useMemo(()=>{
    try{return spendingTotals([{...row,amounts:row.amounts.map(a=>a===null?null:spendingAmount(a,currency))}]).year;}catch{return '0';}
   },[row.amounts,currency]);
   return <tr key={row.id} className="spending-detail" data-spending-row={row.id} data-category={row.category}><th scope="row">
    <div className="spend-detail-name"><SpendingRowHandle id={row.id} label={label} onReorder={onReorder}/><input id={`spend-detail-${row.id}`} aria-label={`${label} detailed category`} placeholder="Detailed category" maxLength={100} value={row.detail} onChange={e=>onUpdate(row.id,{detail:e.target.value})}/><button className="icon" aria-label={`Remove ${label}`} onClick={()=>onDelete(row.id)}><Trash2 size={14}/></button></div>
   </th>{months.map((month,m)=><td key={month}><AmountCell value={row.amounts[m]} note={row.cellNotes?.[m]??''} currency={currency} label={`${month} ${label} amount`} onError={onError} onNote={()=>onNote(row.id,m)} onChange={value=>onUpdate(row.id,current=>({amounts:current.amounts.map((a,i)=>i===m?value:a)}))}/></td>)}<td className="spending-row-total">{formatMoney(total,currency)}</td></tr>;
});
