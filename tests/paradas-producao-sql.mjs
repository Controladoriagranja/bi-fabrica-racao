// Usage: node test.mjs <pglite module> <manual import SQL>.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite(),sql=await readFile(process.argv[3],'utf8');
await db.exec(sql);await db.exec(sql);
assert.equal(Number((await db.query('SELECT count(*) n FROM fabrica_racao.paradas_producao_cargas')).rows[0].n),1);
const counts=(await db.query('SELECT count(*) n,sum(minutos) total FROM fabrica_racao.paradas_producao_ocorrencias_atuais')).rows[0];
assert.equal(Number(counts.n),232);assert.equal(Number(counts.total),8901);
const days=(await db.query('SELECT count(*) n,sum(minutos) total,count(*) FILTER(WHERE minutos=0) zeros FROM fabrica_racao.paradas_producao_dias_atuais')).rows[0];
assert.equal(Number(days.n),30);assert.equal(Number(days.total),8901);assert.equal(Number(days.zeros),3);
assert.equal((await db.query("SELECT * FROM fabrica_racao.paradas_producao_dias_atuais WHERE data_referencia=DATE '2026-12-01'")).rows.length,0);
// A later complete report can remove all occurrences for a covered day.
await db.exec(`
INSERT INTO fabrica_racao.paradas_producao_cargas
 (empresa_codigo,unidade_codigo,periodo_inicio,periodo_fim,extraido_em,arquivo_origem,sha256_origem,versao_tratamento,conferencia,dados_origem)
 VALUES ('1','53','2026-11-02','2026-11-02','2026-12-09T10:00:00-03:00','test','test','test','{}','[]');`);
assert.equal(Number((await db.query("SELECT minutos FROM fabrica_racao.paradas_producao_dias_atuais WHERE data_referencia=DATE '2026-11-02'")).rows[0].minutos),0);
assert.equal((await db.query("SELECT * FROM fabrica_racao.paradas_producao_ocorrencias_atuais WHERE data_referencia=DATE '2026-11-02'")).rows.length,0);
assert.equal(Number((await db.query('SELECT sum(minutos) total FROM fabrica_racao.paradas_producao_dias_atuais')).rows[0].total),8901-267);
await db.close();
console.log('PASS: original 232 occurrences/8901 minutes; repeat import idempotent; coverage distinguishes zero/missing; removed occurrences never resurrect.');
