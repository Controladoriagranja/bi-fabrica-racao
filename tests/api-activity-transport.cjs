// Compare before/after transport with an explicit backup file. No real network.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const current=fs.readFileSync(path.join(__dirname,'../assets/js/api.js'),'utf8');
const original=fs.readFileSync(path.resolve(process.argv[2]),'utf8');
const queryCode=source=>source.slice(source.indexOf('async function apiGet('));
assert.equal(queryCode(current),queryCode(original),'query/retry/auth/validation code must remain byte-identical');
async function scenario(source){
 const requests=[],ctx={URL,URLSearchParams,Headers,DOMException,AbortController,console,document:{body:null},FactoryPageAccess:{authorizeCurrentPage:async()=>{}},sessionStorage:{getItem:()=> 'test-session'},setTimeout:fn=>setTimeout(fn,0),clearTimeout};
 vm.createContext(ctx);vm.runInContext("const APP_CONFIG={API_URL:'https://api.example.test',endpoints:{filtros:'/api/filtros',detalhes:'/api/detalhes'}};",ctx);vm.runInContext(source,ctx);
 let temporary=true;
 ctx.fetch=async(url,options)=>{
  requests.push({url,method:options.method,headers:options.headers,body:options.body,credentials:options.credentials,cache:options.cache});
  if(url.includes('/cancel'))return new Promise((resolve,reject)=>{const abort=()=>reject(new DOMException('Cancelled','AbortError'));options.signal.addEventListener('abort',abort,{once:true});if(options.signal.aborted)abort();});
  if(url.includes('/forbidden'))return {ok:false,status:403,json:async()=>({message:'Forbidden'})};
  if(url.includes('/temporary')&&temporary){temporary=false;return {ok:false,status:503,json:async()=>({message:'Unavailable'})};}
  return {ok:true,status:200,headers:new Headers(),json:async()=>({ok:true,dados:[{valor:100}],total:1})};
 };
 const result=[];
 result.push(await vm.runInContext("apiGet('/api/test',{pagina:1,tamanho:500})",ctx));
 result.push(await vm.runInContext("apiGet('/api/test',{}, {json:{ordens:['1','2']}})",ctx));
 result.push(await vm.runInContext("apiGet('/api/forbidden').catch(e=>({name:e.name,status:e.status,code:e.code,message:e.message}))",ctx));
 result.push(await vm.runInContext("apiGet('/api/temporary')",ctx));
 const pending=vm.runInContext("const controller=new AbortController();apiGet('/api/cancel',{}, {signal:controller.signal}).catch(e=>({name:e.name,message:e.message}))",ctx);
 vm.runInContext('controller.abort()',ctx);result.push(await pending);
 return JSON.parse(JSON.stringify({requests,result}));
}
(async()=>{const before=await scenario(original),after=await scenario(current);assert.deepEqual(after,before);assert.equal(after.requests.length,6);console.log('PASS: identical calls, parameters, pagination, auth, GET/POST results, permanent failure, existing retry and cancellation before/after.');})().catch(error=>{console.error(error);process.exitCode=1;});
