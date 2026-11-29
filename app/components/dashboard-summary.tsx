'use client';

import {ChevronRight} from 'lucide-react';
import {Account,Dataset,formatMoney,valuation} from '@/lib/model';

export default function DashboardSummary({data,values,onOpenAccount,onAccounts,onHistory}:{
 data:Dataset;
 values:ReturnType<typeof valuation>['values'];
 onOpenAccount:(account:Account)=>void;
 onAccounts:()=>void;
 onHistory:()=>void;
}){
 const currency=data.settings.reportingCurrency;
 const recent=[...data.entries].sort((a,b)=>b.sequence-a.sequence).slice(0,5);
 return <div className="dashboard-summaries">
  <section className="card summary-panel" aria-labelledby="account-summary-heading">
   <div className="section-title">
    <h2 id="account-summary-heading">Accounts <span className="count">{values.length}</span></h2>
    <button className="text" onClick={onAccounts}>View all accounts <ChevronRight size={14}/></button>
   </div>
   <div className="summary-list">
    {values.map(({account,entry,value})=><button className="summary-row" key={account.id} aria-haspopup="dialog" onClick={()=>onOpenAccount(account)}>
     <span className="summary-identity"><strong>{account.name}</strong><small>{account.currency}</small></span>
     <span className="summary-amount"><strong>{entry?formatMoney(entry.amount,account.currency):'No balance yet'}</strong><small>{entry?value===null?'FX unavailable':`≈ ${formatMoney(value,currency)} · ${currency}`:'No balance recorded'}</small></span>
     <ChevronRight size={15} aria-hidden="true"/>
    </button>)}
    {!values.length&&<p className="summary-empty">No active accounts. Add or restore an account in Accounts.</p>}
   </div>
  </section>
  <section className="card summary-panel" aria-labelledby="recent-updates-heading">
   <div className="section-title">
    <h2 id="recent-updates-heading">Recent updates</h2>
    <button className="text" onClick={onHistory}>View full history <ChevronRight size={14}/></button>
   </div>
   <div className="summary-list">
    {recent.map(entry=>{
     const account=data.accounts.find(a=>a.id===entry.accountId)!;
     return <button className="summary-row" key={entry.id} aria-haspopup="dialog" onClick={()=>onOpenAccount(account)}>
      <span className="summary-identity"><strong>{account.name}</strong><small>Effective {entry.date}{account.archived?' · Archived':''}</small></span>
      <span className="summary-amount"><strong>{formatMoney(entry.amount,account.currency)}</strong><small>{account.currency}</small></span>
      <ChevronRight size={15} aria-hidden="true"/>
     </button>;
    })}
    {!recent.length&&<p className="summary-empty">No balance updates yet. {values.length?'Use Update balance to record your first entry.':'Add an account to start recording balances.'}</p>}
   </div>
  </section>
 </div>;
}
