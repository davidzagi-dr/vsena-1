import { BackupError } from "./backup.ts";

type Document = Record<string, unknown>;
type Entry = {kind: string; id: string; payload: Document};
type FileRef = {key: string; id: string; hash: string};
type Source = {expected: Record<string,unknown>; stamp: string; records: Entry[]; files: FileRef[]};
const invalid = () => new BackupError("Kopija ni popolna. Preveri zadnje uspešno kopiranje.");
const limit = 24 * 1024 * 1024;

export function reconstruct(source: Source) {
  if (!Array.isArray(source?.records) || !Array.isArray(source.files) ||
      !source.stamp || !Number.isFinite(Date.parse(source.stamp))) throw invalid();
  const data: Record<string, Document[]> = {clients:[],projects:[],offers:[],invoices:[],trash:[]};
  const required = new Set(["readable-clients"]), seen = new Set<string>();
  for (const entry of source.records) {
    const {kind,id,payload} = entry;
    const trash = /^trash\/(clients|project|projects|offers|invoices)$/.test(kind);
    if (!id || !payload || seen.has(kind+"/"+id)) throw invalid();
    seen.add(kind+"/"+id);
    if (trash) {
      const item = payload.data as Document;
      if (!item?.id || !payload.deletedAt || kind!=="trash/"+payload.type ||
          id!==String(item.id)+"/"+payload.deletedAt) throw invalid();
      data.trash.push(payload);
      continue;
    }
    if (!Object.hasOwn(data,kind) || kind==="trash" || payload.id!==id) throw invalid();
    data[kind].push(payload);
    if (kind==="offers" || kind==="invoices") required.add("print-pdf-"+kind+"-"+id);
    if (kind==="projects" && payload.measurements && Object.keys(payload.measurements).length) {
      required.add("print-pdf-project-"+id);
    }
  }
  const attachments=source.expected?.attachments;
  if(!Array.isArray(attachments))throw invalid();
  for(const key of attachments){
    if(typeof key!=="string"||!key.startsWith("attachment-")||required.has(key))throw invalid();
    required.add(key);
  }
  const ids=new Set<string>(),keys=new Set<string>();
  for(const file of source.files){
    if (typeof file.id!=="string" || !/^[\w-]+$/.test(file.id) || !/^[0-9a-f]{64}$/.test(file.hash) ||
        ids.has(file.id) || keys.has(file.key)) throw invalid();
    ids.add(file.id);keys.add(file.key);
    if(!required.delete(file.key))throw invalid();
  }
  if(required.size || !source.expected ||
    Object.entries(data).some(([kind,rows])=>source.expected[kind]!==rows.length))throw invalid();
  return data;
}

async function verifyFile(file: FileRef, token: string, signal: AbortSignal) {
  const url="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(file.id);
  const options={headers:{Authorization:"Bearer "+token},signal,redirect:"error" as const};
  const meta=await fetch(url+"?fields=id,trashed,size",options);
  if(!meta.ok)throw invalid();
  const info=await meta.json();
  if(info.id!==file.id || info.trashed!==false)throw invalid();
  if(Number(info.size)>limit)throw new BackupError("Datoteka presega mejo preizkusa 24 MiB. Obnovitev ni potrjena.");
  const response=await fetch(url+"?alt=media",options);
  if(!response.ok||!response.body)throw invalid();
  const reader=response.body.getReader(), chunks: Uint8Array[]=[];
  let size=0;
  for(;;){
    const part=await reader.read();
    if(part.done)break;
    size+=part.value.length;
    if(size>limit){await reader.cancel();throw invalid();}
    chunks.push(part.value);
  }
  if(info.size!=null && Number(info.size)!==size)throw invalid();
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  if(Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")!==file.hash)throw invalid();
  if(file.key==="readable-clients"||file.key.startsWith("print-pdf-")){
    const decode=new TextDecoder();
    if(decode.decode(bytes.subarray(0,5))!=="%PDF-" ||
       !decode.decode(bytes.subarray(-1024)).trimEnd().endsWith("%%EOF"))throw invalid();
  }
}

export async function trial(source:Source,token:string,start:number,stamp?:string){
  const data=reconstruct(source);
  if(!Number.isSafeInteger(start)||start<0||start>=source.files.length||
    ((start>0||stamp!==undefined)&&stamp!==source.stamp))throw invalid();
  const end=Math.min(start+5,source.files.length),signal=AbortSignal.timeout(35000);
  for(const file of source.files.slice(start,end))await verifyFile(file,token,signal);
  return {ok:true,stamp:source.stamp,checked:end,total:source.files.length,
    counts:Object.fromEntries(Object.entries(data).map(([name,rows])=>[name,rows.length]))};
}
