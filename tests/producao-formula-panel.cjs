const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={performance,AbortController,setTimeout,clearTimeout};c.window=c;vm.createContext(c);
for(const file of ['producao-formula-data.js','producao-formula-panel.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js',file),'utf8'),c);
const D=c.ProducaoFormulaData,P=c.ProducaoFormulaPanel;
const raw={ordem_id:'1',empresa_codigo:'1',unidade_codigo:'53',data_producao:'2026-11-30',ordem_producao:'0001',codigo_formula_ordem:'F1',sequencia_ordem:'1',produto_produzido:'Produto',batches:1,peso_bruto:100,peso_liquido:98,percentual_quebra:0,percentual_quebra_real:0,diferenca_ordem:0,ingredientes:[{id:'1',posicao_item:1,codigo_formula_item:'F1',sequencia_item:'1',codigo_item:'MP1',ingrediente:'Teste',quantidade_formula:100,quantidade_calculo:100,uso_kg:100,percentual_uso:100,diferenca_kg:0,diferenca_percentual:0}]};
const rows=D.normalize([raw]);
const fixture=()=>JSON.parse(JSON.stringify({contract:'producao-formula-painel-v2',empresa_codigo:'1',unidade_codigo:'53',context:{versao_dados:'v1',inicio:'2026-01-01',fim:'2026-11-30',relatorio_inicio:'2026-11-01',relatorio_fim:'2026-11-30',padrao_inicio:'2026-11-01',padrao_fim:'2026-11-30'},summary:D.summary(rows),items:D.ingredients(rows),days:D.evolution(rows),options:D.options(rows,{})}));
async function test(){
 P.validate(fixture());
 for(const mutate of [p=>p.contract='bad',p=>p.summary.eficiencia_mistura.approvedOrders=0,p=>p.summary.occurrences.counts.alert=1,p=>p.items.push(p.items[0]),p=>p.days=[],p=>p.summary.peso_bruto='NaN']){const p=fixture();mutate(p);assert.throws(()=>P.validate(p));}
 let calls=0,session='test';const token=()=>session,get=async(endpoint,params,opts)=>{calls++;assert.equal(endpoint,'/api/portal/fabrica_racao/dados/producao_formula_realizado_bi');assert.equal(Object.keys(params).length,0);assert.ok(opts.json);return fixture();};
 const first=await P.query({}, {get,token});assert.equal(calls,1);await P.query({inicio:'2026-11-01',fim:'2026-11-30'}, {get,token});assert.equal(calls,1);assert.equal(first.items.length,1);
 P.clear();await P.query({}, {get,token});assert.equal(calls,2);session='second';await P.query({}, {get,token});assert.equal(calls,3);assert.throws(first.assertSession,/sessão/);
 P.clear();let resolve;const pending=P.query({}, {token,get:()=>new Promise(r=>resolve=r)});P.clear();await P.query({}, {get,token});resolve(fixture());await assert.rejects(pending,e=>e.name==='AbortError');await P.query({}, {get,token});assert.equal(calls,4);
 P.clear();await assert.rejects(P.query({}, {token,get:async()=>{throw Object.assign(Error('Missing'),{status:405});}}),/atualizada/);
 P.clear();await assert.rejects(P.query({}, {token,get:async()=>{session='third';return fixture();}}),/sessão/);
 P.clear();const sent=[];const supported=async(_,__,opts)=>{sent.push(opts.json);return {...fixture(),capabilities:{ingredient_order_filter:true}};};
 await P.query({}, {token,get:supported});assert.equal(P.supportsIngredientFilter(),true);
 await P.query({codigo_item:['MP1','MP1']}, {token,get:supported});assert.deepEqual(Array.from(sent[1].codigo_item),['MP1']);
 await P.query({codigo_item:['MP2']}, {token,get:supported});assert.deepEqual(Array.from(sent[2].codigo_item),['MP2']);
 await assert.rejects(P.query({codigo_item:['MP3']}, {token,get:async()=>fixture()}),/não confirmou/);
 P.clear();assert.equal(P.supportsIngredientFilter(),false);let oldBody;
 await P.query({codigo_item:['MP1']},{token,get:async(_,__,opts)=>{oldBody=opts.json;return fixture();}});assert.ok(!('codigo_item' in oldBody));
 console.log('PASS: aggregate contract, exact totals, one initial request, date alias, memory cache, refresh generation, session isolation, invalid response and missing optimized API.');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
