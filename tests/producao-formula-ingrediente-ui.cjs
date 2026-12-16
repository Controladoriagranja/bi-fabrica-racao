// DOM integration tests; no browser, network, robot or PostgreSQL server is used.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
if(!process.argv[2])throw Error('Informe o caminho do pacote jsdom usado nos testes.');
const {JSDOM}=require(path.resolve(process.argv[2]));
const root=path.resolve(__dirname,'..');
const wait=async predicate=>{for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out waiting for DOM update.');};
async function scenario(mobile){
  const html=fs.readFileSync(path.join(root,'producao-formula-realizado.html'),'utf8');
  const dom=new JSDOM(html,{url:'http://localhost/producao-formula-realizado.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,ctx=dom.getInternalVMContext();
  w.matchMedia=()=>({matches:mobile,addEventListener(){},removeEventListener(){}});
  w.ResizeObserver=class{observe(){}};
  for(const [key,value] of Object.entries({'--pf-mix-green':'#00843d','--pf-mix-red':'#d12838','--pf-frequency-amber':'#B36B00'}))w.document.body.style.setProperty(key,value);w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'));};
  const charts=[];w.echarts={init(host,theme,options){assert.equal(options.renderer,'svg');const handlers={},zrHandlers={};const chart={handlers,zrHandlers,on(k,f){handlers[k]=f;},off(k){delete handlers[k];},getZr(){return {on(k,f){zrHandlers[k]=f;},off(k){delete zrHandlers[k];}};},setOption(value){this.option=value;},clear(){this.option=null;},resize(){}};charts.push(chart);return chart;}};
  const files=['config.js','api.js','date-time.js','theme.js','consumo-racao-activity.js','mobile-filters.js','filters.js','producao-formula-data.js','dosagem-dispersao.js','producao-formula-panel.js','producao-formula-formulas.js','indicator-formulas.js'];
  for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,'assets/js',file),'utf8'),ctx);
  const raw=Array.from({length:51},(_,i)=>({ordem_id:String(i+1),empresa_codigo:'1',unidade_codigo:'53',data_producao:'2026-11-02',ordem_producao:'000'+(i+1),codigo_formula_ordem:i===0?'F2':'F1',sequencia_ordem:'1',produto_produzido:i===0?'Produto B':'Produto A',batches:1,peso_bruto:100,peso_liquido:98,percentual_quebra:100,percentual_quebra_real:.07,diferenca_ordem:-3,
    ingredientes:[{id:String(i+1),posicao_item:1,codigo_formula_item:'F1',sequencia_item:'1',codigo_item:'MP1',ingrediente:'Teste <sem HTML>',quantidade_formula:45.25,quantidade_calculo:46.5,uso_kg:49,percentual_uso:28.38,diferenca_kg:-7.25,diferenca_percentual:-2.15}]}));
  raw[0].ingredientes[0].codigo_item="MP2";
  const context={...w.ProducaoFormulaData.summary(w.ProducaoFormulaData.normalize(raw)),contrato:'producao-formula-v1',empresa_codigo:'1',unidade_codigo:'53',versao_dados:'test-v1',inicio:'2026-11-02',fim:'2026-11-02',relatorio_inicio:'2026-11-01',relatorio_fim:'2026-11-30',importado_em:'2026-11-30T12:00:00-03:00'};
  w.getPortalToken=()=> 'test-session';
  let failure=false;
  const requests=[];
  w.apiGet=async(endpoint,params,options)=>{
    if(failure)throw Error('Sem permissão de leitura');assert.equal(endpoint,'/api/portal/fabrica_racao/dados/producao_formula_realizado_bi');assert.ok(options.json);requests.push(options.json);
    const D=w.ProducaoFormulaData,body=options.json,all=D.normalize(raw),inicio=body.inicio||context.relatorio_inicio,fim=body.fim||context.relatorio_fim,current={...body,inicio,fim};
    const chosen=all.filter(r=>D.matches(r,current)),items=body.faixa?chosen.map(r=>({...r,ingredientes:r.ingredientes.filter(i=>i.desvio.status===body.faixa)})):chosen;
    const ingredientDays=[...new Set(items.map(o=>o.data_producao))].flatMap(day=>D.ingredients(items.filter(o=>o.data_producao===day)).map(i=>({data:day,codigo_item:i.codigo_item,ingrediente:i.ingrediente,ordens:i.ordens,stats:i.stats})));
    const ingredientDict=[...new Map(items.flatMap(o=>o.ingredientes).map(i=>[JSON.stringify([i.codigo_item,i.ingrediente]),[i.codigo_item,i.ingrediente]])).values()],ingredientIndexes=new Map(ingredientDict.map((i,n)=>[JSON.stringify(i),n]));
    const occurrences={contract:'dosagem-pontos-v1',orders:chosen.map(o=>[o.ordem_id,o.ordem_producao,o.data_producao]),ingredients:ingredientDict,points:items.flatMap((o,oi)=>o.ingredientes.map(i=>[oi,ingredientIndexes.get(JSON.stringify([i.codigo_item,i.ingrediente])),i.posicao_item,i.desvio.value]))};
    return {contract:'producao-formula-painel-v2',empresa_codigo:'1',unidade_codigo:'53',context:{...context,relatorio_inicio:inicio,relatorio_fim:fim,padrao_inicio:context.relatorio_inicio,padrao_fim:context.relatorio_fim},ingredient_occurrences:occurrences,ingredient_days:ingredientDays,summary:D.summary(chosen),items:D.ingredients(items),days:D.evolution(chosen),options:D.options(all,current)};
  };
  vm.runInContext(fs.readFileSync(path.join(root,'assets/js/producao-formula.js'),'utf8'),ctx);
  const el=id=>w.document.getElementById(id);
  await wait(()=>el('pfNet').textContent==='4.998');
  if(mobile)await wait(()=>!w.document.querySelector('.mobile-filter-apply').disabled);
  assert.ok(el('pf_codigo_item'));assert.deepEqual([...el('pfFilters').children].map(n=>n.querySelector('input[type=date]')?.id||n.querySelector('.checkbox-multiselect')?.id),['pfStart','pfEnd','pf_produto_produzido','pf_codigo_item','pf_codigo_formula_ordem','pf_ordem_producao']);
  const before=requests.length,host=el('pf_codigo_item');assert.ok(host.querySelector('input[type=search]'));host.querySelector('input[value="MP2"]').click();
  if(mobile){await new Promise(r=>setTimeout(r,100));w.document.querySelector('.mobile-filter-apply').click();}
  await wait(()=>el('pfIngredients').querySelectorAll('tr').length===1&&el('pfIngredients').textContent.includes('MP2'));
  assert.equal(el('pfOrders').textContent,'51');assert.equal(el('pfNet').textContent,'4.998');assert.equal(el('pfMixValue').textContent,'100%');assert.equal(requests.length,before);assert.ok(requests.every(body=>!('codigo_item' in body)));
  assert.equal(charts[1].option.yAxis.data.length,1);assert.equal(charts[3].option.yAxis.data.length,1);assert.equal(charts[5].option.series.filter(s=>s.type==='scatter').reduce((n,s)=>n+s.data.length,0),1);assert.equal(charts[5].option.series.filter(s=>s.type==='line').length,0);for(const period of ['semana','mes','dia']){w.document.querySelector('[data-scatter-period='+period+']').click();assert.equal(requests.length,before);assert.equal(w.document.querySelector('[data-scatter-period='+period+']').getAttribute('aria-pressed'),'true');assert.equal(charts[5].option.series.filter(s=>s.type==='scatter').reduce((n,s)=>n+s.data.length,0),1);}assert.equal(charts[5].option.series[0].markLine.data.length,7);
  host.querySelector('input[value="MP1"]').click();
  if(mobile){await new Promise(r=>setTimeout(r,100));w.document.querySelector('.mobile-filter-apply').click();}
  await wait(()=>el('pfIngredients').querySelectorAll('tr').length===2);
  host.querySelector('input[type=search]').value='MP2';host.querySelector('input[type=search]').dispatchEvent(new w.Event('input'));assert.equal([...host.querySelectorAll('[data-filter-option]')].filter(row=>!row.hidden&&!row.querySelector('[data-all]')).length,1);
  el('limparFormulaFiltros').click();if(mobile){await new Promise(r=>setTimeout(r,100));w.document.querySelector('.mobile-filter-apply').click();}
  await wait(()=>!host.querySelector('input[value="MP2"]').checked);assert.equal(el('pfOrders').textContent,'51');

  await wait(()=>el('pfIngredients').querySelectorAll('tr').length===2);
  const callCount=requests.length;
  // Os dois graficos usam a mesma selecao, inclusive no mobile sem exigir Aplicar.
  for(const index of [1,3]){
    const chart=charts[index],row=chart.option.yAxis.data.findIndex(v=>v.startsWith('MP2'));
    chart.handlers.click({componentType:'series',dataIndex:row});
    await wait(()=>el('pfIngredients').querySelectorAll('tr').length===1&&el('pfIngredients').textContent.includes('MP2'));
    assert.ok(host.querySelector('input[value="MP2"]').checked);assert.equal(el('pfOrders').textContent,'51');
    assert.match(el('pfState').textContent,/aguarda atualização da API/);
    el('pfStart').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));assert.ok(host.querySelector('input[value="MP2"]').checked);
    chart.handlers.click({componentType:'series',dataIndex:0});
    await wait(()=>el('pfIngredients').querySelectorAll('tr').length===2);
  }
  charts[1].handlers.click({componentType:'series',dataIndex:1});await wait(()=>el('pfIngredients').querySelectorAll('tr').length===1);
  charts[1].zrHandlers.click({target:null});await wait(()=>el('pfIngredients').querySelectorAll('tr').length===2);
  charts[3].handlers.click({componentType:'yAxis',value:charts[3].option.yAxis.data[1]});await wait(()=>el('pfIngredients').querySelectorAll('tr').length===1);
  w.document.body.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));await wait(()=>el('pfIngredients').querySelectorAll('tr').length===2);
  assert.equal(requests.length,callCount);
  dom.window.close();
}
(async()=>{await scenario(false);await scenario(true);console.log('PASS: ingredient filter after product, search, multiselect, charts/table scope, unchanged order indicators and API calls before API upgrade, both chart clicks and labels, repeat/blank/outside clearing, controls preserved and mobile Apply.');})().catch(error=>{console.error(error);process.exitCode=1;});

