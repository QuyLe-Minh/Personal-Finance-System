'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Account, Entry, Rate, formatMoney, latest, today } from '@/lib/model';

import ConversionPreview from './conversion-preview';

// Keep the amount as text, including cents and a trailing decimal while typing.
function groupAmount(value: string) {
  const [whole, fraction] = value.replaceAll(',', '').split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction === undefined ? '' : `.${fraction}`);
}
function iso(date: Date) { return date.toISOString().slice(0, 10); }
function dateLabel(date: string) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

function EffectiveDate({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [month, setMonth] = useState(initial.slice(0, 7));
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    let pointerInside = false;
    let focusCheck: number | undefined;
    const contains = (target: EventTarget | null) => target instanceof Node && !!container.current?.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      pointerInside = contains(event.target);
      if (!pointerInside) setOpen(false);
    };
    // Safari can focus the dialog, not the clicked button, between pointerdown
    // and click. Keep the calendar mounted until its day/shortcut click runs.
    const onFocusIn = (event: FocusEvent) => {
      if (!pointerInside && !contains(event.target)) setOpen(false);
    };
    const onFocusOut = () => {
      if (pointerInside) return;
      if (focusCheck !== undefined) cancelAnimationFrame(focusCheck);
      // Tabbing into browser chrome can blur without a subsequent focusin.
      focusCheck = requestAnimationFrame(() => {
        if (!contains(document.activeElement)) setOpen(false);
      });
    };
    const resetPointer = () => { pointerInside = false; };
    const onKeyDown = (event: KeyboardEvent) => {
      resetPointer();
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    // Touch browsers may move focus after pointerup but before the click.
    document.addEventListener('click', resetPointer, true);
    document.addEventListener('pointercancel', resetPointer, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('click', resetPointer, true);
      document.removeEventListener('pointercancel', resetPointer, true);
      document.removeEventListener('keydown', onKeyDown, true);
      if (focusCheck !== undefined) cancelAnimationFrame(focusCheck);
    };
  }, [open]);
  const limit = today();
  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(`${month}-01T00:00:00Z`);
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const yesterday = iso(new Date(Date.parse(`${limit}T00:00:00Z`) - 86400000));
  function pick(date: string) { setValue(date); setOpen(false); trigger.current?.focus(); }
  function moveMonth(delta: number) { setMonth(iso(new Date(Date.UTC(year, monthNumber - 1 + delta, 1))).slice(0, 7)); }
  function focusDate(date: string) {
    if (date > limit) return;
    setMonth(date.slice(0, 7));
    requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)?.focus());
  }
  return <div className="effective-date" ref={container}>
    <label id="effective-date-label">Effective date</label>
    <input type="hidden" name="date" value={value}/>
    <button type="button" ref={trigger} className="date-trigger" aria-labelledby="effective-date-label selected-date" aria-expanded={open} aria-controls="balance-calendar" onClick={() => { setMonth(value.slice(0, 7)); setOpen(!open); }}>
      <CalendarDays size={18}/><span id="selected-date">{dateLabel(value)}</span>
      {value === limit && <span className="date-today">Today</span>}<ChevronDown size={15}/>
    </button>
    {open && <div className="balance-calendar" id="balance-calendar" ref={panel} role="group" aria-label="Choose effective date">
      <div className="calendar-heading">
        <button type="button" className="icon" aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={17}/></button>
        <div className="calendar-month-selectors">
          <select aria-label="Calendar month" value={monthNumber} onChange={e => setMonth(`${year}-${e.target.value.padStart(2, '0')}`)}>
            {Array.from({length: 12}, (_, i) => <option key={i} value={i + 1}>{new Intl.DateTimeFormat('en', {month: 'long', timeZone: 'UTC'}).format(new Date(Date.UTC(2000, i, 1)))}</option>)}
          </select>
          <select aria-label="Calendar year" value={year} onChange={e => setMonth(`${e.target.value}-${String(monthNumber).padStart(2, '0')}`)}>
            {Array.from({length: Number(limit.slice(0, 4)) - Math.min(1900, year) + 1}, (_, i) => Number(limit.slice(0, 4)) - i).map(y => <option key={y}>{y}</option>)}
          </select>
        </div>
        <button type="button" className="icon" aria-label="Next month" disabled={month >= limit.slice(0, 7)} onClick={() => moveMonth(1)}><ChevronRight size={17}/></button>
      </div>
      <div className="calendar-days">
        {['Mo','Tu','We','Th','Fr','Sa','Su'].map(day => <span className="weekday" key={day}>{day}</span>)}
        {Array.from({length: offset}, (_, i) => <span key={`blank-${i}`}/>)}
        {Array.from({length}, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`;
          return <button type="button" key={date} data-date={date} aria-label={dateLabel(date)} aria-pressed={date === value} aria-current={date === limit ? 'date' : undefined} disabled={date > limit} className={`${date === value ? 'chosen' : ''} ${date === limit ? 'calendar-today' : ''}`} onClick={() => pick(date)} onKeyDown={event => {
            const shifts: Record<string, number> = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -((offset + i) % 7), End: 6 - ((offset + i) % 7)};
            if (event.key in shifts) { event.preventDefault(); focusDate(iso(new Date(Date.parse(`${date}T00:00:00Z`) + shifts[event.key] * 86400000))); }
          }}>{i + 1}</button>;
        })}
      </div>
      <div className="calendar-shortcuts"><button type="button" onClick={() => pick(limit)}>Today</button><button type="button" onClick={() => pick(yesterday)}>Yesterday</button><span>Seoul time</span></div>
    </div>}
  </div>;
}

export default function BalanceForm({ accounts, account, entries, entry, busy, error, reportingCurrency, rate, refreshing, fxWarning, onSave }: {
  accounts: Account[]; account: Account; entries: Entry[]; entry?: Entry; busy: boolean; error: string;
  reportingCurrency: string; rate?: Rate; refreshing: boolean; fxWarning: string;
  onSave: (form: FormData) => Promise<void>;
}) {
  const [accountId, setAccountId] = useState(account.id);
  const [amount, setAmount] = useState(groupAmount(entry?.amount ?? ''));
  const [notesOpen, setNotesOpen] = useState(Boolean(entry?.notes));
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const currency = accounts.find(a => a.id === accountId)?.currency ?? account.currency;
  const asOf = today();
  const previous = useMemo(() => latest(entries, accountId, asOf), [entries, accountId, asOf]);
  useLayoutEffect(() => {
    if (caret.current !== null) { input.current?.setSelectionRange(caret.current, caret.current); caret.current = null; }
  }, [amount]);
  function updateAmount(raw: string, position: number) {
    if (!/^[\d,]*(?:\.\d{0,4})?$/.test(raw)) return;
    const count = raw.slice(0, position).replaceAll(',', '').length;
    const formatted = groupAmount(raw);
    let index = 0, seen = 0;
    while (index < formatted.length && seen < count) { if (formatted[index] !== ',') seen++; index++; }
    caret.current = index;
    setAmount(formatted);
  }
  return <form className="balance-form" onSubmit={async event => { event.preventDefault(); await onSave(new FormData(event.currentTarget)); }}>
    <label>Account<select aria-label="Account" name="accountId" value={accountId} disabled={!!entry} onChange={e => setAccountId(e.target.value)}>{accounts.map(a => <option value={a.id} key={a.id}>{a.name} ({a.currency})</option>)}</select>{entry && <input type="hidden" name="accountId" value={accountId}/>}</label>
    {!entry && <div className="balance-previous" role="status" aria-label="Previous balance" aria-atomic="true">
      <span>Previous balance</span>
      {previous ? <><strong>{formatMoney(previous.amount, currency)} <small>{currency}</small></strong><small>As of {dateLabel(previous.date)}</small></> : <strong>No previous balance recorded</strong>}
    </div>}
    <label htmlFor="balance-amount">Total balance</label>
    <div className="balance-amount-field">
      <input ref={input} id="balance-amount" autoFocus name="amount" required inputMode="decimal" autoComplete="off" placeholder="0" value={amount} aria-describedby="balance-currency" onChange={e => updateAmount(e.target.value, e.target.selectionStart ?? e.target.value.length)} onKeyDown={e => {
        const start = e.currentTarget.selectionStart ?? 0, end = e.currentTarget.selectionEnd ?? start;
        if (start !== end) return;
        if (e.key === 'Backspace' && amount[start - 1] === ',') { e.preventDefault(); updateAmount(amount.slice(0, start - 2) + amount.slice(start), start - 2); }
        if (e.key === 'Delete' && amount[start] === ',') { e.preventDefault(); updateAmount(amount.slice(0, start) + amount.slice(start + 2), start); }
      }}/>
      <span id="balance-currency" className="balance-currency">{currency}</span>
    </div>
    <ConversionPreview amount={amount} from={currency} to={reportingCurrency} rate={rate} refreshing={refreshing} warning={fxWarning}/>
    <EffectiveDate initial={entry?.date ?? today()}/>
    <button type="button" className="note-toggle" aria-expanded={notesOpen} aria-controls="balance-notes" onClick={() => setNotesOpen(!notesOpen)}>{notesOpen ? <ChevronDown size={14}/> : <Plus size={14}/>} {notesOpen ? 'Note (optional)' : 'Add a note'}</button>
    <div id="balance-notes" hidden={!notesOpen}><label className="sr-only" htmlFor="balance-note">Notes (optional)</label><textarea id="balance-note" name="notes" maxLength={2000} defaultValue={entry?.notes} placeholder="e.g. Added savings or moved funds"/></div>
    <p className="hint">The latest update becomes this date’s closing balance. Earlier entries stay in your history.</p>
    {error && <p role="alert" className="loss">{error}</p>}
    <button className="primary balance-save" disabled={busy}>{busy ? 'Saving…' : 'Save balance'}</button>
  </form>;
}
