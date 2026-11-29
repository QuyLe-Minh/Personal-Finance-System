import Decimal from 'decimal.js';
import {dailyHistory} from './model';
export type HistoryPoint=ReturnType<typeof dailyHistory>[number];
export const historyRanges=['1W','1M','3M','6M','1Y','ALL'] as const;
export type HistoryRange=typeof historyRanges[number];

// Thin calendar labels only: every daily value remains available for inspection.
export function historyDateAxis(points:HistoryPoint[],width:number){
 const first=points[0]?.date,last=points.at(-1)?.date;
 const budget=Math.max(2,Math.min(8,Math.floor(width/85)));
 if(!first||!last)return {ticks:[] as string[],formatTick:(date:string)=>date};
 const span=(Date.parse(last)-Date.parse(first))/86400000;
 const crossesYear=first.slice(0,4)!==last.slice(0,4);
 let ticks:string[],yearly=false;
 if(span<=60){
  const count=Math.min(budget,points.length);
  ticks=Array.from({length:count},(_,i)=>points[count===1?0:Math.round(i*(points.length-1)/(count-1))].date);
 }else{
  const firstMonth=Number(first.slice(0,4))*12+Number(first.slice(5,7))-1;
  const lastMonth=Number(last.slice(0,4))*12+Number(last.slice(5,7))-1;
  ticks=[];
  for(const step of [1,3,6,12,24,60,120,240,600,1200]){
   ticks=[];
   for(let month=Math.ceil(firstMonth/step)*step;month<=lastMonth;month+=step){
    const date=`${String(Math.floor(month/12)).padStart(4,'0')}-${String(month%12+1).padStart(2,'0')}-01`;
    if(date>=first&&date<=last)ticks.push(date);
   }
   yearly=step>=12;
   if(ticks.length<=budget)break;
  }
  if(!ticks.length)ticks=[first];
 }
 const formatter=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',...(yearly?{year:'numeric' as const}:span>60?{month:'short' as const,year:'2-digit' as const}:{month:'short' as const,day:'numeric' as const,...(crossesYear?{year:'2-digit' as const}:{})})});
 return {ticks,formatTick:(date:string)=>formatter.format(new Date(date+'T00:00:00Z'))};
}

// Drawing only: financial amounts and comparisons continue to use exactValue.
export function historyAxis(points:HistoryPoint[]){
 let min=Infinity,max=-Infinity;
 for(const point of points){if(point.value!==null&&Number.isFinite(point.value)){min=Math.min(min,point.value);max=Math.max(max,point.value);}}
 if(!Number.isFinite(min)){min=0;max=0;}
 const spread=max-min;
 const padding=spread>0?Math.max(spread*0.1,Math.max(Math.abs(min),Math.abs(max))*Number.EPSILON*8):Math.max(Math.abs(max)*0.01,1);
 const domain:[number,number]=[min>=0?Math.max(0,min-padding):min-padding,max+padding];
 // Preserve differences between nearby compact tick labels (e.g. 100.01M vs 100.02M).
 const step=(domain[1]-domain[0])/4;
 const magnitude=Math.max(Math.abs(domain[0]),Math.abs(domain[1]));
 const digits=Math.max(3,Math.min(15,Math.ceil(Math.log10(magnitude/step))+2));
 const formatter=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:digits});
 const formatTick=(value:number)=>formatter.format(value);
 const labelLength=Math.max(...domain.map(value=>formatTick(value).length));
 return {domain,formatTick,width:Math.max(68,labelLength*6+16)};
}

// Drag direction does not change the chronological comparison or its denominator.
export function comparePoints(points:HistoryPoint[],anchor:number,end:number){
 const first=points[Math.min(anchor,end)],last=points[Math.max(anchor,end)];
 if(!first||!last)return null;
 if(first.exactValue===null||last.exactValue===null)return {first,last,available:false as const};
 const start=new Decimal(first.exactValue),difference=new Decimal(last.exactValue).minus(start);
 return {first,last,available:true as const,difference:difference.toString(),percent:start.isZero()?null:difference.div(start).mul(100).toFixed(2),partial:first.missing>0||last.missing>0,coverageChanged:first.coverage!==last.coverage};
}
