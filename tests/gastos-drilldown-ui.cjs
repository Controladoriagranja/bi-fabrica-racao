// Run with the local jsdom package path; only simulated API responses are used.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {JSDOM}=require(path.resolve(process.argv[2]));
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const freight=process.argv[3]==='frete',prefix=freight?'frete':'gastos';
const source={empresa_codigo:'1',unidade_codigo:'53',unidade:'Fabrica de Racao',planta_codigo:'3',planta:'Fabrica Racao Igaratinga',ano:2026,mes:10,carga_id:1,quadro:'analitico',tipo_linha:'detalhe'};
const details=[
 {...source,conta_codigo:19,conta:'CONSUMO OPERACIONAL',analitico_codigo:70,analitico:'Energia Eletrica',centro_custo_codigo:224,centro_custo:'Peletizacao',valor:100},
 {...source,conta_codigo:19,conta:'CONSUMO OPERACIONAL',analitico_codigo:70,analitico:'Energia Eletrica',centro_custo_codigo:225,centro_custo:'Extrusora',valor:50},
 {...source,conta_codigo:19,conta:'CONSUMO OPERACIONAL',analitico_codigo:71,analitico:'Agua',centro_custo_codigo:225,centro_custo:'Extrusora',valor:30},
 {...source,conta_codigo:14,conta:'REMUNERACAO DE PESSOAL',analitico_codigo:20,analitico:'Salarios e Ordenados',centro_custo_codigo:216,centro_custo:'Oficina',valor:250},
 {...source,conta_codigo:90,conta:'REMUNERACAO DE PESSOAL',analitico_codigo:20,analitico:'Salarios e Ordenados',centro_custo_codigo:201,centro_custo:'Administrativo',valor:70},
 {...source,mes:11,conta_codigo:19,conta:'CONSUMO OPERACIONAL',analitico_codigo:70,analitico:'Energia Eletrica',centro_custo_codigo:224,valor:50},
 {...source,mes:11,conta_codigo:14,conta:'REMUNERACAO DE PESSOAL',analitico_codigo:20,analitico:'Salarios e Ordenados',centro_custo_codigo:201,valor:50}
].map((r,i)=>({...r,chave_hash:'detail-'+i}));
const checks=[{...source,soma_detalhes:500,total_destino:500,total_custo_producao:500,producao_kg:1000,gastos_operacionais_kg:.5,diferenca_custo:0,diferenca_detalhes:0,chave_hash:'check-1'},
 {...source,mes:11,soma_detalhes:100,total_destino:100,total_custo_producao:100,producao_kg:2000,gastos_operacionais_kg:.05,diferenca_custo:0,diferenca_detalhes:0,chave_hash:'check-2'}];
