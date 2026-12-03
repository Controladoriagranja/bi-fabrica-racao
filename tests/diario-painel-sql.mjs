import fs from 'node:fs';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]));const db=new PGlite();
await db.exec(fs.readFileSync(process.argv[3],'utf8'));await db.exec(fs.readFileSync('sql/diario_fabrica_painel.sql','utf8'));
async function panel(period='dia',years=null,months=null,days=null,defaults=false){return (await db.query('SELECT fabrica_racao.diario_fabrica_painel_bi($1::integer[],$2::integer[],$3::integer[],NULL,$4,$5) p',[years,months,days,period,defaults])).rows[0].p;}
const daily=await panel('dia',null,null,null,true);assert.equal(daily.periodos.length,30);assert.equal(daily.linhas.length,6);assert.equal(daily.filtros_padrao.mes,11);
const pre=daily.linhas.find(r=>r.codigo==='257');assert.equal(pre.dias_com_valor,10);assert.equal(pre.total,924.68);assert.equal(pre.media,92.468);
const total=daily.linhas.at(-1);assert.equal(total.dias_com_valor,27);assert.ok(Math.abs(total.total-20804.12)<.1);
for(const mode of ['semana','mes']){const p=await panel(mode);assert.equal(p.linhas[1].media,pre.media);assert.equal(p.linhas[1].total,pre.total);assert.equal(p.linhas.at(-1).total,total.total);}
assert.equal((await panel('dia',[2025])).periodos.length,0);assert.equal((await panel('dia',[2025])).linhas[0].total,null);
assert.equal((await panel('dia',[2026],[11],[2])).periodos.length,1);
// Zero explícito entra no denominador; NULL não entra.
await db.exec("UPDATE fabrica_racao.diario_fabrica_producao_produtos_diaria SET quantidade=0 WHERE produto_codigo='257' AND data_referencia='2026-11-01'");const zero=(await panel()).linhas[1];assert.equal(zero.dias_com_valor,11);assert.equal(zero.total,pre.total);
fs.writeFileSync(process.argv[4],JSON.stringify(daily));await db.close();console.log('PASS: defaults, five products, daily/weekly/monthly totals, daily means, empty filters, explicit zero and no double counting.');
