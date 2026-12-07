// Confere que a extensão POST não muda os GETs existentes nem expõe credenciais.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const context={URL,URLSearchParams,Headers,setTimeout,clearTimeout,DOMException,console,FactoryPageAccess:{authorizeCurrentPage:async()=>{}},sessionStorage:{getItem:()=> 'test-session'},document:{body:null}};
vm.createContext(context);vm.runInContext("const APP_CONFIG={API_URL:'https://api.example.test',endpoints:{filtros:'/api/filtros',detalhes:'/api/detalhes'}};",context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js/api.js'),'utf8'),context);
const requests=[];context.fetch=async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({ok:true})};};
(async()=>{
 await vm.runInContext("apiGet('/api/test',{pagina:1})",context);
 assert.equal(requests[0].options.method,'GET');assert.equal(requests[0].options.body,undefined);assert.equal(requests[0].options.headers['Content-Type'],undefined);assert.ok(requests[0].url.endsWith('?pagina=1'));
 await vm.runInContext("apiGet('/api/test',{}, {json:{ordem_producao:['0001','0002']}})",context);
 assert.equal(requests[1].options.method,'POST');assert.equal(requests[1].options.headers['Content-Type'],'application/json');assert.deepEqual(JSON.parse(requests[1].options.body),{ordem_producao:['0001','0002']});assert.equal(requests[1].options.headers.Authorization,'Bearer test-session');assert.equal(requests[1].options.credentials,'omit');assert.equal(requests[1].options.cache,'no-store');assert.ok(!requests[1].url.includes('test-session'));
 console.log('PASS: existing GET unchanged, JSON POST shares session/authentication and response validation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
