const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx={};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js/producao-formula-data.js'),'utf8'),ctx);const D=ctx.ProducaoFormulaData;
const item=(id,position=1,diff=-2.15)=>({id:String(id),posicao_item:position,codigo_formula_item:'F1',sequencia_item:'1',codigo_item:'MP1',ingrediente:'Ingrediente teste',quantidade_formula:45.25,quantidade_calculo:46.5,uso_kg:49,percentual_uso:28.38,diferenca_kg:-7.25,diferenca_percentual:diff});
const order=(id,items=[])=>({ordem_id:String(id),empresa_codigo:'1',unidade_codigo:'53',data_producao:'2026-11-02',ordem_producao:'000'+id,codigo_formula_ordem:'F1',sequencia_ordem:'1',produto_produzido:'Produto teste',batches:7,peso_bruto:100,peso_liquido:98,percentual_quebra:100,percentual_quebra_real:.07,diferenca_ordem:-3,ingredientes:items});
const input=[order(1,[item(1),item(2,2)]),order(2,[item(3)])],rows=D.normalize(input),summary=D.summary(rows),original=JSON.stringify(input);
assert.equal(summary.eficiencia_mistura.value,100);assert.equal(summary.ordens,2);assert.equal(summary.batches,14);assert.equal(summary.peso_bruto,200);assert.equal(summary.peso_liquido,196);assert.equal(summary.uso_kg,147);assert.equal(summary.diferenca_kg,-21.75);
for(const [value,status] of [[0,'within'],[-1,'within'],[1.00001,'acceptable'],[-2.99,'acceptable'],[3,'acceptable'],[3.00001,'outside'],[-5,'outside'],[5.00001,'alert']])assert.equal(D.classify(value).status,status);
for(const [diff,status] of [[0,'approved'],[-2.99999,'approved'],[2.99999,'approved'],[3,'rejected'],[-3,'rejected'],[5,'rejected'],[-10,'rejected']])assert.equal(D.normalize([order(10,[item(10,1,diff)])])[0].eficiencia_mistura.status,status);
const bad=D.normalize([order(20,[item(20,1,10),item(21,2,-10)])]);assert.equal(D.summary(bad).eficiencia_mistura.rejectedOrders,1);assert.equal(D.summary(bad).eficiencia_mistura.value,0);assert.equal(D.ingredients(bad)[0].stats.counts.alert,2);assert.equal(D.ingredients(bad)[0].stats.mean,0);assert.equal(D.ingredients(bad)[0].stats.absoluteMean,10);
const example=D.normalize(Array.from({length:500},(_,i)=>order(i+1,[item(i+1,1,i<492?3:0)])));const e=D.summary(example).eficiencia_mistura;assert.equal(e.approvedOrders,8);assert.equal(e.rejectedOrders,492);assert.equal(e.value,1.6);
const invalid=D.normalize([order(30,[{...item(30),quantidade_calculo:0}]),order(31,[]),order(32,[{...item(32),quantidade_calculo:null}]),order(33,[item(33,1,0)])]);const inv=D.summary(invalid).eficiencia_mistura;assert.equal(inv.unavailableOrders,3);assert.equal(inv.totalOrders,4);assert.equal(inv.approvedOrders,1);assert.equal(inv.value,25);
const invalidAndBad=D.normalize([order(34,[item(34,1,3),{...item(35,2),quantidade_calculo:0}])]);assert.equal(D.summary(invalidAndBad).eficiencia_mistura.rejectedOrders,1);
assert.equal(D.summary([]).eficiencia_mistura.value,null);assert.equal(D.efficiencyTarget,50);assert.equal(D.rejectionLimit,3);
const unequalDays=D.normalize([order(40,[item(40,1,0)]),{...order(41,[item(41,1,3)]),data_producao:'2026-11-03'},{...order(42,[item(42,1,-3)]),data_producao:'2026-11-03'}]);assert.ok(Math.abs(D.summary(unequalDays).eficiencia_mistura.value-100/3)<1e-10);const days=D.evolution(unequalDays);assert.equal(days[0].eficiencia_mistura.value,100);assert.equal(days[1].eficiencia_mistura.value,0);
assert.equal(D.matches(rows[0],{ordem_producao:['0001']}),true);assert.equal(D.matches(rows[0],{ordem_producao:['0002']}),false);assert.equal(D.matches(rows[0],{fim:'2026-11-01'}),false);assert.equal(rows[0].ordem_producao,'0001');assert.equal(JSON.stringify(input),original);
assert.equal(D.deviation(110,100,-2).value,-2);assert.equal(D.deviation(110,100,null).value,10);assert.equal(D.deviation(0,0,0).value,null);
assert.throws(()=>D.normalize([input[0],input[0]]),/duplicada/);assert.throws(()=>D.normalize([order(1,[item(1),item(2,1)])]),/posição/);assert.throws(()=>D.normalize([{...input[0],unidade_codigo:'99'}]),/unidade/);
const context={...summary,contrato:'producao-formula-v1',empresa_codigo:'1',unidade_codigo:'53',inicio:'2026-11-02',fim:'2026-11-02',versao_dados:'v1'};D.reconcile(rows,context);assert.throws(()=>D.reconcile(rows,{...context,ingredientes:4}),/Contagem/);
if(process.argv[2]){const ref=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),r=D.normalize(ref.rows),s=D.summary(r);D.reconcile(r,ref.context);assert.equal(s.ordens,6839);assert.equal(s.ingredientes,81650);assert.equal(s.eficiencia_mistura.approvedOrders,174);assert.equal(s.eficiencia_mistura.rejectedOrders,6665);assert.equal(s.eficiencia_mistura.unavailableOrders,0);assert.ok(Math.abs(s.eficiencia_mistura.value-174/6839*100)<1e-10);assert.equal(D.bands.reduce((n,b)=>n+s.occurrences.counts[b.key],0),81650);console.log('REFERENCE',s.eficiencia_mistura);}
const pagination=(table,data,page,total)=>({esquema:'fabrica_racao',tabela:table,dados:data,pagina:page,tamanho:500,total,total_paginas:Math.ceil(total/500)});
(async()=>{
  const calls=[];let session='test-session';
  const get=async(endpoint,params)=>{calls.push(endpoint);const table=endpoint.split('/').at(-1);return table==='producao_formula_contexto_bi'?pagination(table,[context],1,1):pagination(table,input,params.pagina,2);};
  const snapshot=await D.load({get,token:()=>session});assert.equal(snapshot.rows.length,2);assert.equal(calls.length,3);
  session='other-session';assert.throws(()=>snapshot.assertSession(),/sessão/);
  await assert.rejects(D.load({get,token:()=>''}),/Central/);
  let contexts=0;
  await assert.rejects(D.load({get:async(endpoint,params)=>{const payload=await get(endpoint,params);if(endpoint.includes('contexto')&&++contexts===2)payload.dados=[{...context,versao_dados:'v2'}];return payload;},token:()=>session}),/importação/);
  await assert.rejects(D.load({get:async(endpoint,params)=>{const payload=await get(endpoint,params);if(endpoint.includes('realizado_bi'))payload.dados=input.slice(0,1);return payload;},token:()=>session}),/paginada/);
  const many=Array.from({length:501},(_,i)=>order(i+1,[item(i+1)])),manySummary=D.summary(D.normalize(many));let pages=0;
  await D.load({get:async(endpoint,params)=>{const table=endpoint.split('/').at(-1);if(table.includes('contexto'))return pagination(table,[{...context,...manySummary}],1,1);pages++;return pagination(table,many.slice((params.pagina-1)*500,params.pagina*500),params.pagina,501);},token:()=>session});assert.equal(pages,2);
  const emptyContext={...context,...D.summary([]),inicio:null,fim:null};
  const parallel=Array.from({length:2001},(_,i)=>order(i+1,[item(i+1)])),parallelContext={...context,...D.summary(D.normalize(parallel))};
  let active=0,peak=0;
  const concurrentGet=async(endpoint,params)=>{
    const table=endpoint.split('/').at(-1);
    if(table.includes('contexto')){assert.equal(active,0);return pagination(table,[parallelContext],1,1);}
    active++;peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,params.pagina===2?15:1));active--;
    return pagination(table,parallel.slice((params.pagina-1)*500,params.pagina*500),params.pagina,2001);
  };
  const concurrent=await D.load({get:concurrentGet,token:()=>session});
  assert.equal(peak,3);assert.equal(concurrent.rows.length,2001);
  assert.equal(concurrent.rows[500].ordem_id,'501');assert.equal(concurrent.rows[2000].ordem_id,'2001');
  await assert.rejects(D.load({get:async(endpoint,params)=>{
    const payload=await concurrentGet(endpoint,params);if(endpoint.includes('realizado_bi')&&params.pagina===2)payload.dados=[];return payload;
  },token:()=>session}),/paginada/);assert.equal(active,0);
  const empty=await D.load({get:async(endpoint,params)=>{const table=endpoint.split('/').at(-1);return table.includes('contexto')?pagination(table,[emptyContext],1,1):pagination(table,[],params.pagina,0);},token:()=>session});assert.equal(empty.rows.length,0);
  console.log('PASS: separate order/item sums, source percentages/differences, repeated ingredient positions, filters, paging, completeness, version changes, session changes and empty data.');
})().catch(error=>{console.error(error);process.exitCode=1;});

for(const [value,status] of [[50,'within'],[49.5,'within'],[50.5,'within'],[49,'acceptable'],[51,'acceptable'],[48,'outside'],[52,'outside'],[47.49,'alert'],[52.51,'alert'],[0,'alert'],[100,'alert'],[null,'unavailable']])assert.equal(D.classifyEfficiency(value).status,status);
for(const value of [-5.01,5.01])assert.equal(D.classify(value).status,'alert');

assert.equal(D.efficiencyAxisMax([0,15,null]),17.25);
assert.equal(D.efficiencyAxisMax([100]),115);
assert.equal(D.efficiencyAxisMax([0,0]),1);
assert.equal(D.efficiencyAxisMax([null,NaN]),1);
