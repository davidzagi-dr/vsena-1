import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveDraftAttachments} from './offline-draft-attachments.mjs';

function fixture(){
 let row={id:'a',projectId:'draft-one',name:'test.png',type:'image/png'};
 let record={metadata:{...row},blob:new Blob(['fixture'])};
 let writes=0,failCatalog=true;
 return {
  catalog:{
   list:from=>row.projectId===from?[{...row}]:[],
   async moveDraft(id,from,to){
    assert.equal(id,row.id);assert.equal(from,row.projectId);
    if(failCatalog){failCatalog=false;throw Error('catalog interrupted');}
    row={...row,projectId:to};
   }
  },
  load:async id=>{assert.equal(id,'a');return record;},
  save:async (metadata,blob)=>{writes++;record={metadata,blob};},
  state:()=>({row,record,writes})
 };
}

test('encrypted draft attachment transfer retries metadata without a second copy',async()=>{
 const f=fixture();
 const move=()=>moveDraftAttachments(f.catalog,f.load,f.save,'draft-one','saved-project');
 await assert.rejects(move(),/catalog interrupted/);
 await move();await move();
 const {row,record,writes}=f.state();
 assert.equal(row.projectId,'saved-project');assert.equal(record.metadata.projectId,row.projectId);
 assert.equal(row.id,'a');assert.equal(writes,1);
 assert.equal(await record.blob.text(),'fixture');
});
test('encrypted draft attachment transfer refuses non-draft source and draft destination',async()=>{
 const f=fixture();
 for(const [from,to] of [['saved-project','new-project'],['draft-one','draft-two']]){
  await assert.rejects(moveDraftAttachments(f.catalog,f.load,f.save,from,to),/Neveljaven prenos/);
 }
 assert.equal(f.state().writes,0);
});
