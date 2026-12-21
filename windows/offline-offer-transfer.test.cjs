const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
function fixture(){
 const db={offers:[],invoices:[]},opened=[];
 const ctx=vm.createContext({db,window:{zagorcMeasurementPrice:(s,vat)=>{
  assert.equal(vat,false);return s['PRAZEN LIST'].price;
 }},clone:structuredClone,id:()=>String(db.offers.length+db.invoices.length+1),today:()=>'2026-12-21',
 nextOfferNumber:()=>'0001-26',save(){},toast(){},openDoc:(type,id)=>opened.push([type,id])});
 for(const [name,next] of [['syncProjectOffer','function submitSimple'],['convert','function zagorcOfferCompany'],
  ['discountedNet','const ZAGORC_PRICE_LIST_2026']]){
  const start=source.indexOf('function '+name+'('),end=source.indexOf(next,start);
  assert.ok(start>=0&&end>start);
  vm.runInContext(source.slice(start,end),ctx);
 }
 vm.runInContext(source.match(/const sum=.{1,150}?;/)[0],ctx);
 const p={id:'p',client:'c',name:'Police',measurements:{'PRAZEN LIST':{price:100,vatRate:9.5}}};
 ctx.syncProjectOffer(p);
 const offer=db.offers[0];
 offer.discount=10;
 offer.items.push({desc:'Montaža',unit:'h',qty:3,price:25});
 p.measurements['PRAZEN LIST'].price=125;
 ctx.syncProjectOffer(p);
 return {ctx,db,offer,p,opened};
}
test('updating measurements retains extra work, discount and VAT on a linked draft',()=>{
 const {db,offer}=fixture();
 assert.equal(db.offers.length,1);
 assert.equal(offer.amount,180);assert.equal(offer.vat,9.5);
 assert.equal(offer.items[0].price,125);
 assert.equal(offer.items[1].desc,'Montaža');
});
test('multi-line transfer preserves prices and references, never inherits paid date or issues a number',()=>{
 const {ctx,db,offer,opened}=fixture();
 offer.status='Plačano';offer.paidAt='2026-12-20';
 ctx.convert(offer.id);
 const invoice=db.invoices[0];
 assert.equal(invoice.number,'');assert.equal(invoice.status,'Osnutek');assert.equal(invoice.paidAt,undefined);
 assert.equal(invoice.sourceOfferId,offer.id);assert.equal(invoice.sourceProjectId,'p');
 assert.equal(invoice.client,'c');assert.equal(invoice.amount,180);
 assert.equal(invoice.vat,9.5);assert.equal(invoice.discount,10);
 assert.equal(invoice.items[0].desc,'Narejeno po ponudbi št. 0001-26 – Police');
 assert.deepEqual(invoice.items[1],offer.items[1]);
 invoice.items[1].qty=6;
 ctx.convert(offer.id,'summary');
 assert.equal(offer.items[1].qty,3);assert.equal(db.invoices.length,1);
 assert.equal(invoice.items[1].qty,6);assert.deepEqual(opened.at(-1),['invoices',invoice.id]);
});
test('summary applies discount exactly once including free work',()=>{
 for(const discount of [10,100]){
  const {ctx,db,offer}=fixture();
  offer.discount=discount;offer.vat=22;
  ctx.convert(offer.id,'summary');
  const invoice=db.invoices[0];
  assert.equal(invoice.items.length,1);assert.equal(invoice.discount,0);
  assert.equal(invoice.items[0].price,discount===10?180:0);
  assert.equal(invoice.vat,22);
 }
});
test('paid, confirmed or invoiced offers stay unchanged when measurements change',()=>{
 for(const status of ['Plačano','Potrjeno','Osnutek']){
  const {ctx,db,offer,p}=fixture();
  offer.status=status;
  if(status==='Osnutek')db.invoices.push({number:'001-26',sourceOfferId:offer.id});
  p.measurements['PRAZEN LIST'].price=700;
  ctx.syncProjectOffer(p);
  assert.equal(offer.amount,180);assert.equal(offer.items[0].price,125);
 }
});