async function scenario(multi){
 const dom=new JSDOM(read(prefix+'-detalhamento.html'),{url:'http://localhost/'+prefix+'-detalhamento.html?ano=2026&planta_codigo=3'+(multi?'':'&mes=10'),runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,ctx=dom.getInternalVMContext();
 let requests=0;
 w.apiGet=async endpoint=>{requests++;const table=endpoint.split('/').at(-1);assert.ok([prefix+'_detalhes',prefix+'_conferencia'].includes(table));const dados=table===prefix+'_detalhes'?details:checks.map(r=>({...r,frete_kg:r.gastos_operacionais_kg}));return {esquema:'fabrica_racao',tabela:table,dados,pagina:1,tamanho:500,total:dados.length,total_paginas:1};};
 w.formatarDataHoraBR=v=>v;
 for(const file of ['config','filters','gastos-mensal','gastos-drilldown',prefix+'-detalhamento'])vm.runInContext(read('assets/js/'+file+'.js'),ctx);
 for(let i=0;i<30&&w.document.querySelectorAll('.expense-account-link').length!==2;i++)await new Promise(r=>setImmediate(r));
 const E=id=>w.document.getElementById(id),cells=tr=>[...tr.children].map(td=>td.textContent),rows=()=>[...E('materialRows').children];
 assert.equal(requests,2);assert.equal(rows().length,2);
 if(!multi)assert.ok(E('freightCheck').textContent.includes(freight?'Frete no Custo Produção':'Gastos Operacionais no Custo Produção'));
 assert.equal(rows()[0].firstChild.textContent,'REMUNERACAO DE PESSOAL');
 assert.equal(E('materialHeaders').children.length,multi?6:4);
 assert.ok(E('materialTotals').textContent.includes('100,00%'));
 assert.equal(E('materialTotals').lastElementChild.lastElementChild.textContent,multi?'0,2000':'0,5000');
 const rootHeader=E('materialHeaders').firstChild;rootHeader.firstChild.click();assert.equal(E('materialHeaders').firstChild.getAttribute('aria-sort'),'ascending');
 assert.equal(E('materialSearch'),null);
 assert.equal(rows().length,2);assert.equal(rows()[0].firstChild.textContent,'CONSUMO OPERACIONAL');
 const rootTotal=E('materialTotals').textContent;
 rows()[0].querySelector('a').click();
 assert.equal(E('expenseBack').hidden,false);
 assert.equal(E('expenseBreadcrumb').textContent,'Todas as contas›CONSUMO OPERACIONAL');
 assert.equal(rows().length,2);assert.equal(E('materialRows').querySelectorAll('a').length,freight?0:2);
 assert.equal(rows()[0].firstChild.textContent,'Energia Eletrica');
 assert.equal(cells(rows()[0]).at(-2),multi?'33,33%':'30,00%');
 assert.equal(cells(rows()[0]).at(-1),multi?'0,0667':'0,1500');
 assert.equal(E('materialTotals').lastElementChild.children[1].textContent,'180,00');
 assert.equal(E('materialTotals').lastElementChild.children[multi?3:1].textContent,multi?'230,00':'180,00');
 if(!freight){
  const analyticSubtotal=rows()[0].children[multi?3:1].textContent;
  const analyticFoot=E('materialTotals').textContent;
  const sortBefore=E('materialHeaders').children[multi?3:1].getAttribute('aria-sort');
  rows()[0].querySelector('a').click();
  assert.equal(E('materialRows').querySelector('a'),null);
  assert.equal(rows().length,multi?3:2,'each original record must remain separate');
  assert.equal(E('materialHeaders').children.length,multi?12:10);
  assert.equal(E('expenseBreadcrumb').textContent,'Todas as contas›CONSUMO OPERACIONAL›Energia Eletrica');
  assert.ok(E('materialCount').textContent.startsWith((multi?3:2)+' lançamento(s)'));
  assert.equal(E('materialTotals').firstChild.children[multi?3:1].textContent,analyticSubtotal);
  assert.equal(E('materialTotals').firstChild.children[0].colSpan,7);
  assert.equal(cells(rows()[0]).at(-2),multi?'16,67%':'20,00%');
  E('materialHeaders').firstChild.firstChild.click();
  E('expenseBack').click();
  assert.equal(E('expenseBreadcrumb').textContent,'Todas as contas›CONSUMO OPERACIONAL');
  assert.equal(E('materialTotals').textContent,analyticFoot);
  assert.equal(E('materialHeaders').children[multi?3:1].getAttribute('aria-sort'),sortBefore);
  rows()[0].querySelector('a').click();
  E('expenseBreadcrumb').querySelectorAll('a')[1].click();
  assert.equal(E('expenseBreadcrumb').textContent,'Todas as contas›CONSUMO OPERACIONAL');
 }
 E('materialHeaders').lastChild.firstChild.click();
 E('expenseBack').click();assert.equal(E('materialHeaders').firstChild.getAttribute('aria-sort'),'ascending');
 assert.equal(E('materialTotals').textContent,rootTotal);
 rows()[0].querySelector('a').click();E('expenseBreadcrumb').querySelector('a').click();assert.equal(E('expenseBack').hidden,true);
 assert.ok(E('materialCount').textContent.startsWith('2 conta(s)'));
 for(const name of ['CONSUMO OPERACIONAL','REMUNERACAO DE PESSOAL']){
  [...E('materialRows').querySelectorAll('a')].find(a=>a.textContent===name).click();
  const accountTotal=E('materialTotals').lastElementChild.children[multi?3:1].textContent;
  const cents=text=>Math.round(Number(text.replaceAll('.','').replace(',','.'))*100);
  assert.equal(rows().reduce((sum,r)=>sum+cents(r.children[multi?3:1].textContent),0),cents(accountTotal));
  E('expenseBack').click();
 }
 assert.equal(requests,2,'navigation and sorting must not query API');
 dom.window.close();
}
(async()=>{await scenario(false);await scenario(true);console.log('PASS: single/multiple months, grouped values, sort preservation, search removed, breadcrumb/back, footers, percentages, precision and unchanged request count.');})().catch(error=>{console.error(error);process.exitCode=1;});
