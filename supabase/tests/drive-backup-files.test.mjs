import assert from 'node:assert/strict';
import test from 'node:test';
import {backup} from '../functions/drive-backup/backup.ts';

const google='https://www.googleapis.com';
const folderMime='application/vnd.google-apps.folder';
const syntheticToken='fixture-bearer-not-a-google-token';
const runId='11111111-0000-4000-8000-000000000001';
const ok=data=>({data,error:null});
const json=(data,status=200)=>Response.json(data,{status});
const pdf=label=>Buffer.from('%PDF-1.4\n% synthetic cached print: '+label+'\n%%EOF\n','ascii');
const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
const imagePath='p/photo_0_'+Buffer.from('Izmera č.png').toString('hex');

function harness(overrides={}){
 const storage=new Map(),index=new Map(),pins=new Map(),sessions=new Map(),checkpoints=[],mutations=[];
 const files=new Map([['root',{id:'root',name:'Existing backup',mimeType:folderMime}]]);
 let serial=0,revision=1,changeDuringRun=false;
 const data={clients:[{id:'c',name:'Fixture client'}],projects:[{id:'p',name:'Fixture project',measurements:{sheet:{qty:2}}}],
  offers:[{id:'o',number:'1-26'}],invoices:[{id:'i',number:'001-26'}],trash:[]};
 const put=(path,bytes,type,version='1')=>storage.set(path,{path,bytes,type,version,size:bytes.length});
 put(imagePath,photo,'image/png');
 for(const [kind,id] of [['offers','o'],['invoices','i'],['projects','p']])put('backup-prints/'+kind+'/'+id+'.pdf',pdf(kind+' 1'),'application/pdf');
 function snapshot(){
  const capture=path=>Array.from(storage.values()).filter(v=>v.path.startsWith(path)).map(({bytes,...manifest})=>manifest);
  return structuredClone({revision,data,attachments:capture('p/'),printPdfs:capture('backup-prints/')});
 }
 const legacy=new Map(),retired=new Map();
 let current=null;
 function from(table){
  let action='select',arg,filters={};
  const query={
   select(){return this;},
   eq(key,value){filters[key]=value;return this;},
   match(where){Object.assign(filters,where);return this;},
   is(key,value){filters[key]=value;return this;},
   in(key,values){filters[key]=values;return this;},
   lt(key,value){filters[key]=value;return this;},
   limit(){return this;},
   delete(){action='delete';return this;},
   update(value){action='update';arg=value;return this;},
   insert(value){action='insert';arg=value;return this;},
   upsert(value){action='upsert';arg=value;return this;},
   single(){return this;},maybeSingle(){return this;},
   then(resolve,reject){return Promise.resolve().then(()=>resolve(ok(result()))).catch(reject);},
  };
  function result(){
   switch(table){
    case 'zagorc_drive_connection':
     assert.deepEqual({action,filters},{action:'select',filters:{id:'zagorc'}});return Object.hasOwn(overrides,'connection')?overrides.connection:{folder_id:'root'};
    case 'zagorc_drive_versions':
     if(action==='delete'){
      assert.ok(legacy.get(filters.drive_id)<filters.superseded_at);
      assert.equal(files.get(filters.drive_id).trashed,true);
      legacy.delete(filters.drive_id);return null;
     }
     assert.equal(action,'select');
     if(filters.superseded_at===null)return structuredClone(current);
     assert.ok(Date.parse(filters.superseded_at));
     if(Object.hasOwn(overrides,'expired'))return overrides.expired;
     return [...legacy].filter(([,date])=>date<filters.superseded_at).map(([drive_id])=>({drive_id}));
    case 'zagorc_drive_objects':
     if(action==='delete'){
      const row=retired.get(filters.object_key);
      assert.equal(row.drive_id,filters.drive_id);
      assert.ok(row.retired_at<filters.retired_at);
      assert.equal(files.get(row.drive_id).trashed,true);
      retired.delete(filters.object_key);return null;
     }
     if(action==='insert'){assert.ok(!index.has(arg.object_key));index.set(arg.object_key,structuredClone(arg));return null;}
     if(action==='update'){assert.ok(index.has(filters.object_key));Object.assign(index.get(filters.object_key),arg);return null;}
     assert.equal(action,'select');
     return Array.isArray(filters.object_key)?filters.object_key.map(key=>index.get(key)).filter(Boolean):index.get(filters.object_key)||null;
    case 'zagorc_drive_pins': {
     const key=(arg||filters).drive_id+'/'+(arg||filters).revision_id;
     if(action==='upsert'){pins.set(key,structuredClone(arg));return null;}
     assert.equal(action,'select');return pins.get(key)||null;
    }
    default:throw Error('Unexpected database call: '+table);
   }
  }
  return query;
 }
 const db={
  from,
  async rpc(method,args){
   if(method==='zagorc_drive_snapshot'){
    if(changeDuringRun&&storageReads>0){const value=snapshot();value.attachments[0].version+='-changed';return ok(value);}
    return ok(snapshot());
   }
   if(method==='zagorc_drive_checkpoint'){
    assert.equal(args.p_run,runId);assert.equal(args.p_revision,revision);
    checkpoints.push(structuredClone(args));current={drive_id:'@readable-checkpoint',...current,fingerprint:args.p_fingerprint,object_keys:args.p_keys};return ok(null);
   }
   if(method==='zagorc_drive_expired_objects'){assert.ok(Date.parse(args.p_cutoff));
    return ok([...retired.values()].filter(row=>row.retired_at<args.p_cutoff));}
   throw Error('Unexpected RPC: '+method);
  },
  storage:{from(bucket){
   assert.equal(bucket,'project-attachments');
   return {async createSignedUrl(path,expires){
    assert.ok(storage.has(path));assert.equal(expires,120);
    return ok({signedUrl:'https://storage.fixture.invalid/'+encodeURIComponent(path)});
   }};
  }},
 };
 let storageReads=0;
 function addFolder(body){
  const id='folder-'+ ++serial;
  assert.ok(files.has(body.parents[0]));
  files.set(id,{...body,id});
  mutations.push({kind:'folder',id});
  return json({id});
 }
 function startUpload(method,id,init,headers){
  const meta=JSON.parse(init.body);
  if(method==='PATCH'){
   assert.ok(files.has(id));assert.equal(meta.parents,undefined);
   // Production must pin the old head BEFORE replacing its bytes.
   const file=files.get(id);assert.equal(file.revisions.get(file.headRevisionId).keepForever,true);
  }else{
   assert.equal(method,'POST');assert.ok(files.has(meta.parents[0]));id='file-'+ ++serial;
  }
  const session='upload-'+ ++serial;
  sessions.set(session,{id,meta,type:headers.get('X-Upload-Content-Type'),size:Number(headers.get('X-Upload-Content-Length'))});
  return new Response(null,{headers:{Location:google+'/fixture-upload/'+session}});
 }
 async function simulatedFetch(input,init={}){
  const url=new URL(input),method=init.method??'GET',headers=new Headers(init.headers);
  if(url.origin==='https://storage.fixture.invalid'){
   assert.equal(method,'GET');assert.ok(!headers.has('Authorization'),'signed storage requests must not receive the Drive token');
   const file=storage.get(decodeURIComponent(url.pathname.slice(1)));assert.ok(file);
   storageReads++;
   return new Response(file.bytes,{headers:{'Content-Type':file.type}});
  }
  assert.equal(url.origin,google,'unexpected origin; fixtures must never use live networking');
  assert.equal(headers.get('Authorization'),'Bearer '+syntheticToken);
  if(url.pathname.startsWith('/fixture-upload/')){
   assert.equal(method,'PUT');
   const session=sessions.get(url.pathname.split('/').at(-1));assert.ok(session);
   const bytes=Buffer.from(init.body);assert.equal(bytes.length,session.size);
   assert.equal(headers.get('Content-Type'),session.type);
   const {id,meta,type}=session;
   const file=files.get(id)||{id,parents:meta.parents,revisions:new Map()};
   const headRevisionId='rev-'+ ++serial;
   Object.assign(file,{name:meta.name,mimeType:type,headRevisionId});
   file.revisions.set(headRevisionId,{bytes,keepForever:false});files.set(id,file);
   mutations.push({kind:'upload',id});return json({id,size:bytes.length});
  }
  if(url.pathname.startsWith('/upload/drive/v3/files')){
   const id=url.pathname.split('/').slice(5)[0];
   assert.equal(url.searchParams.get('uploadType'),'resumable');return startUpload(method,id,init,headers);
  }
  const bits=url.pathname.split('/').slice(4);
  assert.ok(url.pathname.startsWith('/drive/v3/files'));
  if(!bits.length){
   if(method==='POST')return addFolder(JSON.parse(init.body));
   assert.equal(method,'GET');
   const q=url.searchParams.get('q');
   const parent=q.match(/'([^']+)' in parents/)?.[1];
   const name=q.match(/name='([^']+)'/)?.[1];
   return json({files:[...files.values()].filter(f=>f.mimeType===folderMime&&f.parents?.includes(parent)&&
    (!name||f.name===name)).map(({id,name,appProperties})=>({id,name,appProperties}))});
  }
  const [id,resource,revId]=bits;
  const file=files.get(id);
  if(!file)return json({},404);
  if(resource==='revisions'){
   const rev=file.revisions.get(revId);assert.ok(rev);
   if(method==='PATCH'){
    assert.deepEqual(JSON.parse(init.body),{keepForever:true});rev.keepForever=true;
    mutations.push({kind:'pin',id,revId});return json({keepForever:true});
   }
   assert.equal(method,'GET');
   if(url.searchParams.get('alt')==='media'){
    if(!rev.keepForever)return json({},403);
    return new Response(rev.bytes);
   }
   return json({keepForever:rev.keepForever});
  }
  if(method==='PATCH'){
   const patch=JSON.parse(init.body);
   if(patch.trashed && file.syntheticRetired){
    if(file.rejectOnce){file.rejectOnce=false;return json({},503);}
    file.trashed=true;mutations.push({kind:'trash',id});return json({id});
   }
   assert.equal(patch.trashed,undefined,'fixture backup must not trash its source files');
   Object.assign(file,patch);mutations.push({kind:'metadata',id});return json({id});
  }
  assert.equal(method,'GET');
  if(url.searchParams.get('alt')==='media')return new Response(file.revisions.get(file.headRevisionId).bytes);
  return json({id,name:file.name,headRevisionId:file.headRevisionId,trashed:false});
 }
 function edit(){
  revision++;
  data.projects[0].name='Renamed fixture project';
  data.projects[0].measurements.sheet.qty=3;
  put('backup-prints/projects/p.pdf',pdf('projects 2'),'application/pdf','2');
 }
 async function restoreInto(target,objectKey,revisionId){
  assert.ok(!target.has(objectKey),'restore must not silently overwrite an existing target');
  const id=index.get(objectKey).drive_id;
  const response=await fetch(google+'/drive/v3/files/'+id+(revisionId?'/revisions/'+revisionId:'')+'?alt=media',
   {headers:{Authorization:'Bearer '+syntheticToken}});
  assert.equal(response.status,200);
  target.set(objectKey,Buffer.from(await response.arrayBuffer()));
 }
 return {db,simulatedFetch,edit,files,legacy,retired,index,pins,storage,checkpoints,mutations,restoreInto,
  corruptSize(path){storage.get(path).size++;}, omit(path){storage.delete(path);},
  simulateConcurrentEdit(){changeDuringRun=true;storageReads=0;}};
}

