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
// Only independent descriptive fields can be merged within an existing record.
// Lifecycle, ownership, measurements, attachments and billing stay atomic.
const fields={
 projects:{name:'Naziv projekta',objectLocation:'Lokacija objekta',notes:'Opombe',deadline:'Predviden rok'},
 clients:{phone:'Telefon',email:'E-pošta',address:'Naslov'}
};
function mergeFields(base,local,remote,path,preferLocal,resolveField){
 const allowed=fields[path];
 if(!allowed||!base||!local||!remote)return null;
 // Keep an entire measurement workbook from one device. Never combine
 // individual cells, a removal, or two competing sets of measurements.
 let measurements,unsupported=false;
 const keys=new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)]);
 for(const key of keys){
  const values=[base,local,remote].map(x=>Object.hasOwn(x,key)?x[key]:undefined);
  if(equal(values[0],values[1])&&equal(values[0],values[2]))continue;
  if(path==='projects'&&key==='measurements'&&values.every(v=>v===undefined||
    (v&&typeof v==='object'&&!Array.isArray(v)))&&(!values[0]||(values[1]&&values[2]))){
   measurements=values;
   continue;
  }
  if(!Object.hasOwn(allowed,key)||values.some(v=>v!==undefined&&typeof v!=='string'))unsupported=true;
 }
 if(unsupported){
  if(path==='projects'&&!equal(local.measurements,remote.measurements))
   throw Error('SYNC_CONFLICT: skupno preveri mere in druge spremembe projekta.');
  return null;
 }
 const result=copy(base);
 if(measurements){
  const [before,mine,theirs]=measurements;
  if(preferLocal&&resolveField&&!equal(mine,theirs)&&!equal(before,mine)&&!equal(before,theirs)){
   const choice=resolveField({collection:path,id:base.id,name:base.name,key:'measurements',label:'Mere projekta',before:copy(before),mine:copy(mine),theirs:copy(theirs)});
   if(!['mine','theirs'].includes(choice))throw Error('Izberi različico mer projekta.');
   result.measurements=copy(choice==='mine'?mine:theirs);
  }else result.measurements=choose(...measurements,path+'/'+base.id+'/measurements');
 }
 for(const key of Object.keys(allowed)){
  const [before,mine,theirs]=[base,local,remote].map(x=>Object.hasOwn(x,key)?x[key]:undefined);
  let value;
  if(preferLocal&&resolveField&&!equal(mine,theirs)&&!equal(before,mine)&&!equal(before,theirs)){
   const choice=resolveField({collection:path,id:base.id,name:base.name,key,label:allowed[key],before,mine,theirs});
   if(!['mine','theirs'].includes(choice))throw Error('Izberi vrednost za polje '+allowed[key]+'.');
   value=choice==='mine'?mine:theirs;
  }else value=choose(before,mine,theirs,path+'/'+base.id+'/'+key,preferLocal);
  if(value===undefined)delete result[key];else result[key]=value;
 }
 return result;
}
function records(b,l,r,path,preferLocal,resolveField){
 const map=a=>{if(!Array.isArray(a))throw Error('Invalid collection');const m=new Map();for(const x of a){if(!x||typeof x.id!=='string'||!x.id||m.has(x.id))throw Error('Invalid record ID');m.set(x.id,x);}return m;};
 const bm=map(b),lm=map(l),rm=map(r),out=[];
 for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){
  const before=bm.get(id),mine=lm.get(id),theirs=rm.get(id);
  const concurrent=fields[path]&&!equal(mine,theirs)&&!equal(before,mine)&&!equal(before,theirs);
  const merged=concurrent?mergeFields(before,mine,theirs,path,preferLocal,resolveField):null;
  const v=merged??choose(before,mine,theirs,path+'/'+id,preferLocal);
  if(v!==undefined)out.push(v);
 }
 return out;
}
export function mergeRecords(base,local,remote,preferLocal=false,resolveField){
 const out=Object.create(null);
 for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  const b=Object.hasOwn(base,k)?base[k]:undefined,l=Object.hasOwn(local,k)?local[k]:undefined,r=Object.hasOwn(remote,k)?remote[k]:undefined;
  const v=['projects','clients','calendarTasks','shoppingList','expenses','offers','invoices'].includes(k)?records(b??[],l??[],r??[],k,preferLocal,resolveField):choose(b,l,r,k,preferLocal);
  if(['offers','invoices'].includes(k)&&Array.isArray(v)){const numbers=new Set();for(const record of v){const number=String(record.number??'').trim();if(!number)continue;const match=number.match(/^([0-9]+)-([0-9]{2})$/);const key=match?match[1].replace(/^0+(?=[0-9])/,'')+'-'+match[2]:number;if(numbers.has(key))throw Error('SYNC_CONFLICT: '+k+'/duplicate-number');numbers.add(key);}}
  if(v!==undefined)out[k]=v;
 }
 return JSON.parse(JSON.stringify(out));
}
