import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindCloudOverview} from './offline-cloud-view.mjs';
test('offline overview refreshes on reconnect and stops after disposal',async()=>{
 const node=()=>({append(){},textContent:''});
 const root={ownerDocument:{createDocumentFragment:node,createElement:node},replaceChildren(){}};
 const status={dataset:{},setAttribute(){}},refresh=new EventTarget(),events=new EventTarget();
 let online=false,calls=0;
 const view=bindCloudOverview({reader:{data:{},async refresh(){calls++;}},root,status,refresh,online:()=>online,events});
 await view.load();assert.equal(calls,0);assert.equal(status.dataset.syncState,'offline');
 online=true;events.dispatchEvent(new Event('online'));await view.load();
 assert.equal(calls,1);assert.equal(status.dataset.syncState,'synced');
 online=false;events.dispatchEvent(new Event('offline'));assert.equal(status.dataset.syncState,'offline');
 await view.dispose();online=true;events.dispatchEvent(new Event('online'));await view.load();assert.equal(calls,1);
});
