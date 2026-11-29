'use client';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Area,AreaChart,ReferenceArea,ReferenceDot,ReferenceLine,ResponsiveContainer,XAxis,YAxis} from 'recharts';
import {ArrowUpRight,TrendingUp,X} from 'lucide-react';
import Decimal from 'decimal.js';
import {Dataset,dailyHistory,formatMoney} from '@/lib/model';
import {HistoryPoint,HistoryRange,historyRanges,historyAxis,historyDateAxis,comparePoints} from '@/lib/chart';

const windows:Record<string,number>={'1W':7,'1M':30,'3M':90,'6M':180,'1Y':365};
function changeSummary(comparison:ReturnType<typeof comparePoints>,currency:string){
 if(!comparison?.available)return '';
 return `${new Decimal(comparison.difference).gte(0)?'+':''}${formatMoney(comparison.difference,currency)} (${comparison.percent===null?'—':`${new Decimal(comparison.percent).gte(0)?'+':''}${comparison.percent}%`})`;
}
export default function HistoryChart({data,endDate,accountId,native=false,onAddBalance,range:preferredRange,onRangeChange}:{data:Dataset;endDate:string;accountId?:string;native?:boolean;onAddBalance?:()=>void;range?:HistoryRange;onRangeChange?:(range:HistoryRange)=>void}){
 const [localRange,setLocalRange]=useState<HistoryRange>('ALL');
 const range=preferredRange??localRange;
 const from=range==='ALL'?undefined:new Date(Date.parse(endDate+'T00:00:00Z')-windows[range]*86400000).toISOString().slice(0,10);
 const points=useMemo(()=>dailyHistory(data,from,endDate,accountId,native),[data.accounts,data.entries,data.rates,data.settings.reportingCurrency,data.settings.manualRateId,from,endDate,accountId,native]);
 const currency=native?data.accounts.find(a=>a.id===accountId)!.currency:data.settings.reportingCurrency;
 return <section className={accountId?'account-history-chart':'card trend'}>
   <div className="section-title"><div><h2>{accountId?'Account history':'Net worth history'}</h2><p>{currency}</p></div></div>
   <div className="chart-controls"><div className="segments">{historyRanges.map(r=><button aria-pressed={r===range} className={r===range?'selected':''} key={r} onClick={()=>{setLocalRange(r);onRangeChange?.(r);}}>{r}</button>)}</div><span className="drag-hint">Drag to compare</span></div>
   <InteractiveHistory key={`${range}:${currency}:${endDate}:${native}`} points={points} currency={currency} range={range} onAddBalance={onAddBalance}/>
 </section>;
}

