import test from 'node:test';
import assert from 'node:assert/strict';
import {openBusinessPhotos} from './offline-business-photos.mjs';
import {attachmentStore} from './offline-attachment-store.mjs';
function fixture(){
 const records=new Map();let fail=false;
 const storage={setItem:async(k,v)=>{if(fail)throw Error('disk');records.set(k,structuredClone(v));},getItem:async k=>records.get(k)};
 return {records,fail:v=>{fail=v;},session:()=>({configureAttachments(options){assert.equal(options.canUpload(),false);assert.equal(options.isOnline(),false);const store=attachmentStore(storage,'test-owner','test-password-123');return {enqueue:(m,b)=>store.save(m.id,m,b),load:id=>store.load(id)};}})};
}
test('photo bytes and project metadata survive reopening encrypted store',async()=>{
 const f=fixture(),a=openBusinessPhotos(f.session()),blob=new Blob(['synthetic-photo'],{type:'image/png'});
 const m=await a.save('project-1',blob,'photo-1');await a.flush();
 const raw=[...f.records.values()][0];assert.ok(raw.ciphertext instanceof ArrayBuffer);assert.equal(raw.metadata,undefined);
 const b=openBusinessPhotos(f.session()),restored=await b.load(m.id);
 assert.equal(restored.metadata.projectId,'project-1');assert.equal(await restored.blob.text(),'synthetic-photo');
});
test('failed photo write blocks flush until successful retry',async()=>{
 const f=fixture(),a=openBusinessPhotos(f.session()),blob=new Blob(['test'],{type:'image/png'});
 f.fail(true);await assert.rejects(a.save('p',blob,'same-id'),/disk/);await assert.rejects(a.flush());
 f.fail(false);await a.save('p',blob,'same-id');await a.flush();assert.equal(f.records.size,1);
});
test('invalid file is rejected',()=>{const a=openBusinessPhotos(fixture().session());assert.throws(()=>a.save('p',new Blob(['x'],{type:'text/plain'})),/Neveljavna/);});
