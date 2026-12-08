const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const ctx={};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js/diario-paradas.js'),'utf8'),ctx);
const D=ctx.DiarioParadas,days=['2026-11-02','2026-11-03','2026-11-04'];
const rows=days.map((data_referencia,i)=>({empresa_codigo:'1',unidade_codigo:'53',data_referencia,minutos:String(i*10)}));
for(const period of ['dia','semana','mes']){
 const r=D.aggregate(rows,days,period);assert.equal(r.total,30);assert.equal(r.average,10);assert.equal(r.covered,3);
 if(period==='dia')assert.equal(r.values.get(days[0]),0);else assert.equal([...r.values.values()][0],30);
 const missing=D.aggregate(rows.slice(1),days,period);assert.equal(missing.total,null);assert.equal(missing.average,15);
 if(period!=='dia')assert.equal([...missing.values.values()][0],null);
}
assert.equal(D.aggregate([],days,'dia').average,null);assert.equal(D.aggregate([],days,'dia').total,null);
assert.equal(D.aggregate([...rows,{...rows[0],empresa_codigo:'2',minutos:999}],days,'dia').total,30);
assert.throws(()=>D.aggregate([...rows,rows[0]],days,'dia'),/duplicados/);
assert.throws(()=>D.aggregate([{...rows[0],minutos:null}],days,'dia'),/invalidos/);
assert.throws(()=>D.aggregate([{...rows[0],minutos:-1}],days,'dia'),/invalidos/);
(async()=>{
 let calls=0;const records=Array.from({length:501},(_,i)=>({...rows[0],data_referencia:new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10)}));records[500]=rows[0];
 ctx.apiGet=async(endpoint,params,options)=>{calls++;assert.equal(endpoint,'/api/portal/fabrica_racao/dados/paradas_producao_dias_atuais');assert.equal(params.tamanho,500);return {esquema:'fabrica_racao',tabela:'paradas_producao_dias_atuais',pagina:params.pagina,tamanho:500,total:501,total_paginas:2,dados:records.slice((params.pagina-1)*500,params.pagina*500)};};
 const result=await D.load([days[0]],'dia');assert.equal(result.total,0);assert.equal(calls,2);
 ctx.apiGet=async()=>({esquema:'fabrica_racao',tabela:'paradas_producao_dias_atuais',pagina:1,tamanho:500,total:0,total_paginas:0,dados:[]});
 assert.equal((await D.load(days,'mes')).total,null);
 console.log('PASS: daily/weekly/monthly minutes, zero versus missing, scope, duplicate rejection, complete coverage, daily average and API pagination.');
})().catch(error=>{console.error(error);process.exitCode=1;});
