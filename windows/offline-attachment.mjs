const enc=new TextEncoder(),dec=new TextDecoder();
const aad=(owner,id)=>enc.encode(JSON.stringify(["kamenzagi-attachment",1,owner,id]));
async function keyFor(password,salt){
 if(typeof password!=="string"||password.length<12)throw Error("Neveljavno geslo.");
 const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function sealAttachment(owner,id,password,metadata,blob){
 if(!owner||!id||!(blob instanceof Blob))throw Error("Neveljavna priponka.");
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const header=enc.encode(JSON.stringify({metadata,type:blob.type}));
 const prefix=new Uint8Array(4);new DataView(prefix.buffer).setUint32(0,header.length);
 const plain=await new Blob([prefix,header,blob]).arrayBuffer();
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(owner,id)},await keyFor(password,salt),plain);
 return {version:1,salt,iv,ciphertext};
}
export async function openAttachment(owner,id,password,record){
 if(record?.version!==1||record.salt?.length!==16||record.iv?.length!==12)throw Error("Neveljaven zapis.");
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv,additionalData:aad(owner,id)},await keyFor(password,record.salt),record.ciphertext);
 const n=new DataView(plain).getUint32(0);
 if(n>plain.byteLength-4)throw Error("Neveljavna priponka.");
 const header=JSON.parse(dec.decode(plain.slice(4,4+n)));
 return {metadata:header.metadata,blob:new Blob([plain.slice(4+n)],{type:header.type})};
}
