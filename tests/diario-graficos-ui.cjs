// Run with the local jsdom path. All responses are simulated from local fixtures.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {JSDOM}=require(path.resolve(process.argv[2])),root=path.resolve(__dirname,'..');
const fixture=name=>JSON.parse(fs.readFileSync(path.join(root,'../_tmp/'+name),'utf8'));
const main=fixture('diario-painel-fixture.json'),transport=fixture('diario-transporte-fixture.json'),stock=fixture('estoque-painel-fixture.json'),alcance=fixture('diario-alcance-fixture.json');
const wait=async predicate=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('UI timeout');};
(async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'diario-da-fabrica.html'),'utf8'),{runScripts:'outside-only',url:'http://localhost',pretendToBeVisual:true}),w=dom.window,ctx=dom.getInternalVMContext();
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.getPortalToken=()=> 'test';
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'))};
 const charts=[];w.echarts={init(host,theme,options){assert.equal(options.renderer,'svg');const chart={setOption(o){this.option=o},resize(){},dispose(){this.disposed=true}};charts.push(chart);return chart;}};
 let requests=0;
 w.apiGet=async(endpoint,params)=>{requests++;if(endpoint.endsWith('/paradas_producao_dias_atuais')){const dados=main.periodos.map(data_referencia=>({empresa_codigo:'1',unidade_codigo:'53',data_referencia,minutos:10}));return {esquema:'fabrica_racao',tabela:'paradas_producao_dias_atuais',pagina:1,tamanho:500,total:dados.length,total_paginas:1,dados};}return structuredClone(params.alcance?alcance:params.estoque?stock:params.linhas?transport:main);};
 for(const file of ['config','filters','diario-graficos','diario-paradas','diario-fabrica'])vm.runInContext(fs.readFileSync(path.join(root,'assets/js/'+file+'.js'),'utf8'),ctx);
 await wait(()=>w.document.querySelector('.diario-stock-row [data-stock-summary=total]')?.textContent!=='—'&&w.document.querySelector('.diario-paradas-row')?.getAttribute('aria-busy')==='false');
 const doc=w.document,rows=()=>[...doc.querySelectorAll('.diario-table-scroll tbody tr:not(.diario-section)')],parent=()=>doc.querySelector('.diario-table-scroll').textContent;
 assert.equal(doc.querySelectorAll('.diario-chart-trigger').length,rows().length);
 const count=requests,initial=parent();
 for(const row of rows()){
  row.querySelector('.diario-chart-trigger').click();
  const dialog=doc.querySelector('.diario-chart-dialog');assert.equal(dialog.open,true);
  assert.equal(dialog.querySelector('[data-chart-period=dia]').getAttribute('aria-pressed'),'true');
  assert.ok(dialog.querySelector('#diarioGraficoAno').textContent.includes('2026'));
  const chart=charts.at(-1),numeric=[...row.children].slice(2,-2).map(c=>c.textContent);
  const rendered=Array.from(chart.option.series[0].data,v=>v==null?'—':new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(v));
  assert.deepEqual(rendered,numeric,'chart values must exactly match table cells: '+row.firstChild.textContent);
  const dayOption=dialog.querySelector('#diarioGraficoDia input[value]');
  dayOption.checked=false;dayOption.dispatchEvent(new w.Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,1));
  assert.ok(chart.option.series[0].data.length<rendered.length,'graph calendar filter applies locally');
  dialog.querySelector('.diario-chart-reset').click();
  dialog.querySelector('[data-chart-period=semana]').click();assert.equal(dialog.querySelector('[data-chart-period=semana]').getAttribute('aria-pressed'),'true');
  dialog.querySelector('.diario-chart-reset').click();assert.equal(dialog.querySelector('[data-chart-period=dia]').getAttribute('aria-pressed'),'true');
  dialog.querySelector('.diario-chart-close').click();assert.equal(chart.disposed,true);
 }
 assert.equal(requests,count);assert.equal(parent(),initial);
 doc.querySelector('[data-period=semana]').click();await wait(()=>doc.querySelector('thead th:nth-child(3)')?.textContent.startsWith('Semana')&&doc.querySelector('.diario-paradas-row')?.getAttribute('aria-busy')==='false');
 rows()[0].querySelector('.diario-chart-trigger').click();assert.equal(doc.querySelector('[data-chart-period=semana]').getAttribute('aria-pressed'),'true');doc.querySelector('.diario-chart-close').click();
 doc.querySelector('[data-diario-view=alcance]').click();await wait(()=>doc.querySelector('table.diario-alcance tbody .diario-chart-trigger'));
 const alcanceCount=requests,table=parent();assert.equal(doc.querySelectorAll('.diario-chart-trigger').length,rows().length);
 rows()[0].querySelector('.diario-chart-trigger').click();assert.equal(doc.querySelector('[data-chart-period=semana]').getAttribute('aria-pressed'),'true');
 assert.ok(doc.querySelector('.diario-chart-context').textContent.includes('Alcance'));
 doc.querySelector('[data-chart-period=mes]').click();assert.equal(requests,alcanceCount);assert.equal(parent(),table);
 doc.querySelector('.diario-chart-close').click();dom.window.close();
 console.log('PASS: all rows/totals/stock/stops/materials have icons; exact table values; inherited grouping/year/month/day; independent filters, SVG, disposal and zero extra API calls.');
})().catch(error=>{console.error(error);process.exitCode=1;});
