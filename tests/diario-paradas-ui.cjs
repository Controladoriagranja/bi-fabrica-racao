// Run with a local jsdom package path. Existing local diary fixtures, no real API.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {JSDOM}=require(path.resolve(process.argv[2])),root=path.resolve(__dirname,'..');
const fixture=name=>JSON.parse(fs.readFileSync(path.join(root,'../_tmp/'+name),'utf8'));
const production=fixture('diario-painel-fixture.json'),transport=fixture('diario-transporte-fixture.json'),stock=fixture('estoque-painel-fixture.json');
const wait=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}throw Error('UI timeout');};
async function scenario(mode){
 const inherited=mode==='inherited',url='http://localhost/diario-da-fabrica.html'+(inherited?'?origem=visao-geral&data_inicio=2026-11-02&data_fim=2026-11-03&periodo=dia':'');
 const dom=new JSDOM(fs.readFileSync(path.join(root,'diario-da-fabrica.html'),'utf8'),{runScripts:'outside-only',url,pretendToBeVisual:true}),w=dom.window,ctx=dom.getInternalVMContext();
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.getPortalToken=()=> 'test';
 let requests=0,release,firstSignal;
 const data=production.periodos.map(data_referencia=>({empresa_codigo:'1',unidade_codigo:'53',data_referencia,minutos:10}));data.find(r=>r.data_referencia==='2026-11-02').minutos=0;
 const response=dados=>({esquema:'fabrica_racao',tabela:'paradas_producao_dias_atuais',pagina:1,tamanho:500,total:dados.length,total_paginas:dados.length?1:0,dados});
 w.apiGet=async(endpoint,params,options)=>{
  if(endpoint.endsWith('/paradas_producao_dias_atuais')){
   requests++;
   if(mode==='error')throw Error('simulated unavailable API');
   if(mode==='empty')return response([]);
   if(mode==='stale'&&requests===1){firstSignal=options.signal;return new Promise(resolve=>release=()=>resolve(response(data.map(r=>({...r,minutos:9999})))));}
   return response(data);
  }
  return structuredClone(params.estoque?stock:params.linhas?transport:production);
 };
 for(const file of ['config','filters','diario-paradas','diario-paradas-detalhes','diario-periodo','diario-fabrica'])vm.runInContext(fs.readFileSync(path.join(root,'assets/js/'+file+'.js'),'utf8'),ctx);
 await wait(()=>requests===1);await new Promise(r=>setTimeout(r,20));
 const row=()=>w.document.querySelector('.diario-paradas-row');
 assert.ok(row());assert.equal(row().previousElementSibling.className,'diario-total');
 assert.ok(row().nextElementSibling.textContent.includes('Transporte de Ração'));assert.equal(row().children[1].textContent,'min');
 assert.equal(Boolean(row().querySelector('.diario-stops-link')),(mode==='success'||mode==='empty'||inherited));assert.equal(w.document.querySelectorAll('.diario-section').length,3);
 assert.equal(w.document.querySelectorAll('.diario-emphasis').length,4);
 const numericCells=()=>[...row().children].slice(2).map(c=>c.textContent);
 if(mode==='error')assert.ok(numericCells().every(v=>v==='—'));if(mode==='empty')assert.ok(numericCells().every(v=>v==='0'));
 if(mode==='success'){
  await wait(()=>row().getAttribute('aria-busy')==='false');
  const shown=[...row().querySelectorAll('[data-stops-period]')].map(c=>c.dataset.stopsPeriod),expected=shown.length*10-(shown.includes('2026-11-02')?10:0);
  assert.equal(row().querySelector('[data-stops-period="2026-11-02"]').textContent,'0');
  assert.equal(row().lastChild.textContent,new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(expected));
  w.document.querySelector('[data-period=semana]').click();await wait(()=>requests===2&&row()?.getAttribute('aria-busy')==='false');
  assert.equal(row().lastChild.textContent,new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(expected));
  w.document.querySelector('[data-period=mes]').click();await wait(()=>requests===3&&row()?.getAttribute('aria-busy')==='false');
  assert.equal(row().children.length,5);assert.equal(row().children[2].textContent,row().lastChild.textContent);
 }
 if(mode==='stale'){
  w.document.querySelector('[data-period=mes]').click();await wait(()=>requests===2&&row()?.getAttribute('aria-busy')==='false');
  assert.equal(firstSignal.aborted,true);const current=row().textContent;release();await new Promise(r=>setTimeout(r,20));assert.equal(row().textContent,current);
 }
 if(inherited){
  await wait(()=>row().getAttribute('aria-busy')==='false');
  assert.deepEqual([...row().querySelectorAll('[data-stops-period]')].map(c=>c.dataset.stopsPeriod),['2026-11-02','2026-11-03']);
  assert.equal(row().lastChild.textContent,'10');
  w.document.getElementById('limparDiarioFiltros').click();await wait(()=>requests>=2&&row()?.getAttribute('aria-busy')==='false');
  assert.ok(row().querySelectorAll('[data-stops-period]').length>2,'Clearing filters removes the inherited date range');
 }
 assert.ok(w.document.querySelector('.diario-stock-row'));
 dom.window.close();
}
(async()=>{for(const mode of ['success','empty','error','stale','inherited'])await scenario(mode);console.log('PASS: row position, day/week/month, zero/missing, isolated failure, stale cancellation, inherited overview dates and filter reset.');})().catch(error=>{console.error(error);process.exitCode=1;});
