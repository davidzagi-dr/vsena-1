import test from 'node:test';
import assert from 'node:assert/strict';
import {issueTestInvoice} from './offline-test-invoice-number.mjs';
import {createSupabaseTransport} from './offline-supabase-transport.mjs';
test('numbering preserves issued invoices and resets by year',()=>{
 const data={invoices:[{id:'a',number:'009-26'},{id:'b',number:''}]};
 assert.equal(issueTestInvoice('windows-test',data,'b','27').invoices[1].number,'001-27');
 assert.equal(issueTestInvoice('windows-test',data,'a','27').invoices[0].number,'009-26');
 assert.equal(data.invoices[1].number,'');
 assert.throws(()=>issueTestInvoice('zagorc',data,'b','27'));
});
test('two transports issue unique numbers with revision retry',async()=>{
 let remote={data:{invoices:[{id:'a',number:''},{id:'b',number:''}]},revision:0},conflicts=0;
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
