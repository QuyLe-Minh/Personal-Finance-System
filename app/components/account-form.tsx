'use client';
import {useState} from 'react';
import {Account, Rate, exchangeRatio} from '@/lib/model';
import {currencies, preferredCurrencies, currencyName} from '@/lib/currencies';

export default function AccountForm({account, hasHistory, rate, reportingCurrency, busy, error, onSave}:{account?:Account;hasHistory:boolean;rate?:Rate;reportingCurrency:string;busy:boolean;error:string;onSave:(account:Account)=>Promise<void>}) {
  const [currency,setCurrency]=useState(account?.currency??'USD');
  return <form className="account-form" onSubmit={async event=>{event.preventDefault();const form=new FormData(event.currentTarget);await onSave({...account,id:account?.id??'',name:String(form.get('name')),currency,archived:account?.archived??false});}}>
    <label htmlFor="account-currency">Currency</label>
    <div className="preferred-currencies">{preferredCurrencies.map(code=><button type="button" key={code} aria-pressed={currency===code} disabled={hasHistory} className={currency===code?'selected':''} onClick={()=>setCurrency(code)}><strong>{code}</strong><small>{currencyName(code)}</small></button>)}</div>
    <select id="account-currency" value={currency} disabled={hasHistory} onChange={e=>setCurrency(e.target.value)}><optgroup label="Preferred">{preferredCurrencies.map(code=><option key={code} value={code}>{code} — {currencyName(code)}</option>)}</optgroup><optgroup label="Other currencies">{currencies.filter(code=>!preferredCurrencies.includes(code)).map(code=><option key={code} value={code}>{code} — {currencyName(code)}</option>)}</optgroup></select>
    {hasHistory&&<p className="hint">Currency is fixed once this account has balance history.</p>}
    {exchangeRatio(currency,reportingCurrency,rate)===null&&<p className="hint">No cached {currency} → {reportingCurrency} rate. You can save native balances; conversion needs an API rate or a manual override in Settings.</p>}
    <label htmlFor="account-name">Account name</label><input id="account-name" name="name" maxLength={100} required defaultValue={account?.name} placeholder="e.g. Bank, Fund, Savings" autoComplete="off"/>
    {error&&<p role="alert" className="loss">{error}</p>}
    <button className="primary balance-save" disabled={busy}>{busy?'Saving…':'Save account'}</button>
  </form>;
}
