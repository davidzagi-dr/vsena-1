const assert=require('node:assert/strict');
module.exports=async()=>{
 const {agenda}=await import('./www/mobile-agenda.mjs');
 const now=new Date('2026-03-28T23:15:00Z');
 const invoice={id:'open',number:'004',status:'Zamuda',due:'2026-03-28'};
 const project={id:'project',deadline:'2026-04-05'};
 const data={
  projects:[project,{...project,id:'done',status:'Zaključeno'},{...project,id:'later',deadline:'2026-04-06'},
   {...project,id:'bad',deadline:'2026-02-31'},{...project,id:'late',deadline:'2026-03-27'}],
  invoices:[invoice,{...invoice,id:'paid',status:'Plačano'},{...invoice,id:'void',voidedAt:'2026-03-28'},
   {...invoice,id:'draft',number:''},{...invoice,id:'due',due:'2026-03-29'}],
  calendarTasks:[{id:'prev',date:'2026-03-28'},{id:'call',date:'2026-03-29',time:'09:45',important:true}]
 };
 assert.deepEqual(agenda(data,now).map(rows=>rows.map(r=>r.id)),[['late','open'],['call','due'],['project']]);
 assert.equal(agenda(data,now)[1][0].time,'09:45');
 assert.deepEqual(agenda({},now),[[],[],[]]);
};
