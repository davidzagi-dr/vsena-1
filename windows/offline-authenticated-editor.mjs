import {createSupabaseTransport} from './offline-supabase-transport.mjs';
import {openSyncEditor} from './offline-sync-editor.mjs';
export async function openAuthenticatedEditor({client,userId,workspaceId,session,online,events,onStatus,timers}){
 if(!workspaceId||workspaceId==='zagorc')throw Error('Zahtevana je ločena testna baza.');
 const transport=createSupabaseTransport({client,userId,workspaceId,allowWrite:true});
 const editor=await openSyncEditor({session,transport,online,events,onStatus,timers});
 return editor;
}