test('current and historical print bytes and photo can be restored in a separate fixture',async t=>{
 const h=harness();t.mock.method(globalThis,'fetch',h.simulatedFetch);
 const start=Date.now();
 await backup(h.db,syntheticToken,runId);
 const keys=['readable-clients','print-pdf-offers-o','print-pdf-invoices-i','print-pdf-project-p','attachment-'+imagePath];
 assert.deepEqual(h.checkpoints[0].p_keys,keys);
 const ids=keys.map(key=>h.index.get(key).drive_id);
 const [,, ,projectPdfId,photoId]=ids;
 assert.equal(h.files.get(photoId).name,'Izmera č.png');
 const parent=h.files.get(projectPdfId).parents[0];
 assert.equal(h.files.get(photoId).parents[0],parent);
 assert.equal(h.files.get(parent).name,'Fixture project (p)');
 const oldRev=h.files.get(projectPdfId).headRevisionId;
 const restored=new Map();
 await h.restoreInto(restored,keys[1]);await h.restoreInto(restored,keys[2]);
 await h.restoreInto(restored,keys[3]);await h.restoreInto(restored,keys[4]);
 assert.deepEqual(restored.get(keys[1]),pdf('offers 1'));
 assert.deepEqual(restored.get(keys[2]),pdf('invoices 1'));
 assert.deepEqual(restored.get(keys[3]),pdf('projects 1'));
 assert.deepEqual(restored.get(keys[4]),photo);
 const numWrites=h.mutations.length;
 await backup(h.db,syntheticToken,runId);
 assert.equal(h.mutations.length,numWrites,'unchanged run must not write new Drive objects or bytes');
 h.edit();
 await backup(h.db,syntheticToken,runId);
 assert.deepEqual(keys.map(key=>h.index.get(key).drive_id),ids);
 assert.deepEqual(h.mutations.slice(numWrites),[
  {kind:'metadata',id:parent},{kind:'pin',id:projectPdfId,revId:oldRev},{kind:'upload',id:projectPdfId}]);
 assert.equal(h.files.get(parent).name,'Renamed fixture project (p)');
 const priorRetain=Date.parse(h.pins.get(projectPdfId+'/'+oldRev).retain_until);
 assert.ok(priorRetain>=start+30*86400000&&priorRetain<=Date.now()+30*86400000);
 const historical=new Map(),latest=new Map();
 await h.restoreInto(historical,keys[3],oldRev);await h.restoreInto(latest,keys[3]);
 assert.deepEqual(historical.get(keys[3]),pdf('projects 1'));
 assert.deepEqual(latest.get(keys[3]),pdf('projects 2'));
 await assert.rejects(h.restoreInto(latest,keys[3]),/must not silently overwrite/);
 assert.equal(h.checkpoints.length,3);
});

