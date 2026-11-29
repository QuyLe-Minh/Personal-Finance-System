"""Run against an isolated test server: python3 tests/http-check.py."""
import json, os, urllib.request, urllib.error
BASE=os.environ.get('FINANCE_TEST_URL','http://127.0.0.1:3197')
def request(payload=None,path='/api/data',headers=None):
    r=urllib.request.Request(BASE+path,data=json.dumps(payload).encode() if payload else None,headers=headers or ({'Content-Type':'application/json'} if payload else {}))
    with urllib.request.urlopen(r,timeout=20) as f:return f.status,f.read()
def post(p):return json.loads(request(p)[1])['data']
assert request(path='/')[0]==200
initial=json.loads(request()[1]);d=initial['data'];assert len(d['accounts'])==5 and not d['entries']
assert any(r['source']=='ExchangeRate-API' for r in d['rates']),initial
vnd=next(a for a in d['accounts'] if a['currency']=='VND');krw=next(a for a in d['accounts'] if a['currency']=='KRW');usd=next(a for a in d['accounts'] if a['currency']=='USD')
for a,value in [(vnd,'150,000,000'),(krw,'0'),(usd,'1,234.56')]:
    d=post({'action':'entry','accountId':a['id'],'amount':value,'date':'2026-01-01','notes':'integration test'})
assert len(d['entries'])==3
entry=d['entries'][0]
d=post({'action':'entry','id':entry['id'],'accountId':entry['accountId'],'amount':'160000000','date':'2026-01-01','notes':'edited'})
assert next(e for e in d['entries'] if e['id']==entry['id'])['amount']=='160000000'
backup=json.loads(request(path='/api/data?export=json')[1]);assert backup==d
csv=request(path='/api/data?export=csv')[1].decode();assert '160000000' in csv
post({'action':'removeEntry','id':entry['id']})
restored=post({'action':'import','data':backup,'confirm':'REPLACE'});assert restored==backup
try:request({'action':'entry','accountId':krw['id'],'amount':'1.5','date':'2026-01-01'})
except urllib.error.HTTPError as e:assert e.code==400
else:raise AssertionError('fractional KRW accepted')
try:request({'action':'settings','reportingCurrency':'USD'},headers={'Content-Type':'application/json','Origin':'https://attacker.example'})
except urllib.error.HTTPError as e:assert e.code==400
else:raise AssertionError('Cross-origin request accepted')
post({'action':'import','data':initial['data'],'confirm':'REPLACE'})
assert not json.loads(request()[1])['data']['entries']
print('PASS: page, live FX, VND/KRW/USD persistence, edits, CSV, JSON restore, validation, cross-origin rejection; temporary balances cleaned.')
