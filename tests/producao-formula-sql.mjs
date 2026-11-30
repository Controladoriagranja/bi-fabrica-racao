// Executes PostgreSQL SQL in an isolated local PGlite database, never on the server.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const here=path.dirname(fileURLToPath(import.meta.url));
if(!process.argv[2])throw Error('Informe o caminho do módulo PGlite de teste.');
const {PGlite}=await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db=new PGlite();
try {
  await db.exec(await fs.readFile(path.resolve(here,'../../Bi-Matrizes/robos/fabrica_racao/sql/producao_formula_realizado.sql'),'utf8'));
  await db.exec(`
    INSERT INTO fabrica_racao.producao_formula_cargas(id,execucao_id,empresa_codigo,unidade_codigo,periodo_inicio,periodo_fim,arquivo_origem,sha256_origem,quantidade_ordens,quantidade_ingredientes,conferencia)
    VALUES (1,'00000000-0000-0000-0000-000000000001','1','53','2026-11-01','2026-11-30','teste','hash',2,3,'{}'),
           (2,'00000000-0000-0000-0000-000000000002','1','53','2026-11-01','2026-11-30','teste','hash',2,3,'{}');
    INSERT INTO fabrica_racao.producao_formula_ordens(id,empresa_codigo,unidade_codigo,data_producao,ordem_producao,codigo_formula_ordem,sequencia_ordem,produto_produzido,batches,peso_bruto,peso_liquido,percentual_quebra,percentual_quebra_real,diferenca_ordem,carga_id)
    VALUES (1,'1','53','2026-11-02','OP1','F1','1','Produto',1,100,98,100,.07,-3,2),
           (2,'1','53','2026-11-03','OP2','F1','1','Produto',1,100,98,100,.07,-3,2),
           (3,'1','99','2026-11-03','OUTRA','F1','1','Outra unidade',1,999,999,0,0,0,2);
    INSERT INTO fabrica_racao.producao_formula_ingredientes(ordem_id,posicao_item,codigo_formula_item,sequencia_item,codigo_item,ingrediente,quantidade_formula,quantidade_calculo,uso_kg,percentual_uso,diferenca_kg,diferenca_percentual,linha_ordem_origem,linha_item_origem)
    VALUES (1,1,'F1','1','MP1','Repetido',45.25,46.5,60,28.38,-7.25,-2.15,10,11),
           (1,2,'F1','1','MP1','Repetido',45.25,46.5,38,28.38,-7.25,-2.15,10,12),
           (2,1,'F1','1','MP1','Repetido',45.25,46.5,98,28.38,-7.25,-2.15,20,21);
  `);
  await db.exec(await fs.readFile(path.resolve(here,'../sql/producao_formula_realizado_bi.sql'),'utf8'));
  const {rows:[context]}=await db.query('SELECT * FROM fabrica_racao.producao_formula_contexto_bi');
  assert.equal(Number(context.ordens),2);assert.equal(Number(context.ingredientes),3);
  assert.equal(Number(context.peso_bruto),200);assert.equal(Number(context.peso_liquido),196);
  assert.equal(Number(context.uso_kg),196);assert.equal(context.ultima_carga_id,'2');
  assert.equal(Number(context.quantidade_formula),135.75);assert.equal(Number(context.diferenca_kg),-21.75);
  const {rows}=await db.query('SELECT * FROM fabrica_racao.producao_formula_realizado_bi ORDER BY _carga_id,_ordem');
  assert.equal(rows.length,2);assert.equal(rows[0].ingredientes.length,2);
  assert.equal(rows[0].ingredientes[0].percentual_uso,28.38);assert.equal(rows[0].ingredientes[1].posicao_item,2);
  assert.equal(rows.reduce((sum,row)=>sum+Number(row.peso_bruto),0),200);
  const count=await db.query('SELECT count(*) n FROM fabrica_racao.producao_formula_realizado_bi');assert.equal(Number(count.rows[0].n),2);
  await db.exec(await fs.readFile(path.resolve(here,'../sql/producao_formula_realizado_conferencia.sql'),'utf8'));
  console.log('PASS: real PostgreSQL SQL execution in isolated database, order cardinality, separate sums, scope isolation, repeated ingredients, raw percentages and two-load deduplication.');
} finally {await db.close();}
