import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {generateAssociationFiles,makeStagingLinkPlan} from '../mobile/staging-link-plan.mjs';

export async function preveriPovratek(env,request=fetch) {
 const plan=makeStagingLinkPlan(env);
 const expected=generateAssociationFiles(plan);
 const checked=[];
 for(const [name,template] of Object.entries(expected)) {
  if(!name.startsWith('site/')) continue;
  const callback=name.endsWith('.html');
  const path=callback ? plan.callbackPath : name.slice(4);
  const response=await request(plan.origin+path,{
   redirect:'error', credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(10000)
  });
  const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if(response.status!==200 || response.redirected || type!==(callback?'text/html':'application/json'))
   throw Error('Napačen odziv ali vrsta vsebine na poti '+path);
  const body=await response.text();
  if(callback) {
   const cache=response.headers.get('cache-control')?.toLowerCase().split(',').map(s=>s.trim());
   if(!cache?.includes('no-store') || response.headers.get('referrer-policy')!=='no-referrer' ||
      body.trim()!==template.trim()) throw Error('Preveri zasebnost povratne strani in njeno predlogo.');
  } else if(!isDeepStrictEqual(JSON.parse(body),JSON.parse(template))) {
   throw Error('Podpis, aplikacija ali pot se ne ujema z načrtom za '+path);
  }
  checked.push(path);
 }
 return checked;
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
 try {
  for(const path of await preveriPovratek(process.env)) console.log('Preverjeno',path);
 } catch(error) {
  console.error(error instanceof SyntaxError ? 'Neveljavna oblika JSON.' : error.message);
  process.exitCode=1;
 }
}