function InteractiveHistory({points,currency,range,onAddBalance}:{points:HistoryPoint[];currency:string;range:string;onAddBalance?:()=>void}){
 const [hover,setHover]=useState<number|null>(null);
 const [selected,setSelected]=useState<{anchor:number;end:number}|null>(null);
 const pointer=useRef<number|null>(null),dragAnchor=useRef<number|null>(null);
 const id=useId().replaceAll(':','');
 const money=(v:string|number|null)=>formatMoney(v,currency);
 const axis=useMemo(()=>historyAxis(points),[points]);
 const [chartWidth,setChartWidth]=useState(600);
 const dateAxis=useMemo(()=>historyDateAxis(points,chartWidth-axis.width-18),[points,chartWidth,axis.width]);
 useEffect(()=>{setHover(null);setSelected(null);pointer.current=null;dragAnchor.current=null;},[points]);
 const prefix=useMemo(()=>{const cached=[0],gaps=[0],estimates=[0];for(const p of points){cached.push(cached.at(-1)!+Number(p.cachedFx));gaps.push(gaps.at(-1)!+Number(p.exactValue===null));estimates.push(estimates.at(-1)!+Number(p.estimatedFx));}return {cached,gaps,estimates};},[points]);
 const available=useMemo(()=>{
  const known=points.filter(p=>p.exactValue!==null);
  const isolated=points.filter((p,i)=>p.exactValue!==null&&points[i-1]?.exactValue==null&&points[i+1]?.exactValue==null);
  return {count:known.length,first:known[0],missing:points.length-known.length,isolated};
 },[points]);
 const activeIndex=hover??points.length-1;
 const point=points[activeIndex];
 const comparison=selected&&selected.anchor!==selected.end?comparePoints(points,selected.anchor,selected.end):null;
 const period=useMemo(()=>points.length>1?comparePoints(points,0,points.length-1):null,[points]);
 const periodFalling=period?.available&&new Decimal(period.difference).isNegative();
 const low=selected?Math.min(selected.anchor,selected.end):0,high=selected?Math.max(selected.anchor,selected.end):0;
 const cachedCount=selected?prefix.cached[high+1]-prefix.cached[low]:prefix.cached.at(-1)??0;
 const estimateCount=selected?prefix.estimates[high+1]-prefix.estimates[low]:prefix.estimates.at(-1)??0;
 const totalEstimates=prefix.estimates.at(-1)??0;
 const gapCount=selected?prefix.gaps[high+1]-prefix.gaps[low]:0;
 const falling=comparison?comparison.available&&new Decimal(comparison.difference).isNegative():periodFalling;
 const color=falling?'#bb6058':'#46886e';
 const selectionSummary=changeSummary(comparison,currency);
 const locate=(event:React.PointerEvent<HTMLDivElement>)=>{const rect=event.currentTarget.getBoundingClientRect();return Math.max(0,Math.min(points.length-1,Math.round((event.clientX-rect.left)/rect.width*(points.length-1))));};
 const caption=comparison?(comparison.available?`${comparison.percent===null?'Percentage unavailable when the starting value is zero. ':''}${comparison.coverageChanged?'Compares displayed totals; the accounts with available balances differ between these dates. ':''}${estimateCount?`${estimateCount} day(s) use estimated FX. `:''}${gapCount?'Some days inside this range have missing values. ':''}${cachedCount?`${cachedCount} day(s) use earlier cached FX. `:''}Balance change includes FX, deposits, and withdrawals.`:'One selected date has no total to compare. Choose dates with displayed values; missing values are not treated as zero.'):[point?.fxLabel==='No conversion needed'?'':point?.fxLabel,cachedCount?`${cachedCount} day(s) in this view use earlier cached FX.`:''].filter(Boolean).join(' · ');
 function clear(){setSelected(null);setHover(null);dragAnchor.current=null;pointer.current=null;}
 if(!available.count)return <div className="main-chart"><div className="chart-empty"><TrendingUp size={38}/><h3>{points.length?'No converted values available':'No balance history'}</h3><p>{points.length?'Your balances are saved, but historical exchange rates are missing for this period. View an account in its native currency to see its balance history.':'Record a balance to show it here.'}</p>{onAddBalance&&!points.length&&<button onClick={onAddBalance}>Record a balance <ArrowUpRight size={14}/></button>}</div></div>;
 return <>
  <div className="chart-readout" aria-live="polite" aria-atomic="true">
   <div><strong className={comparison?.available?(falling?'loss':'gain'):''}>{comparison?comparison.available?<span data-testid="range-change">{selectionSummary}</span>:'No value at selected date':money(point?.exactValue??null)}</strong>
    <small>{comparison?`${comparison.first.date} → ${comparison.last.date}`:point?.date}
     {comparison?.available?` · ${money(comparison.first.exactValue)} → ${money(comparison.last.exactValue)}${comparison.partial?' · Partial totals':''}${comparison.coverageChanged?' · Account coverage changed':''}`:!comparison&&point?.missing?' · Partial total':''}{!comparison&&point?.estimatedFx?' · Estimated FX':''}{comparison&&estimateCount?' · Includes estimated FX':''}</small>
   </div>
   {selected&&<button className="icon" aria-label="Clear chart selection" onClick={clear}><X size={16}/></button>}
  </div>
  <div className="chart-period-change" aria-live="polite" aria-atomic="true">
   <span>{range==='ALL'?'All-time':range} change</span>
   <strong className={period?.available?(periodFalling?'loss':'gain'):''} data-testid="period-change">{period?.available?changeSummary(period,currency):'—'}</strong>
   <small>{period?`${period.first.date} → ${period.last.date}`:'Two dated values are needed to calculate change.'}
    {period?.available?`${period.percent===null?' · Percentage unavailable from a zero starting value':''}${period.partial?' · Partial totals':''}${period.coverageChanged?' · Account coverage changed':''}${totalEstimates?' · Includes estimated FX':''}`:period?' · An endpoint has no converted value':''}
   </small>
  </div>
  {(available.count===1||available.missing>0||totalEstimates>0)&&<div className="chart-availability" role="status">
   {totalEstimates>0&&<span>{totalEstimates} day(s) use estimated FX: the latest available API rate is applied where no historical rate exists. These values may change when the latest rate updates.</span>}
   {available.count===1&&<span>One valued day: {available.first!.date}. A line needs two adjacent days with values.</span>}
   {available.missing>0&&<span>{available.first!.date>points[0].date?`Converted history starts on ${available.first!.date}. `:''}{available.missing} day(s) cannot be valued because historical FX rates are missing. Saved balances are retained; view an account in its native currency for its balance history.</span>}
  </div>}
  <div className="main-chart interactive-chart">
   <ResponsiveContainer width="100%" height="100%" onResize={width=>setChartWidth(width)}><AreaChart data={points} margin={{left:0,right:18,top:20,bottom:0}} accessibilityLayer={false}>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.2}/><stop offset="100%" stopColor={color} stopOpacity={0}/></linearGradient></defs>
    <XAxis dataKey="date" height={30} padding={{left:0,right:0}} ticks={dateAxis.ticks} tickFormatter={dateAxis.formatTick} axisLine={false} tickLine={false} minTickGap={20}/>
    <YAxis width={axis.width} domain={axis.domain} tickFormatter={axis.formatTick} axisLine={false} tickLine={false}/>
    {comparison&&<ReferenceArea x1={comparison.first.date} x2={comparison.last.date} fill={color} fillOpacity={0.12} strokeOpacity={0}/>}
    <Area type="linear" dataKey="value" baseValue="dataMin" name="Net worth" isAnimationActive={false} stroke={color} strokeWidth={2.3} fill={`url(#${id})`} dot={available.count<60?{r:available.count===1?4:2,fill:color}:false} connectNulls={false}/>
    {available.count>=60&&available.isolated.map(p=><ReferenceDot key={p.date} x={p.date} y={p.value!} r={4} fill={color} stroke={color} ifOverflow="visible"/>)}
    {comparison&&<ReferenceLine x={comparison.first.date} stroke={color} strokeDasharray="3 3"/>}
    {point&&(hover!==null||selected)&&<ReferenceLine x={point.date} stroke={color} strokeDasharray="3 3"/>}
   </AreaChart></ResponsiveContainer>
   <div className="chart-interaction" style={{left:axis.width}} tabIndex={0} role="slider" aria-label="Chart date" aria-describedby={`${id}-help`} aria-valuemin={0} aria-valuemax={points.length-1} aria-valuenow={activeIndex} aria-valuetext={point?`${point.date}, ${money(point.exactValue)}${selectionSummary?', change '+selectionSummary:''}`:''}
    onPointerDown={event=>{if(event.button!==0)return;const index=locate(event);pointer.current=event.pointerId;dragAnchor.current=index;event.currentTarget.setPointerCapture(event.pointerId);event.currentTarget.focus({preventScroll:true});setHover(index);setSelected({anchor:index,end:index});}}
    onPointerMove={event=>{if(pointer.current===null&&selected)return;const index=locate(event);setHover(index);if(pointer.current===event.pointerId&&dragAnchor.current!==null)setSelected({anchor:dragAnchor.current,end:index});}}
    onPointerUp={event=>{if(pointer.current!==event.pointerId)return;const index=locate(event);setHover(index);setSelected(dragAnchor.current!==null&&dragAnchor.current!==index?{anchor:dragAnchor.current,end:index}:null);pointer.current=null;dragAnchor.current=null;event.currentTarget.releasePointerCapture(event.pointerId);}}
    onPointerCancel={clear}
    onLostPointerCapture={()=>{if(pointer.current!==null)clear();}}
    onPointerLeave={()=>{if(pointer.current===null&&!selected)setHover(null);}}
    onKeyDown={event=>{
     if(event.key==='Escape'){event.preventDefault();clear();return;}
     let next=activeIndex;
     if(event.key==='ArrowLeft')next--;else if(event.key==='ArrowRight')next++;else if(event.key==='Home')next=0;else if(event.key==='End')next=points.length-1;else return;
     event.preventDefault();next=Math.max(0,Math.min(points.length-1,next));setHover(next);
     setSelected(event.shiftKey?{anchor:selected?.anchor??activeIndex,end:next}:null);
    }}/>
  </div>
  <div className={caption?'chart-caption':'sr-only'} id={`${id}-help`}>
   {caption}
   <span className="sr-only">Use Left and Right arrows to inspect dates. Hold Shift to compare, Home or End to jump, and Escape to clear.</span>
  </div>
 </>;
}
