'use client';
import {Rate, convert, exchangeRatio, formatMoney, rateIsStale} from '@/lib/model';

export default function ConversionPreview({amount,from,to,rate,refreshing,warning}:{amount:string;from:string;to:string;rate?:Rate;refreshing:boolean;warning:string}){
 const raw=amount.replaceAll(',','').replace(/\.$/,'');
 const ratio=exchangeRatio(from,to,rate);
 const value=raw&&/^\d+(\.\d+)?$/.test(raw)?convert(raw,from,rate,to):null;
 const same=from===to;
 const stale=!!rate&&rateIsStale(rate);
 return <div className="balance-conversion" aria-live="polite" aria-atomic="true">
   <div className="balance-converted-value">{ratio===null?`Conversion to ${to} unavailable`:value===null?`— ${to}`:`≈ ${formatMoney(value.toString(),to)} ${to==='USD'||to==='VND'||to==='KRW'?to:''}`}</div>
   <small>{same?'Same currency · no conversion needed':ratio!==null?`1 ${from} = ${ratio.toSignificantDigits(8).toFixed()} ${to}`:`No ${from} → ${to} rate available.`}</small>
   {!same&&<small className={stale||warning?'conversion-warning':''}>{refreshing?'Checking latest daily rates…':rate?`${rate.source==='Manual'?'Manual override':'Daily API rate'} · ${rate.date}${stale?' · Outdated — cached rate':''}`:'No cached rate'}{warning&&!refreshing?` · ${warning}`:''}</small>}
 </div>;
}