test('missing print PDF is not replaced with a generated approximation or reported as a successful backup',async t=>{
 const h=harness();t.mock.method(globalThis,'fetch',h.simulatedFetch);
 h.omit('backup-prints/invoices/i.pdf');
 await assert.rejects(backup(h.db,syntheticToken,runId),/Manjka PDF/);
 assert.equal(h.index.has('print-pdf-invoices-i'),false);
 assert.equal(h.checkpoints.length,0);
 assert.deepEqual(h.mutations,[],'an incomplete print manifest must not modify existing Drive folders or files');
});

test('wrong PDF MIME metadata is rejected before touching Drive',async t=>{
 const h=harness();t.mock.method(globalThis,'fetch',h.simulatedFetch);
 h.storage.get('backup-prints/projects/p.pdf').type='text/plain';
 await assert.rejects(backup(h.db,syntheticToken,runId),/Tiskalni PDF ni popoln/);
 assert.equal(h.checkpoints.length,0);
 assert.deepEqual(h.mutations,[]);
});

test('invalid attachment length or concurrent change cannot complete the checkpoint',async t=>{
 for(const scenario of ['short','concurrent']){
  const h=harness(),mock=t.mock.method(globalThis,'fetch',h.simulatedFetch);
  try{
   if(scenario==='short')h.corruptSize(imagePath);
   else h.simulateConcurrentEdit();
   await assert.rejects(backup(h.db,syntheticToken,runId),
    scenario==='short'?/Velikost prenesene datoteke/:/Priponke so se med kopiranjem spremenile/);
   assert.equal(h.checkpoints.length,0);
  }finally{mock.mock.restore();}
 }
});

