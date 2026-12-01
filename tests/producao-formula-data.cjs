const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx={};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js/producao-formula-data.js'),'utf8'),ctx);
const D=ctx.ProducaoFormulaData;
for(const [value,status] of [[-.8,'within'],[1,'within'],[-1,'within'],[1.00001,'acceptable'],[-2.15,'acceptable'],[3,'acceptable'],[3.00001,'outside'],[-4.5,'outside'],[5,'outside'],[-5,'outside'],[5.00001,'alert'],[-5.01,'alert'],[62,'alert']])assert.equal(D.classify(value).status,status);
assert.equal(D.classify(null).status,'unavailable');assert.equal(D.classify(NaN).status,'unavailable');
const item=(id,position=1)=>({id:String(id),posicao_item:position,codigo_formula_item:'F1',sequencia_item:'1',codigo_item:'MP1',ingrediente:'Ingrediente teste',quantidade_formula:'45.25',quantidade_calculo:'46.5',uso_kg:'49',percentual_uso:'28.38',diferenca_kg:'-7.25',diferenca_percentual:'-2.15'});
const order=(id,items=[])=>({ordem_id:String(id),empresa_codigo:'1',unidade_codigo:'53',data_producao:'2026-11-02',ordem_producao:'000'+id,codigo_formula_ordem:'F1',sequencia_ordem:'1',produto_produzido:'Produto teste',batches:'7',peso_bruto:'100',peso_liquido:'98',percentual_quebra:'100',percentual_quebra_real:'0.07',diferenca_ordem:'-3',ingredientes:items});
const input=[order(1,[item(1),item(2,2)]),order(2,[item(3)])],original=JSON.stringify(input);
const rows=D.normalize(input),summary=D.summary(rows);
assert.equal(summary.ordens,2);assert.equal(summary.ingredientes,3);assert.equal(summary.batches,14);assert.equal(summary.peso_bruto,200);assert.equal(summary.peso_liquido,196);
assert.equal(summary.uso_kg,147);assert.equal(summary.diferenca_kg,-21.75);assert.equal(rows[0].ingredientes[0].percentual_uso,28.38);
assert.ok(Math.abs(summary.coeficiente_mistura.value-96.775)<1e-10);assert.equal(summary.occurrences.counts.acceptable,3);
assert.equal(JSON.stringify(input),original);assert.equal(rows[0].ordem_producao,'0001');
assert.equal(D.matches(rows[0],{ordem_pesquisa:'0001'}),true);assert.equal(D.matches(rows[0],{ordem_pesquisa:'001'}),true);assert.equal(D.matches(rows[0],{ordem_pesquisa:'0002'}),false);
assert.equal(D.deviation(110,100,-2).value,-2);assert.equal(D.deviation(110,100,null).value,10);assert.equal(D.deviation(0,0,0).value,null);
for(const [difference,coefficient] of [[5.18,105.18],[80.34,180.34],[-2,98],[-12.4,87.6],[0,100],[150,250],[-150,-50]]){
 const r=D.normalize([order(9,[{...item(9),diferenca_percentual:difference}])]);assert.ok(Math.abs(D.summary(r).coeficiente_mistura.value-coefficient)<1e-10);
}
const compensation=D.normalize([order(20,[{...item(20),diferenca_percentual:10}]),order(21,[{...item(21),diferenca_percentual:-10}])]);
const grouped=D.ingredients(compensation)[0];assert.equal(grouped.stats.counts.alert,2);assert.equal(grouped.stats.mean,0);assert.equal(grouped.stats.absoluteMean,10);assert.equal(grouped.stats.max,10);assert.equal(grouped.ordens,2);assert.equal(D.summary(compensation).coeficiente_mistura.value,100);
const unequal=D.normalize([order(30,[{...item(30),diferenca_percentual:20,uso_kg:100000}]),order(31,[{...item(31),diferenca_percentual:0}])]);assert.equal(D.summary(unequal).coeficiente_mistura.value,110);
const sameOrder=D.normalize([order(25,[{...item(25),diferenca_percentual:10},{...item(26,2),diferenca_percentual:-10}])]);assert.equal(D.summary(sameOrder).coeficiente_mistura.value,100);assert.equal(D.ingredients(sameOrder)[0].stats.counts.alert,2);assert.equal(D.ingredients(sameOrder)[0].ordens,1);
const repeatedNumber=D.normalize([order(27,[item(27)]),{...order(28,[item(28)]),ordem_producao:'00027',data_producao:'2026-11-03'}]);assert.equal(D.summary(repeatedNumber).ordens,2);assert.equal(repeatedNumber.filter(r=>D.matches(r,{ordem_pesquisa:'00027'})).length,2);assert.equal(repeatedNumber.filter(r=>D.matches(r,{ordem_pesquisa:'00027',fim:'2026-11-02'})).length,1);
const invalid=D.normalize([order(40,[{...item(40),quantidade_calculo:0}]),order(41,[{...item(41),quantidade_calculo:null}]),order(42,[{...item(42),diferenca_percentual:null,uso_kg:100,quantidade_calculo:100}])]);
const inv=D.summary(invalid);assert.equal(inv.coeficiente_mistura.value,100);assert.equal(inv.coeficiente_mistura.validOrders,1);assert.equal(inv.coeficiente_mistura.invalidOrders,2);assert.equal(inv.occurrences.invalid,2);assert.equal(inv.occurrences.valid,1);
const mixed=D.normalize([order(50,[{...item(50),diferenca_percentual:2},{...item(51,2),quantidade_calculo:0}])]);assert.equal(D.summary(mixed).coeficiente_mistura.value,null);assert.equal(D.summary(mixed).occurrences.counts.acceptable,1);
assert.equal(D.summary([D.normalize([order(51,[])])[0]]).coeficiente_mistura.value,null);
const temporal=D.evolution(unequal);assert.equal(temporal[0].coeficiente_mistura.value,110);
const shownOrder=D.normalize([order(70,[-2,0,-1.61,-6.60,-2.16,0,.34,0,.57,0,0,-.94].map((d,i)=>({...item(700+i,i+1),diferenca_percentual:d})))]);
assert.ok(Math.abs(D.summary(shownOrder).coeficiente_mistura.value-87.6)<1e-10);
assert.ok(Math.abs(D.evolution(shownOrder)[0].coeficiente_mistura.value-87.6)<1e-10);
assert.deepEqual(Array.from(D.bands,b=>D.summary(shownOrder).occurrences.counts[b.key]),[8,3,0,1]);
const totals=D.ingredientTotals(D.ingredients(compensation));assert.equal(totals.stats.absoluteMean,10);assert.equal(totals.stats.counts.alert,2);
const context={...summary,contrato:'producao-formula-v1',empresa_codigo:'1',unidade_codigo:'53',inicio:'2026-11-02',fim:'2026-11-02',versao_dados:'v1'};
assert.doesNotThrow(()=>D.reconcile(rows,context));assert.throws(()=>D.reconcile(rows,{...context,ingredientes:4}),/Contagem/);
assert.throws(()=>D.normalize([input[0],input[0]]),/duplicada/);assert.throws(()=>D.normalize([order(1,[item(1),item(2,1)])]),/posição/);assert.throws(()=>D.normalize([{...input[0],unidade_codigo:'99'}]),/unidade/);
assert.equal(D.matches(rows[0],{codigo_formula_ordem:['F2']}),false);assert.equal(D.matches(rows[0],{fim:'2026-11-01'}),false);
if(process.argv[2]){
 const reference=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),r=D.normalize(reference.rows),s=D.summary(r);D.reconcile(r,reference.context);
 assert.equal(r.length,6839);assert.equal(s.ingredientes,81650);assert.ok(Math.abs(s.coeficiente_mistura.value-107.8388931130282)<1e-8);
 assert.equal(D.bands.reduce((n,b)=>n+s.occurrences.counts[b.key],0),s.occurrences.valid);
 const daily=D.evolution(r);assert.ok(Math.abs(daily.reduce((n,d)=>n+d.coeficiente_mistura.value*d.coeficiente_mistura.validOrders,0)/s.coeficiente_mistura.validOrders-s.coeficiente_mistura.value)<1e-8);
 const single=r.filter(o=>D.matches(o,{ordem_pesquisa:r[0].ordem_producao}));assert.ok(single.length>0);assert.equal(D.summary([r[0]]).coeficiente_mistura.value,r[0].coeficiente_mistura.value);
 console.log('REFERENCE',JSON.stringify({orders:s.ordens,items:s.ingredientes,coefficient:s.coeficiente_mistura,counts:s.occurrences.counts,invalid:s.occurrences.invalid}));
}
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
