// Development-only encrypted snapshot codec. No production integration.
const enc=new TextEncoder(),dec=new TextDecoder();
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=a=>btoa(Array.from(a,x=>String.fromCharCode(x)).join(""));
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
async function derive(password,salt){
 if(typeof password!=="string"||password.length<12)throw Error("Uporabi vsaj 12 znakov.");
 const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
function validate(owner,snapshot){
 if(typeof owner!=="string"||!owner||!snapshot||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||!snapshot.data||!snapshot.baseline)throw Error("Neveljavni podatki.");
}
export async function seal(owner,password,snapshot){
 validate(owner,snapshot);
 const salt=bytes(16),iv=bytes(12),key=await derive(password,salt);
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode("kamenzagi:v1:"+owner)},key,enc.encode(JSON.stringify(snapshot)));
 return {version:1,salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext))};
}
export async function open(owner,password,record){
 if(record?.version!==1)throw Error("Nepodprta različica.");
 const salt=un64(record.salt),iv=un64(record.iv);
 if(salt.length!==16||iv.length!==12)throw Error("Neveljaven zapis.");
 const key=await derive(password,salt);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:enc.encode("kamenzagi:v1:"+owner)},key,un64(record.ciphertext));
 const snapshot=JSON.parse(dec.decode(plain));validate(owner,snapshot);return snapshot;
}
