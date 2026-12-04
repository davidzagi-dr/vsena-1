const assert=require("node:assert/strict");
function mergeBusiness(base,local,remote){
 const eq=(a,b)=>a===b||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.prototype.hasOwnProperty.call(b,k)&&eq(a[k],b[k])));
 const fail=()=>{throw Error('SYNC_CONFLICT')};
 const merge=(b,l,r)=>{if(eq(l,b))return r;if(eq(r,b)||eq(l,r))return l;fail();};
 const out={...remote};
 for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
 const b=base[k],l=local[k],r=remote[k];
 if(eq(l,b)||eq(r,b)||eq(l,r)){const v=merge(b,l,r);if(v===undefined)delete out[k];else out[k]=v;continue;}
 if(!['projects','clients','offers','invoices','expenses','calendarTasks','shoppingList'].includes(k)||![b,l,r].every(a=>Array.isArray(a)&&a.every(x=>x&&typeof x.id==='string')&&new Set(a.map(x=>x.id)).size===a.length))fail();
 const bm=new Map(b.map(x=>[x.id,x])),lm=new Map(l.map(x=>[x.id,x])),rm=new Map(r.map(x=>[x.id,x]));
 out[k]=[];for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){let lv=lm.get(id),rv=rm.get(id);if(k==='offers'&&!bm.has(id)&&lv&&rv&&eq({...lv,number:rv.number},rv))lv=rv;const v=merge(bm.get(id),lv,rv);if(v!==undefined)out[k].push(v);}
 }
 for(const k of ['offers','invoices']){const list=out[k]||[],norm=n=>String(n).replace(/^0+(?=\d)/,'');const used=new Set();const remoteIds=new Set((remote[k]||[]).map(x=>x.id));const baseIds=new Set((base[k]||[]).map(x=>x.id));for(const x of [...list].sort((a,b)=>Number(remoteIds.has(b.id))-Number(remoteIds.has(a.id)))){if(!x.number)continue;let n=norm(x.number);if(used.has(n)){if(k!=='offers'||remoteIds.has(x.id)||baseIds.has(x.id)||!['Osnutek',''].includes(x.status||''))fail();const m=String(x.number).match(/^(\d+)-(\d{2})$/);if(!m)fail();let max=0;for(const y of list){const z=String(y.number||'').match(/^(\d+)-(\d{2})$/);if(z&&z[2]===m[2])max=Math.max(max,Number(z[1]));}x.number=String(max+1).padStart(3,'0')+'-'+m[2];n=norm(x.number);}used.add(n);}}
 return out;
}

const base={projects:[],clients:[],offers:[],invoices:[]};
const copy=x=>JSON.parse(JSON.stringify(x));
let l=copy(base),r=copy(base);l.projects.push({id:"a",name:"A"});r.projects.push({id:"b",name:"B"});assert.deepEqual(mergeBusiness(base,l,r).projects.map(x=>x.id).sort(),["a","b"]);
const b={...base,projects:[{id:"a",name:"Original"}]};l=copy(b);r=copy(b);l.projects[0].name="Local";r.projects[0].name="Remote";assert.throws(()=>mergeBusiness(b,l,r),/SYNC_CONFLICT/);
l=copy(b);r=copy(b);l.projects=[];r.projects[0].name="Remote";assert.throws(()=>mergeBusiness(b,l,r),/SYNC_CONFLICT/);
l=copy(base);r=copy(base);l.invoices=[{id:"a",number:"001-26"}];r.invoices=[{id:"b",number:"001-26"}];assert.throws(()=>mergeBusiness(base,l,r),/SYNC_CONFLICT/);
l=copy(base);r=copy(base);l.offers=[{id:"a",number:"001-26",status:"Osnutek"}];r.offers=[{id:"b",number:"001-26",status:"Osnutek"}];assert.equal(new Set(mergeBusiness(base,l,r).offers.map(x=>x.number)).size,2);
console.log("5 sync tests passed");
