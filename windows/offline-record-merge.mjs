// Synthetic-data prototype. Financial documents and other fields are atomic.
const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
export function equal(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const k=Object.keys(a);return k.length===Object.keys(b).length&&k.every(x=>Object.hasOwn(b,x)&&equal(a[x],b[x]));
}
function choose(b,l,r,path,preferLocal=false){
 if(equal(l,r))return copy(l);
 if(equal(b,l))return copy(r);
 if(equal(b,r))return copy(l);
 if(preferLocal&&!['offers','invoices'].includes(path.split('/')[0]))return copy(l);
 throw Error('SYNC_CONFLICT: '+path);
}
function records(b,l,r,path,preferLocal){
 const map=a=>{if(!Array.isArray(a))throw Error('Invalid collection');const m=new Map();for(const x of a){if(!x||typeof x.id!=='string'||!x.id||m.has(x.id))throw Error('Invalid record ID');m.set(x.id,x);}return m;};
 const bm=map(b),lm=map(l),rm=map(r),out=[];
 for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){
  const v=choose(bm.get(id),lm.get(id),rm.get(id),path+'/'+id,preferLocal);
  if(v!==undefined)out.push(v);
 }
 return out;
}
export function mergeRecords(base,local,remote,preferLocal=false){
 const out=Object.create(null);
 for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  const b=Object.hasOwn(base,k)?base[k]:undefined,l=Object.hasOwn(local,k)?local[k]:undefined,r=Object.hasOwn(remote,k)?remote[k]:undefined;
  const v=['projects','clients','calendarTasks','shoppingList','expenses','offers','invoices'].includes(k)?records(b??[],l??[],r??[],k,preferLocal):choose(b,l,r,k,preferLocal);
  if(['offers','invoices'].includes(k)&&Array.isArray(v)){const numbers=new Set();for(const record of v){const number=String(record.number??'').trim();if(!number)continue;const match=number.match(/^([0-9]+)-([0-9]{2})$/);const key=match?match[1].replace(/^0+(?=[0-9])/,'')+'-'+match[2]:number;if(numbers.has(key))throw Error('SYNC_CONFLICT: '+k+'/duplicate-number');numbers.add(key);}}
  if(v!==undefined)out[k]=v;
 }
 return JSON.parse(JSON.stringify(out));
}