test('po 30 dneh se čiščenje po prekinitvi nadaljuje brez izgube kazalcev',async t=>{
 const h=harness();
 t.mock.method(globalThis,'fetch',h.simulatedFetch);
 await backup(h.db,syntheticToken,runId);
 const date=days=>new Date(Date.now()-days*86400000).toISOString();
 for(const age of [29,31]){
  const id='old-'+age;
  h.files.set(id,{syntheticRetired:true});
  h.legacy.set(id,date(age));
  const key='attachment-'+age;
  h.files.set(key,{syntheticRetired:true,rejectOnce:true});
  h.retired.set(key,{drive_id:key,object_key:key,retired_at:date(age)});
 }
 await assert.rejects(backup(h.db,syntheticToken,runId),/Google Drive ni sprejel/);
 assert.equal(h.legacy.has('old-31'),false);
 assert.equal(h.retired.has('attachment-31'),true);
 await backup(h.db,syntheticToken,runId);
 await backup(h.db,syntheticToken,runId);
 assert.deepEqual([...h.legacy.keys()],['old-29']);
 assert.deepEqual([...h.retired.keys()],['attachment-29']);
 assert.deepEqual(h.mutations.filter(m=>m.kind==='trash').map(m=>m.id),['old-31','attachment-31']);
});

test('čiščenje zavrne še uporabljeni PDF tudi ob napačnem odgovoru zbirke',async t=>{
 const h=harness();
 t.mock.method(globalThis,'fetch',h.simulatedFetch);
 await backup(h.db,syntheticToken,runId);
 const key='print-pdf-project-p';
 h.retired.set(key,{object_key:key,drive_id:h.index.get(key).drive_id,retired_at:'2020-01-01T00:00:00Z'});
 await assert.rejects(backup(h.db,syntheticToken,runId),/še uporablja/);
 assert.ok(h.retired.has(key));
});

test('expired Drive read renews once, finishes the same backup and keeps storage isolated',async t=>{
 const h=harness();let renewals=0,rejected=0;
 t.mock.method(globalThis,'fetch',async(input,init={})=>{
  if(new Headers(init.headers).get('authorization')==='Bearer expired'){
   assert.equal(init.method??'GET','GET');
   rejected++;return json({},401);
  }
  return h.simulatedFetch(input,init);
 });
 await backup(h.db,'expired',runId,async()=>{renewals++;return syntheticToken;});
 assert.equal(renewals,1);assert.equal(rejected,1);assert.equal(h.checkpoints.length,1);
 assert.equal(h.mutations.filter(m=>m.kind==='upload').length,5);
});

