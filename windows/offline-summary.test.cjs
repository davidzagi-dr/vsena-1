const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('home and paid detail count linked payments once and use reverse-charge amounts',()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const lines=source.split('\n');
 const db={invoices:[
  {id:'i1',status:'Plačano',sourceOfferId:'linked',amount:100,vat:22,taxMode:'reverse',date:'2026-12-01'},
  {id:'i2',status:'Plačano',amount:100,vat:9.5,date:'2026-12-01'}
 ],offers:[{id:'linked',status:'Plačano',amount:100},{id:'independent',status:'Plačano',amount:50}],projects:[],expenses:[]};
 const context=vm.createContext({db,fmt:n=>'€'+Number(n).toFixed(2),sum:(items,fn)=>items.reduce((a,x)=>a+fn(x),0),today:()=>'2026-12-01',
   listRows:()=>'',esc:String,dateFmt:String,findClient:()=>'',status:()=>'',calendarEntries:()=>[]});
 vm.runInContext(source.match(/const totalDoc=.*?;/)[0]+source.slice(source.indexOf('function paidOffersOutsideInvoices('),source.indexOf('function summaryPage(kind)'))+
   lines.find(l=>l.startsWith('function summaryPage(kind)'))+'\n'+lines.find(l=>l.startsWith('function home()')),context);
 assert.match(context.home(),/€259\.50/);
 assert.match(context.summaryPage('summary-paid'),/€259\.50/);
 assert.match(context.summaryPage('summary-paid-offers'),/€150\.00/);
});
