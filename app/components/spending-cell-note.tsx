'use client';

import {useEffect,useId,useRef} from 'react';
import {StickyNote,X} from 'lucide-react';

export default function SpendingCellNote({title,value,onChange,onClose}:{title:string;value:string;onChange:(value:string)=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const textarea=useRef<HTMLTextAreaElement>(null);
 const outsidePress=useRef(false);
 const id=useId();
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const element=dialog.current;
  element?.showModal();textarea.current?.focus({preventScroll:true});
  return()=>{element?.close();if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[]);
 function outside(event:React.PointerEvent<HTMLDialogElement>){
  const rect=event.currentTarget.getBoundingClientRect();
  return event.target===event.currentTarget&&(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom);
 }
 return <dialog ref={dialog} className="spending-note-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-help`}
  onCancel={event=>{event.preventDefault();onClose();}}
  // Strict Mode replays the effect: close() queues an event after showModal() reopens it.
  // Only a dialog that is still closed should dismiss the editor.
  onClose={event=>{if(!event.currentTarget.open)onClose();}}
  onPointerDown={event=>{outsidePress.current=outside(event);}}
  onPointerUp={event=>{if(outsidePress.current&&outside(event))onClose();outsidePress.current=false;}}>
  <button type="button" className="icon close" aria-label="Close cell note" onClick={onClose}><X size={18}/></button>
  <div className="spending-note-heading"><StickyNote size={20}/><h2 id={`${id}-title`}>Cell note</h2></div>
  <p className="spending-note-context">{title}</p>
  <label htmlFor={`${id}-text`} className="sr-only">Cell note text</label>
  <textarea ref={textarea} id={`${id}-text`} aria-describedby={`${id}-help`} value={value} maxLength={1000} placeholder="What was this spending for?" onChange={event=>onChange(event.target.value)}/>
  <div className="spending-note-help"><small id={`${id}-help`}>Included when you save the sheet.</small><small>{value.length}/1000</small></div>
  <div className="spending-note-actions"><button type="button" className="text" disabled={!value} onClick={()=>onChange('')}>Clear note</button><button type="button" className="primary" onClick={onClose}>Done</button></div>
 </dialog>;
}
