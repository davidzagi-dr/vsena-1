const test=require('node:test');
const assert=require('node:assert/strict');
const {gradleTask,runGradleWithRetry}=require('./android-gradle-build.cjs');
const throttle="Could not GET 'https://repo.maven.apache.org/maven2/org/fixture'. Received status code 429 from server: Too Many Requests";
const fixtures=[
 ['successful compile runs once',[{status:0}],0,0],
 ['a compiler failure is not retried',[{status:1,output:'Compilation failed'}],1,0],
 ['Maven Central throttle retries after 60 seconds',[{status:1,output:throttle},{status:0}],0,1],
 ['repeated throttle fails after the single retry',[{status:1,output:throttle},{status:2,output:throttle}],2,1],
 ['other hosts are not retried',[{status:1,output:'https://other.invalid status code 429'}],1,0],
];
for(const [label,results,expected,retries] of fixtures)test(label,async()=>{
 let calls=0,waits=0;
 const result=await runGradleWithRetry(()=>results[calls++],{delay(ms){assert.equal(ms,60000);waits++;}});
 assert.equal(result,expected);
 assert.equal(waits,retries);
 assert.equal(calls,retries+1);
});
test('ordinary preview remains debug; staging explicitly compiles the unsigned release target',()=>{
 assert.equal(gradleTask([]),'assembleDebug');
 assert.equal(gradleTask(['--unsigned-release']),'assembleRelease');
 assert.throws(()=>gradleTask(['assembleRelease']),/optional --unsigned-release/);
 assert.throws(()=>gradleTask(['--unsigned-release','publish']),/optional --unsigned-release/);
});
