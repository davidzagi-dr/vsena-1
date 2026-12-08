import test from 'node:test';
import assert from 'node:assert/strict';
import {issueTestInvoice} from './offline-test-invoice-number.mjs';
import {createSupabaseTransport} from './offline-supabase-transport.mjs';
test('numbering preserves issued invoices and resets by year',()=>{
 const data={invoices:[{id:'a',number:'009-26'},{id:'b',number:'',status:'Osnutek'}]};
 assert.equal(issueTestInvoice('windows-test',data,'b','27').invoices[1].number,'001-27');
 assert.equal(issueTestInvoice('windows-test',data,'a','27').invoices[0].number,'009-26');
 assert.equal(data.invoices[1].number,'');
 assert.throws(()=>issueTestInvoice('zagorc',data,'b','27'));
});
test('two transports issue unique numbers with revision retry',async()=>{
 let remote={data:{invoices:[{id:'a',number:'',status:'Osnutek'},{id:'b',number:'',status:'Osnutek'}]},revision:0},conflicts=0;
 const client={auth:{getUser:async()=>({data:{user:{id:'u'}}})},from:table=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{user_id:'u'}}),single:async()=>({data:structuredClone(remote)})})})}),rpc:async(name,args)=>{
  assert.equal(args.p_id,'windows-test');
  if(args.p_revision!==remote.revision){conflicts++;return {error:{message:'SYNC_CONFLICT'}};}
  remote={data:structuredClone(args.p_data),revision:remote.revision+1};return {data:remote.revision};
 }};
 const make=()=>createSupabaseTransport({client,userId:'u',workspaceId:'windows-test',allowWrite:true});
 await Promise.all([make().issueTestInvoice('a','26'),make().issueTestInvoice('b','26')]);
 assert.deepEqual(remote.data.invoices.map(x=>x.number).sort(),['001-26','002-26']);
 assert.ok(conflicts>0);
 await make().issueTestInvoice('a','26');
 assert.equal(remote.revision,2);
});
test('archived and previously corrected numbers remain reserved',()=>{
 const data={invoices:[{id:'pending',number:'',status:'Osnutek'}],trash:[
  {type:'invoices',data:{id:'old',number:'003-26',correctionHistory:[{original:{number:'0007-26'}}]}},
  {type:'offers',data:{number:'0090-26'}}
 ]};
 const now=new Date('2026-12-08T09:30:00Z');
 const issued=issueTestInvoice('windows-test',data,'pending','26',now).invoices[0];
 assert.equal(issued.number,'008-26');
 assert.equal(issued.status,'Poslano');
 assert.equal(issued.issuedAt,now.toISOString());
 assert.equal(data.invoices[0].number,'');
 assert.throws(()=>issueTestInvoice('windows-test',{invoices:[{id:'pending',status:'Plačano'}]},'pending','26'),/osnutek/);
});
