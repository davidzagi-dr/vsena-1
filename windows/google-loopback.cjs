const http=require('node:http');
async function openGoogleLoopback({timeoutMs=180000}={}){
 let resolve,reject,finished=false,timer;
 const result=new Promise((a,b)=>{resolve=a;reject=b;});
 result.catch(()=>{});
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const code=u.searchParams.get('code');
  if(req.method!=='GET'||u.pathname!=='/oauth/callback'||req.headers.host!=='127.0.0.1:'+server.address().port||!code||u.searchParams.getAll('code').length!==1){
   res.writeHead(400,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end('Neveljaven odgovor.');return;
  }
  res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end('Odgovor prejet. Vrni se v kamenZAGI.');
  finish(null,code);
 });
 function finish(error,code){if(finished)return;finished=true;clearTimeout(timer);server.close();if(error)reject(error);else resolve(code);}
 await new Promise((a,b)=>{server.once('error',b);server.listen(0,'127.0.0.1',a);});
 timer=setTimeout(()=>finish(Error('Google prijava je potekla.')),timeoutMs);
 return {redirectTo:'http://127.0.0.1:'+server.address().port+'/oauth/callback',result,close:()=>finish(Error('Google prijava preklicana.'))};
}
module.exports={openGoogleLoopback};
