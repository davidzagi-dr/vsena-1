const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
function section(first,next){
 const a=source.indexOf(first),b=source.indexOf(next,a);
 assert.ok(a>=0&&b>a, first);
 return source.slice(a,b);
}
test('Police: površina in rob samo pri popolnih vrsticah',()=>{
 const context={};
 vm.runInNewContext(section('function n(v)','function sheet(t)')+section('function shelfRow(r)','window.zagorcMaterialPrice='),context);
 const rows=[{length:'125,5',width:20,qty:2},{length:100,width:'',qty:3},{length:60,width:0,qty:2},{length:90,width:10,qty:-1}];
 const totals=context.shelfTotals({rows,surface:110,edge:10});
 assert.equal(totals.area,0.502);
 assert.equal(totals.edge,2.51);
 assert.equal(totals.cost.toFixed(2),'80.32');
});
test('Tisk izmer ne shranjuje ponudbe in vsaka predloga dobi svojo stran',()=>{
 const print=section('function printProjectMeasurements(','function saveProjectMeasurements(');
 assert.doesNotMatch(print,/if\(useDraft\)saveProjectMeasurements/);
 assert.match(print,/class="print-page"/);
 assert.match(section('async function zgMeasurementPages','async function zgHtmlPdf'),/body > \.print-page/);
});
test('Priponka uporablja naslovnika dokumenta tudi ob drugačnem imenu v imeniku',()=>{
 const context={db:{clients:[{id:'a',name:'Imenik'}]}};
 vm.runInNewContext(source.split('\n').find(line=>line.startsWith('function mailClientName(')),context);
 assert.equal(context.mailClientName({client:'a',offerClientName:'Dokument'}),'Dokument');
 assert.equal(context.mailClientName({client:'a'}),'Imenik');
});
test('Izračun projekta uporabi celotne mere in ohrani že plačano ponudbo',()=>{
 const context={window:{},db:{offers:[],invoices:[]},today:()=>'2026-12-22',id:()=>'test',nextOfferNumber:()=>'0001-26',sum:(rows,fn)=>rows.reduce((s,x)=>s+fn(x),0)};
 const line=prefix=>source.split('\n').find(x=>x.startsWith(prefix));
 vm.runInNewContext([
 line('function projectMaterialPrice('),line('function n(v)'),line('function discountedNet('),
 'const stoneRates={};',section('const shelfDefaults=', 'function renderShelves('),
 line('function measurementGrandTotal('),'window.zagorcMeasurementPrice=measurementGrandTotal;',
 section('function syncProjectOffer(', 'function submitSimple(')
 ].join('\n'),context);
 const project={id:'p',measurements:{'POLICE ena debelina':{rows:[{length:100,width:20,qty:2}],impalaCells:{vatRate:'9.5'}}}};
 context.syncProjectOffer(project);
 const offer=context.db.offers[0];
 assert.equal(offer.amount,64);
 assert.equal(offer.vat,9.5);
 offer.discount=10;
 context.syncProjectOffer(project);
 assert.equal(offer.amount,57.6);
 offer.status='Plačano';
 project.measurements['POLICE ena debelina'].shelfSections[0].rows[0].length=200;
 context.syncProjectOffer(project);
 assert.equal(offer.amount,57.6);
});
