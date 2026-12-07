import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openAttachmentCatalog} from './offline-attachment-catalog.mjs';
test('catalog survives reopening and serializes concurrent additions',async()=>{
 let stored;
 const session={async restore(){return structuredClone(stored);},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}};
 let catalog=await openAttachmentCatalog(session);
 await Promise.all([catalog.add({id:'a',projectId:'p'}),catalog.add({id:'b',projectId:'q'})]);
 await catalog.close();catalog=await openAttachmentCatalog(session);
 assert.deepEqual(catalog.list('p'),[{id:'a',projectId:'p'}]);
 assert.equal(catalog.get('b').projectId,'q');
 await catalog.add({id:'a',projectId:'p'});
 await assert.rejects(catalog.add({id:'a',projectId:'q'}),/že obstaja/);
 assert.equal(catalog.get('a').projectId,'p');
});
test('failed persistence never publishes an uncommitted attachment',async()=>{
 const catalog=await openAttachmentCatalog({async restore(){return null;},async persist(){throw Error('disk full');}});
 await assert.rejects(catalog.add({id:'a',projectId:'p'}),/disk full/);
 assert.equal(catalog.get('a'),null);
});
