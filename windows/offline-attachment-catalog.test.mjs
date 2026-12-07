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

test('local and remote deletions survive restart and stale downloads',async()=>{
 let stored;
 const session={async restore(){return structuredClone(stored);},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}};
 let catalog=await openAttachmentCatalog(session);
 await catalog.add({id:'a',projectId:'p'});
 await catalog.markDeleted('a');
 await catalog.applyDeletion('p','b');
 await catalog.applyDeletion('p','b');
 await catalog.close();
 catalog=await openAttachmentCatalog(session);
 await catalog.add({id:'a',projectId:'p'});
 await catalog.add({id:'b',projectId:'p'});
 assert.deepEqual(catalog.list('p'),[]);
 assert.equal(catalog.get('a'),null);
 assert.equal(catalog.isDeleted('b'),true);
 assert.equal(catalog.deleted('p').length,2);
 await assert.rejects(catalog.applyDeletion('q','a'),/že obstaja/);
 assert.equal(catalog.deleted('q').length,0);
});
test('failed deletion persistence preserves visible attachment',async()=>{
 const catalog=await openAttachmentCatalog({async restore(){return {data:[{id:'a',projectId:'p'}],revision:1};},async persist(){throw Error('disk full');}});
 await assert.rejects(catalog.markDeleted('a'),/disk full/);
 assert.equal(catalog.isDeleted('a'),false);
 assert.equal(catalog.list('p').length,1);
});

test('restart discovers all projects with offline deletion markers',async()=>{
 let stored;
 const session={async restore(){return structuredClone(stored);},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}};
 let catalog=await openAttachmentCatalog(session);
 await catalog.add({id:'a',projectId:'p'});
 await catalog.add({id:'b',projectId:'q'});
 await catalog.add({id:'c',projectId:'r'});
 await catalog.markDeleted('a');
 await catalog.markDeleted('b');
 await catalog.applyDeletion('p','d');
 await catalog.close();
 catalog=await openAttachmentCatalog(session);
 assert.deepEqual(catalog.deletionProjects().sort(),['p','q']);
 assert.deepEqual(catalog.deleted('p').map(e=>e.id).sort(),['a','d']);
 assert.equal(catalog.list('r').length,1);
});
