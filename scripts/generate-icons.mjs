// Rebuild the checked-in icons from the system's Money with Wings emoji font.
// PLAYWRIGHT_BROWSERS_PATH="$PWD/.runtime/browsers" node scripts/generate-icons.mjs
import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

const browser=await chromium.launch();
try{
 const page=await browser.newPage();
 const images=await page.evaluate(()=>{
  const source=document.createElement('canvas');source.width=source.height=512;
  const ctx=source.getContext('2d');
  ctx.font='400px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign='center';
  const metrics=ctx.measureText('💸');
  ctx.fillText('💸',256,(512+metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2);
  return [16,32,48,128,180].map(size=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
   const context=canvas.getContext('2d');context.imageSmoothingQuality='high';
   context.drawImage(source,0,0,size,size);
   return {size,data:canvas.toDataURL('image/png').split(',')[1]};
  });
 });
 const pngs=images.map(({size,data})=>({size,buffer:Buffer.from(data,'base64')}));
 await writeFile(new URL('../app/icon.png',import.meta.url),pngs.find(p=>p.size===128).buffer);
 await writeFile(new URL('../app/apple-icon.png',import.meta.url),pngs.find(p=>p.size===180).buffer);
 // ICO directory with PNG frames for standard and high-density browser tabs.
 const frames=pngs.filter(p=>p.size<=48),header=Buffer.alloc(6+16*frames.length);
 header.writeUInt16LE(1,2);header.writeUInt16LE(frames.length,4);
 let offset=header.length;
 frames.forEach(({size,buffer},i)=>{
  const entry=6+16*i;header[entry]=header[entry+1]=size;
  header.writeUInt16LE(1,entry+4);header.writeUInt16LE(32,entry+6);
  header.writeUInt32LE(buffer.length,entry+8);header.writeUInt32LE(offset,entry+12);
  offset+=buffer.length;
 });
 await writeFile(new URL('../app/favicon.ico',import.meta.url),Buffer.concat([header,...frames.map(f=>f.buffer)]));
 console.log('Generated icon.png, apple-icon.png and favicon.ico.');
}finally{await browser.close();}