test('a rejected write or second 401 stops without replaying uploads or completing a checkpoint',async t=>{
 for(const rejectRead of [true,false]){
  const h=harness();let renewals=0,denied=0;
  const mock=t.mock.method(globalThis,'fetch',async(input,init={})=>{
   if(rejectRead||(init.method??'GET')!=='GET'){denied++;return json({},401);}
   return h.simulatedFetch(input,init);
  });
  await assert.rejects(backup(h.db,syntheticToken,runId,async()=>{renewals++;return 'replacement';}),/Google Drive/);
  assert.equal(renewals,rejectRead?1:0);assert.equal(denied,rejectRead?2:1);
  assert.equal(h.checkpoints.length,0);mock.mock.restore();
 }
});

test('missing connection must not create a replacement Drive folder',async t=>{
 const h=harness({connection:null});
 const mock=t.mock.method(globalThis,'fetch',h.simulatedFetch);
 await assert.rejects(backup(h.db,syntheticToken,runId),/Manjkajo podatki/);
 assert.equal(mock.mock.callCount(),0);
 assert.equal(h.checkpoints.length,0);
});
test('incomplete retention results stop cleanup before the first trash request',async t=>{
 for(const expired of [null,[{drive_id:'first'},{}]]){
  const h=harness({expired});
  const mock=t.mock.method(globalThis,'fetch',h.simulatedFetch);
  await assert.rejects(backup(h.db,syntheticToken,runId),/varno preveriti/);
  assert.equal(mock.mock.calls.some(({arguments:[,init]})=>String(init?.body).includes('"trashed":true')),false);
  mock.mock.restore();
 }
});

import {trial,reconstruct} from '../functions/drive-backup/restore-trial.ts';

test('restore trial rebuilds editable records and checks every batch without writing',async t=>{
 const h=harness();t.mock.method(globalThis,'fetch',h.simulatedFetch);
 const extra='p/photo_1_'+Buffer.from('Druga.png').toString('hex');
 h.storage.set(extra,{...h.storage.get(imagePath),path:extra});
 await backup(h.db,syntheticToken,runId);
 const {data:snapshot}=await h.db.rpc('zagorc_drive_snapshot');
 const source={stamp:'2026-12-20T01:00Z',expected:{clients:1,projects:1,offers:1,invoices:1,trash:0,attachments:snapshot.attachments.map(a=>"attachment-"+a.path)},
  records:Object.entries(snapshot.data).flatMap(([kind,rows])=>rows.map(payload=>({kind,id:payload.id,payload}))),
  files:h.checkpoints[0].p_keys.map(key=>{
   const row=h.index.get(key);return {key,id:row.drive_id,hash:row.content_hash};
  })};
 const before=structuredClone(h.mutations);
 assert.deepEqual(reconstruct(source),snapshot.data);
 const first=await trial(source,syntheticToken,0);
 assert.equal(first.checked,5);assert.equal(first.total,6);
 assert.doesNotMatch(JSON.stringify(first),/Fixture|001-26|attachment|Bearer/);
 const last=await trial(source,syntheticToken,first.checked,first.stamp);
 assert.equal(last.checked,6);
 await assert.rejects(trial(source,syntheticToken,5,'old'));
 assert.throws(()=>reconstruct({...source,records:source.records.slice(1)}));
 assert.throws(()=>reconstruct({...source,files:source.files.slice(1)}));
 assert.throws(()=>reconstruct({...source,files:[...source.files,source.files[0]]}));
 assert.throws(()=>reconstruct({...source,expected:{...source.expected,attachments:['attachment-p/wrong','attachment-'+extra]}}));
 const file=h.files.get(source.files[5].id);
 file.revisions.get(file.headRevisionId).bytes[0]^=1;
 await assert.rejects(trial(source,syntheticToken,5,first.stamp),/ni popolna/);
 const print=h.files.get(source.files[0].id);
 const broken=Buffer.from('%PDF-1.4 truncated');
 print.revisions.get(print.headRevisionId).bytes=broken;
 source.files[0].hash=Buffer.from(await crypto.subtle.digest('SHA-256',broken)).toString('hex');
 await assert.rejects(trial(source,syntheticToken,0),/ni popolna/);
 assert.deepEqual(h.mutations,before);
});
