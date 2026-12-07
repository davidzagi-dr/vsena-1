// Simulated cloud only: no network, credentials or production workspace.
export function createPreviewTransport(initialData){
 let remote={data:structuredClone(initialData),revision:0};
 return {
 async read(){return structuredClone(remote);},
 async write(data,revision){
 if(revision!==remote.revision)throw Error('SYNC_CONFLICT: testna različica se je spremenila.');
 if(Object.hasOwn(data,'previewPhotos')||Object.hasOwn(data,'previewPhotoDeletes'))throw Error('Testne fotografije niso dovoljene v prenosu.');
 remote={data:structuredClone(data),revision:revision+1};
 return remote.revision;
 }
 };
}
