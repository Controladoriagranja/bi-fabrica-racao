// PostgreSQL local em WASM; nenhuma conexão com produção.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]));
const db=new PGlite();
const sql=fs.readFileSync(process.argv[3],'utf8');
await db.exec(sql);
await db.exec(sql);
for(const [table,count] of Object.entries({cargas:1,indicadores_diarios:1020,producao_produtos_diaria:150,consumo_mp_diario:1260,posicoes_mp:42,resumos_origem:81})){
  const {rows}=await db.query(`SELECT count(*)::integer n FROM fabrica_racao.diario_fabrica_${table}`);
  assert.equal(rows[0].n,count,table);
}
let {rows}=await db.query("SELECT sum(valor)::text n FROM fabrica_racao.diario_fabrica_indicadores_atuais WHERE secao='producao' AND indicador_codigo='producao'");
assert.equal(Number(rows[0].n),20804.10);
({rows}=await db.query("SELECT count(*)::integer n FROM fabrica_racao.diario_fabrica_indicadores_atuais WHERE secao='indicadores' AND valor IS NOT NULL"));assert.equal(rows[0].n,0);
({rows}=await db.query('SELECT count(*)::integer n FROM fabrica_racao.diario_fabrica_posicoes_mp WHERE data_posicao IS NOT NULL'));assert.equal(rows[0].n,0);
// Nova versão sobreposta: guardar histórico e retornar só a versão mais recente.
await db.exec(`BEGIN;
 INSERT INTO fabrica_racao.diario_fabrica_cargas
 (empresa_codigo,unidade_codigo,planta_codigo,empresa_descricao,unidade_descricao,planta_descricao,turno,programa,periodo_inicio,periodo_fim,extraido_em,arquivo_origem,sha256_origem,versao_tratamento,conferencia,dados_origem)
 SELECT empresa_codigo,unidade_codigo,planta_codigo,empresa_descricao,unidade_descricao,planta_descricao,turno,programa,periodo_inicio,periodo_fim,extraido_em+interval '1 hour',arquivo_origem,repeat('a',64),versao_tratamento,conferencia,dados_origem FROM fabrica_racao.diario_fabrica_cargas WHERE id=1;
 INSERT INTO fabrica_racao.diario_fabrica_indicadores_diarios
 SELECT (SELECT max(id) FROM fabrica_racao.diario_fabrica_cargas),origem,data_referencia,secao,indicador_codigo,descricao_origem,unidade_origem,999,celula_origem
 FROM fabrica_racao.diario_fabrica_indicadores_diarios WHERE carga_id=1 AND data_referencia='2026-11-02' AND secao='producao' AND indicador_codigo='producao';
 COMMIT;`);
({rows}=await db.query("SELECT valor::text n FROM fabrica_racao.diario_fabrica_indicadores_atuais WHERE data_referencia='2026-11-02' AND secao='producao' AND indicador_codigo='producao'"));assert.equal(rows.length,1);assert.equal(Number(rows[0].n),999);
// Carga antiga executada depois não substitui a extração mais recente.
await db.exec(sql);
({rows}=await db.query("SELECT valor::text n FROM fabrica_racao.diario_fabrica_indicadores_atuais WHERE data_referencia='2026-11-02' AND secao='producao' AND indicador_codigo='producao'"));assert.equal(Number(rows[0].n),999);
// A consulta não soma o detalhamento de produtos ao total geral.
({rows}=await db.query('SELECT count(*)::integer n FROM fabrica_racao.diario_fabrica_produtos_atuais'));assert.equal(rows[0].n,150);
await db.close();
const failed=new PGlite();
const incorrect=sql.replace('))<>1020', '))<>1021');
assert.notEqual(incorrect,sql);
await assert.rejects(()=>failed.exec(incorrect),/Conferencia/);
await failed.exec('ROLLBACK');
({rows}=await failed.query("SELECT to_regclass('fabrica_racao.diario_fabrica_cargas')::text t"));
assert.equal(rows[0].t,null,'Carga com erro deveria reverter inclusive a criação das tabelas');
await failed.close();
console.log('PASS: SQL real PostgreSQL local, contagens, reimportação idempotente, escopo, dados ausentes, histórico e versão mais recente sem duplicar dias.');
