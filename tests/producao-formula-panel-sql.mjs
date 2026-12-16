// PostgreSQL real em PGlite local; nunca conecta no servidor.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {PGlite}=await import(pathToFileURL(path.resolve(process.argv[2])).href),db=new PGlite();
const ctx={};ctx.window=ctx;vm.createContext(ctx);
for(const name of ['producao-formula-data.js','producao-formula-panel.js'])vm.runInContext(await fs.readFile(path.join(root,'assets/js',name),'utf8'),ctx);
const D=ctx.ProducaoFormulaData,P=ctx.ProducaoFormulaPanel;
async function panel(start=null,end=null,products=null,formulas=null,orders=null,band=null){const {rows}=await db.query('SELECT fabrica_racao.producao_formula_painel_bi($1::date,$2::date,$3::text[],$4::text[],$5::text[],$6::text) value',[start,end,products,formulas,orders,band]);P.validate(rows[0].value);return rows[0].value;}
try{
 await db.exec(await fs.readFile(path.join(root,'../Bi-Matrizes/robos/fabrica_racao/sql/producao_formula_realizado.sql'),'utf8'));
 await db.exec(await fs.readFile(path.join(root,'sql/producao_formula_painel_bi.sql'),'utf8'));
 await db.exec(`INSERT INTO fabrica_racao.producao_formula_cargas(id,execucao_id,empresa_codigo,unidade_codigo,periodo_inicio,periodo_fim,arquivo_origem,sha256_origem,quantidade_ordens,quantidade_ingredientes,conferencia) VALUES(1,'00000000-0000-0000-0000-000000000001','1','53','2026-09-01','2026-11-30','teste','hash',5,5,'{}');
 INSERT INTO fabrica_racao.producao_formula_ordens(id,empresa_codigo,unidade_codigo,data_producao,ordem_producao,codigo_formula_ordem,sequencia_ordem,produto_produzido,batches,peso_bruto,peso_liquido,percentual_quebra,percentual_quebra_real,diferenca_ordem,carga_id)
 SELECT n,'1',CASE WHEN n=6 THEN '99' ELSE '53' END,CASE WHEN n=4 THEN '2026-09-01'::date WHEN n=3 THEN '2026-11-01'::date ELSE '2026-11-30'::date END,'000'||n,'F1','1','Produto',1,100,98,0,0,0,1 FROM generate_series(1,6)n;
 INSERT INTO fabrica_racao.producao_formula_ingredientes(ordem_id,posicao_item,codigo_formula_item,sequencia_item,codigo_item,ingrediente,quantidade_formula,quantidade_calculo,uso_kg,percentual_uso,diferenca_kg,diferenca_percentual,linha_ordem_origem,linha_item_origem)
 SELECT n,1,'F1','1','MP1','Teste',90,100,100,100,-5,CASE n WHEN 1 THEN 2.99 WHEN 2 THEN 3 WHEN 3 THEN -1 ELSE 10 END,1,2 FROM generate_series(1,4)n;
 INSERT INTO fabrica_racao.producao_formula_ingredientes(ordem_id,posicao_item,codigo_formula_item,sequencia_item,codigo_item,ingrediente,quantidade_formula,quantidade_calculo,uso_kg,percentual_uso,diferenca_kg,diferenca_percentual,linha_ordem_origem,linha_item_origem)
 VALUES(2,2,'F1','1','MP1','Teste',90,100,100,100,-5,-3,1,3);`);
 const recent=await panel();assert.equal(recent.ingredient_occurrences.contract,'dosagem-pontos-v1');assert.equal(recent.ingredient_occurrences.points.length,4);assert.equal(recent.ingredient_days.length,2);const op2=await panel(null,null,null,null,['0002']);assert.equal(op2.ingredient_occurrences.points.length,2);assert.deepEqual(op2.ingredient_occurrences.points.map(p=>p[3]),[3,-3]);assert.equal(op2.ingredient_days[0].stats.valid,2);assert.equal(op2.ingredient_days[0].stats.mean,0);assert.equal(op2.ingredient_days[0].stats.absoluteMean,3);const onlyAlert=await panel(null,null,null,null,null,'alert');assert.equal(onlyAlert.ingredient_days.length,0);assert.equal(recent.context.relatorio_inicio,'2026-11-01');assert.equal(recent.summary.ordens,4);assert.equal(recent.summary.eficiencia_mistura.value,50);assert.equal(recent.summary.eficiencia_mistura.unavailableOrders,1);assert.equal(recent.summary.peso_bruto,400);assert.equal(recent.summary.occurrences.counts.acceptable,3);assert.equal(recent.summary.eficiencia_mistura.rejectedOrders,1);
 assert.equal((await panel('2026-09-01','2026-11-30')).summary.ordens,5);
 assert.equal((await panel(null,null,null,null,['0002'])).summary.eficiencia_mistura.value,0);
 assert.equal((await panel(null,null,null,null,['0001'])).summary.eficiencia_mistura.value,100);
 const band=await panel(null,null,null,null,null,'acceptable');assert.equal(band.summary.ordens,4);assert.equal(band.items[0].stats.counts.acceptable,3);assert.equal(band.items[0].linhas,3);
 const empty=await panel('2027-01-01','2027-01-30');assert.equal(empty.summary.ordens,0);assert.equal(empty.summary.eficiencia_mistura.value,null);assert.equal(empty.items.length,0);
 await db.exec("CREATE ROLE painel_somente_leitura; GRANT USAGE ON SCHEMA fabrica_racao TO painel_somente_leitura; GRANT SELECT ON fabrica_racao.producao_formula_ordens,fabrica_racao.producao_formula_ingredientes,fabrica_racao.producao_formula_cargas TO painel_somente_leitura; SET ROLE painel_somente_leitura; BEGIN READ ONLY;");
 assert.equal((await panel()).summary.ordens,4);
 await assert.rejects(db.exec("DELETE FROM fabrica_racao.producao_formula_ordens"));await db.exec('ROLLBACK; RESET ROLE;');
 const raw=(await db.query(`SELECT to_jsonb(o)||jsonb_build_object('ordem_id',o.id::text,'ingredientes',coalesce((SELECT jsonb_agg(to_jsonb(i)) FROM fabrica_racao.producao_formula_ingredientes i WHERE i.ordem_id=o.id),'[]')) value FROM fabrica_racao.producao_formula_ordens o WHERE unidade_codigo='53' AND data_producao>='2026-11-01'`)).rows.map(r=>r.value);
 const model=D.summary(D.normalize(raw));assert.equal(model.eficiencia_mistura.value,recent.summary.eficiencia_mistura.value);assert.equal(model.occurrences.valid,recent.summary.occurrences.valid);assert.equal(model.diferenca_kg,recent.summary.diferenca_kg);
 if(process.argv[3]&&process.argv[3]!=='--stress'){
  const ref=JSON.parse(await fs.readFile(process.argv[3],'utf8')),orders=ref.rows.map(o=>({...o,id:o.ordem_id,carga_id:1})),items=ref.rows.flatMap(o=>o.ingredientes.map(i=>({...i,ordem_id:o.ordem_id,linha_ordem_origem:1,linha_item_origem:i.posicao_item+1})));
  await db.exec('TRUNCATE fabrica_racao.producao_formula_ingredientes,fabrica_racao.producao_formula_ordens');
  await db.query(`INSERT INTO fabrica_racao.producao_formula_ordens(id,empresa_codigo,unidade_codigo,data_producao,ordem_producao,codigo_formula_ordem,sequencia_ordem,produto_produzido,batches,peso_bruto,peso_liquido,percentual_quebra,percentual_quebra_real,diferenca_ordem,carga_id) SELECT id,empresa_codigo,unidade_codigo,data_producao,ordem_producao,codigo_formula_ordem,sequencia_ordem,produto_produzido,batches,peso_bruto,peso_liquido,percentual_quebra,percentual_quebra_real,diferenca_ordem,carga_id FROM jsonb_populate_recordset(NULL::fabrica_racao.producao_formula_ordens,$1::jsonb)`,[JSON.stringify(orders)]);
  // Defaults de timestamps precisam ser preservados: jsonb_populate_recordset preenche NULL para campos omitidos.
  await db.query(`INSERT INTO fabrica_racao.producao_formula_ingredientes(ordem_id,posicao_item,codigo_formula_item,sequencia_item,codigo_item,ingrediente,quantidade_formula,quantidade_calculo,uso_kg,percentual_uso,diferenca_kg,diferenca_percentual,linha_ordem_origem,linha_item_origem) SELECT ordem_id,posicao_item,codigo_formula_item,sequencia_item,codigo_item,ingrediente,quantidade_formula,quantidade_calculo,uso_kg,percentual_uso,diferenca_kg,diferenca_percentual,linha_ordem_origem,linha_item_origem FROM jsonb_populate_recordset(NULL::fabrica_racao.producao_formula_ingredientes,$1::jsonb)`,[JSON.stringify(items)]);
  const start=performance.now(),result=await panel('2026-11-01','2026-11-30');const expected=D.summary(D.normalize(ref.rows));assert.equal(result.summary.eficiencia_mistura.approvedOrders,174);assert.equal(result.summary.eficiencia_mistura.rejectedOrders,6665);assert.equal(result.summary.ingredientes,81650);assert.equal(result.summary.occurrences.counts.alert,expected.occurrences.counts.alert);
  const report={orders:result.summary.ordens,items:result.summary.ingredientes,efficiency:result.summary.eficiencia_mistura.value,queryMs:Math.round(performance.now()-start),aggregateBytes:Buffer.byteLength(JSON.stringify(result)),rawBytes:Buffer.byteLength(JSON.stringify(ref.rows))};console.log('REFERENCE',report);
  await fs.writeFile(path.resolve(root,'../_tmp/formula-performance/panel-live-reference.json'),JSON.stringify(result));
 }
 if(process.argv.includes('--stress')){
  await db.exec(`TRUNCATE fabrica_racao.producao_formula_ingredientes,fabrica_racao.producao_formula_ordens;
  INSERT INTO fabrica_racao.producao_formula_ordens(id,empresa_codigo,unidade_codigo,data_producao,ordem_producao,codigo_formula_ordem,sequencia_ordem,produto_produzido,batches,peso_bruto,peso_liquido,percentual_quebra,percentual_quebra_real,diferenca_ordem,carga_id)
  SELECT n,'1','53','2026-01-01'::date+(n%334),'OP'||n,'F1','1','Produto',1,1200,1200,0,0,0,1 FROM generate_series(1,55875)n;
  INSERT INTO fabrica_racao.producao_formula_ingredientes(ordem_id,posicao_item,codigo_formula_item,sequencia_item,codigo_item,ingrediente,quantidade_formula,quantidade_calculo,uso_kg,percentual_uso,diferenca_kg,diferenca_percentual,linha_ordem_origem,linha_item_origem)
  SELECT n,k,'F1','1','MP'||k,'Ingrediente '||k,100,100,100,0,0,CASE WHEN n%10=0 AND k=1 THEN 3 ELSE 0 END,1,k+1 FROM generate_series(1,55875)n CROSS JOIN generate_series(1,12)k;`);
  let start=performance.now();const recentStress=await panel(),recentMs=Math.round(performance.now()-start);start=performance.now();const full=await panel('2026-01-01','2026-11-30'),fullMs=Math.round(performance.now()-start);
  assert.equal(full.ingredient_occurrences.points.length,670500);assert.equal(recentStress.ingredient_occurrences.points.length,recentStress.summary.ingredientes);assert.equal(full.ingredient_occurrences.orders.length,55875);assert.equal(full.summary.ordens,55875);assert.equal(full.summary.ingredientes,670500);assert.equal(full.summary.eficiencia_mistura.rejectedOrders,5587);assert.ok(recentStress.summary.ordens<6000);
  console.log('STRESS LOCAL WASM',JSON.stringify({totalOrders:55875,totalIngredients:670500,initialOrders:recentStress.summary.ordens,recentMs,fullMs,fullResponseBytes:Buffer.byteLength(JSON.stringify(full))}));
 }
 console.log('PASS: SQL aggregation, complete 30-day default, historical range, exact 3% rejection, no duplicate weights, filters, card scope, unknown/empty orders and parity with JS model.');
}finally{await db.close();}
