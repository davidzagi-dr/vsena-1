const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
function fixture(instant){
 const db={offers:[],invoices:[],projects:[],clients:[],calendarTasks:[],trash:[],expenses:[]};
 const context=vm.createContext({db,Date:class extends Date{constructor(){super(instant);}},
  render(){},save(){},toast(){},alert(){},confirm:()=>true});
 for(const [a,b] of [['const today=','const totalDoc='],['function nextOfferNumber','function syncProjectOffer'],
 ['function offerNumberInUse','let selectedTrashType='],['function calendarEntries','function calendarPage'],
 ['function projectFinancials','function reports'],['const sum=','function toast(']]){
  const start=source.indexOf(a),end=source.indexOf(b,start);
  assert.ok(start>=0&&end>start,a);
  vm.runInContext(source.slice(start,end),context);
 }
 for(const name of ['syncOverdueInvoices','changeDocStatus','completeProjectForPaidInvoice']){
  vm.runInContext(source.split('\n').find(l=>l.startsWith('function '+name+'(')),context);
 }
 return context;
}
test('Slovenian midnight resets offer year and uses four digits even when device runs in UTC',()=>{
 for(const [instant,date,number] of [
  ['2026-12-31T22:59:59Z','2026-12-31','0010-26'],
  ['2026-12-31T23:00:00Z','2027-01-01','0001-27'],
  ['2026-06-30T22:01:00Z','2026-07-01','0010-26']]){
  const c=fixture(instant);
  c.db.offers.push({id:'o',number:'008-26'});
  c.db.trash.push({type:'offers',data:{id:'b',number:'0009-26'}});
  assert.equal(vm.runInContext('today()',c),date);
  assert.equal(c.nextOfferNumber(),number);
  assert.equal(c.offerNumberInUse(' 009-26 '),true);
  assert.equal(c.offerNumberInUse('0008-26','o'),false);
 }
});
test('restoring legacy offers rejects number collisions despite different padding',()=>{
 const c=fixture('2026-12-20');
 c.db.offers.push({id:'o',number:'0001-26'});
 c.db.trash.push({type:'offers',data:{id:'old',number:'001-26'}});
 c.restoreFromTrash('offers','old');
 assert.equal(c.db.trash.length,1);assert.equal(c.db.offers.length,1);
});
test('only issued active invoices become overdue, paying removes just the linked project from calendar',()=>{
 const c=fixture('2026-12-31T23:01:00Z');
 const p={id:'p',deadline:'2026-12-31',status:'V izdelavi'};
 c.db.projects.push(p,{...p,id:'other'});
 c.db.offers.push({id:'o',sourceProjectId:p.id,status:'Plačano',amount:90});
 const i={id:'i',number:'001-26',sourceOfferId:'o',amount:90,status:'Poslano',due:'2026-12-31'};
 c.db.invoices.push(i,{...i,id:'draft',number:''},{...i,id:'cancel',voidedAt:'2026-12-31',status:'Storniran'});
 c.syncOverdueInvoices();
 assert.deepEqual(c.db.invoices.map(x=>x.status),['Zamuda','Poslano','Storniran']);
 assert.equal(c.calendarEntries().length,2);
 c.changeDocStatus('invoices','i','Plačano');
 assert.equal(i.paidAt,'2027-01-01');
 assert.equal(c.db.offers[0].status,'Potrjeno');
 assert.equal(c.projectFinancials(p).revenue,90);
 assert.equal(p.status,'Zaključeno');
 assert.equal(c.calendarEntries().length,1);assert.equal(c.calendarEntries()[0].id,'other');
});
