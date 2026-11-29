'use client';

import {useEffect,useRef} from 'react';
import {GripVertical} from 'lucide-react';

export type ReorderRow=(id:string,targetId:string,after:boolean)=>void;

export default function SpendingRowHandle({id,label,onReorder}:{id:string;label:string;onReorder:ReorderRow}){
 const cancel=useRef<()=>void>(()=>{});
 useEffect(()=>()=>cancel.current(),[]);
 return <button type="button" className="icon spend-row-handle" aria-label={`Drag ${label} to reorder`} title="Drag to reorder within this category. Keyboard: use ↑ or ↓."
  onKeyDown={event=>{
   if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
   event.preventDefault();
   const row=event.currentTarget.closest<HTMLTableRowElement>('tr')!;
   const siblings=Array.from(row.parentElement!.querySelectorAll<HTMLTableRowElement>('[data-spending-row]')).filter(item=>item.dataset.category===row.dataset.category);
   const next=siblings[siblings.indexOf(row)+(event.key==='ArrowUp'?-1:1)];
   if(next)onReorder(id,next.dataset.spendingRow!,event.key==='ArrowDown');
  }}
  onPointerDown={event=>{
   if(event.button!==0||!event.isPrimary)return;
   cancel.current();
   const handle=event.currentTarget;
   const row=handle.closest<HTMLTableRowElement>('tr')!;
   const scroller=handle.closest<HTMLDivElement>('.spending-scroll')!;
   const pointerId=event.pointerId;
   const startX=event.clientX,startY=event.clientY;
   let x=startX,y=startY,active=false,frame=0;
   let target:HTMLTableRowElement|null=null,after=false;
   handle.setPointerCapture(pointerId);
   function clearTarget(){target?.classList.remove('spend-drop-before','spend-drop-after');target=null;}
   function locate(){
    clearTarget();
    const candidate=document.elementFromPoint(x,y)?.closest<HTMLTableRowElement>('[data-spending-row]');
    if(!candidate||candidate===row||!scroller.contains(candidate)||candidate.dataset.category!==row.dataset.category)return;
    target=candidate;
    const bounds=target.getBoundingClientRect();
    after=y>bounds.top+bounds.height/2;
    target.classList.add(after?'spend-drop-after':'spend-drop-before');
   }
   function tick(){
    if(active){
     const bounds=scroller.getBoundingClientRect();
     const top=Math.max(0,bounds.top)+48,bottom=Math.min(window.innerHeight,bounds.bottom)-48;
     if(x>=bounds.left&&x<=bounds.right&&y>=Math.max(0,bounds.top)&&y<=Math.min(window.innerHeight,bounds.bottom)){
      if(y<top+32)scroller.scrollTop-=Math.min(12,(top+32-y)/3);
      else if(y>bottom-32)scroller.scrollTop+=Math.min(12,(y-bottom+32)/3);
     }
     locate();
    }
    frame=requestAnimationFrame(tick);
   }
   function cleanup(){
    cancelAnimationFrame(frame);clearTarget();
    row.classList.remove('spend-row-dragging');scroller.classList.remove('spend-dragging');
    handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',drop);handle.removeEventListener('pointercancel',cleanup);handle.removeEventListener('lostpointercapture',cleanup);
    document.removeEventListener('keydown',escape);
    if(handle.hasPointerCapture(pointerId))handle.releasePointerCapture(pointerId);
    cancel.current=()=>{};
   }
   function move(e:PointerEvent){
    if(e.pointerId!==pointerId)return;
    x=e.clientX;y=e.clientY;
    if(!active&&Math.hypot(x-startX,y-startY)>5){
     active=true;row.classList.add('spend-row-dragging');scroller.classList.add('spend-dragging');
    }
    if(active){e.preventDefault();locate();}
   }
   function drop(e:PointerEvent){
    if(e.pointerId!==pointerId)return;
    x=e.clientX;y=e.clientY;
    if(active)locate();
    const targetId=target?.dataset.spendingRow,insertAfter=after;
    cleanup();
    if(active&&targetId)onReorder(id,targetId,insertAfter);
   }
   function escape(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();cleanup();}}
   handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',drop);handle.addEventListener('pointercancel',cleanup);handle.addEventListener('lostpointercapture',cleanup);
   document.addEventListener('keydown',escape);
   cancel.current=cleanup;frame=requestAnimationFrame(tick);
  }}><GripVertical size={16}/></button>;
}
