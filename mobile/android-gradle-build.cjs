const {spawnSync}=require('node:child_process');
// Retry once only for a 429 from the canonical Maven Central host, never for a build error.
const mavenThrottle=/https:\/\/repo\.maven\.apache\.org\/[^\r\n]*\b(?:status(?: code)?\s+429|HTTP\s+429)\b/i;
async function runGradleWithRetry(run,{delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),log=()=>{}}={}){
 const first=await run();
 if(first.status===0||!mavenThrottle.test(first.output||''))return first.status;
 log('Maven Central rate limited the Android dependency download. Waiting 60 seconds before one retry.');
 await delay(60000);
 return (await run()).status;
}
function gradleTask(args){
 if(args.length===0)return 'assembleDebug';
 if(args.length===1&&args[0]==='--unsigned-release')return 'assembleRelease';
 throw new Error('Expected only the optional --unsigned-release flag.');
}
function build(task){
 const result=spawnSync('bash',['gradlew','--no-daemon','--max-workers=2',task],
  {encoding:'utf8',timeout:390000,maxBuffer:8*1024*1024});
 if(result.error)console.error(result.error.message);
 process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');
 return {status:Number.isInteger(result.status)?result.status:1,output:(result.stdout||'')+'\n'+(result.stderr||'')};
}
if(require.main===module)Promise.resolve().then(()=>{
 const task=gradleTask(process.argv.slice(2));
 return runGradleWithRetry(()=>build(task),{log:console.warn});
}).then(code=>{process.exitCode=code;})
 .catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={gradleTask,runGradleWithRetry};
