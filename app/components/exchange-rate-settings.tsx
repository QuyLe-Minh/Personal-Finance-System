'use client';

import {RefreshCw} from 'lucide-react';
import {Rate,rateIsStale} from '@/lib/model';

const checkedAt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});

export default function ExchangeRateSettings({rate,hasOverride,busy,onRefresh,onAutomatic}:{rate?:Rate;hasOverride:boolean;busy:boolean;onRefresh:()=>void;onAutomatic:()=>void}){
 const stale=rate&&rateIsStale(rate);
 const status=hasOverride?'Custom rates active':!rate?'Waiting for rates':stale?'Using saved rates':'Automatic daily updates';
 return <section className="card exchange-settings" aria-labelledby="exchange-settings-title">
  <h2 id="exchange-settings-title">Exchange rates</h2>
  <div className={`exchange-status${hasOverride||stale||!rate?' needs-attention':''}`}><i aria-hidden="true"/>{status}</div>
  <p>Rates are fetched automatically for your reporting currency. No rate entry is needed.</p>
  {hasOverride&&<div className="exchange-override" role="status"><strong>A custom rate is overriding automatic rates.</strong><p>Switch back to use the latest saved provider rates. Your balances and historical rate records will be kept.</p><button className="primary" disabled={busy} onClick={onAutomatic}>Use automatic rates</button></div>}
  {rate?<dl className="exchange-details"><div><dt>Rate date</dt><dd>{rate.date}</dd></div><div><dt>{rate.source==='Manual'?'Custom rate saved':'Last checked (Seoul)'}</dt><dd>{checkedAt.format(new Date(rate.fetchedAt))}</dd></div></dl>:<p>No rates have been saved yet. Refresh to try fetching them.</p>}
  {!hasOverride&&stale&&<p className="hint">The next daily update is overdue. Saved rates remain in use until a refresh succeeds.</p>}
  <div className="actions"><button disabled={busy} onClick={onRefresh}><RefreshCw size={15}/> Refresh rates</button></div>
  <p className="hint">Free daily updates while the app server is running. If it is stopped or the Mac is asleep, updates resume when it runs again.</p>
 </section>;
}
