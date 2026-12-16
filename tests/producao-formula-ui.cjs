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
  const charts=[];w.echarts={init(host,theme,options){assert.equal(options.renderer,'svg');const chart={setOption(value){this.option=value;},clear(){this.option=null;},resize(){}};charts.push(chart);return chart;}};
  const files=['config.js','api.js','date-time.js','theme.js','consumo-racao-activity.js','mobile-filters.js','filters.js','producao-formula-data.js','dosagem-dispersao.js','producao-formula-panel.js','producao-formula-formulas.js','indicator-formulas.js'];
  for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,'assets/js',file),'utf8'),ctx);
  const raw=Array.from({length:51},(_,i)=>({ordem_id:String(i+1),empresa_codigo:'1',unidade_codigo:'53',data_producao:'2026-11-02',ordem_producao:'000'+(i+1),codigo_formula_ordem:i===0?'F2':'F1',sequencia_ordem:'1',produto_produzido:i===0?'Produto B':'Produto A',batches:1,peso_bruto:100,peso_liquido:98,percentual_quebra:100,percentual_quebra_real:.07,diferenca_ordem:-3,
    ingredientes:[{id:String(i+1),posicao_item:1,codigo_formula_item:'F1',sequencia_item:'1',codigo_item:'MP1',ingrediente:'Teste <sem HTML>',quantidade_formula:45.25,quantidade_calculo:46.5,uso_kg:49,percentual_uso:28.38,diferenca_kg:-7.25,diferenca_percentual:-2.15}]}));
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
  assert.equal(requests.length,1);assert.equal(el('pfNet').textContent,'4.998');assert.equal(el('pfOrderRows'),null);assert.ok(el('pf_ordem_producao'));assert.equal(el('pfOrderSearch'),null);assert.equal(el('pfBatches'),null);assert.equal(el('pfOrderDialog'),null);assert.equal(el('pfEvolution'),null);assert.equal(charts.length,6);
  assert.equal(el('pfMixValue').textContent,'100%');assert.equal(el('pfMixStatus'),null);assert.equal(el('pfMixHero').dataset.band,'alert');assert.equal(el('pfOrderDeviation').hidden,true);
  assert.equal(el('pfIngredients').querySelector('.pf-mix-chip').dataset.band,'acceptable');
  assert.equal(el('pfIngredients').querySelector('tr').children.length,14);
  const headers=[...el('pfIngredients').closest('table').querySelectorAll('thead th')];assert.equal(headers.filter(h=>h.querySelector('button')).length,14);
  for(const header of headers){header.querySelector('button').click();const first=header.getAttribute('aria-sort');assert.ok(['ascending','descending'].includes(first));header.querySelector('button').click();assert.notEqual(header.getAttribute('aria-sort'),first);assert.equal(headers.filter(h=>h.getAttribute('aria-sort')!=='none').length,1);}
  el('pfIngredientSort').value='usage';el('pfIngredientSort').dispatchEvent(new w.Event('change'));assert.equal(headers[4].getAttribute('aria-sort'),'descending');
  assert.equal(charts[0].option.series[0].markLine.data[0].yAxis,50);assert.equal(charts[0].option.yAxis.min,0);assert.equal(charts[0].option.yAxis.max,115);assert.match(w.document.title,/Eficiência/);assert.equal(charts[0].option.series[0].markArea,undefined);assert.equal(charts[0].option.series[0].smooth,.25);assert.equal(charts[0].option.series[0].smoothMonotone,'x');
  const formulaButton=el('pfMixHero').querySelector('button[data-formula-id="pf.mixing"]');
  assert.ok(formulaButton);assert.equal(el('pfMixDialog'),null);assert.equal(el('pfMixExplain'),null);
  formulaButton.click();assert.equal(el('indicatorFormulaDialog').open,true);
  const mixingSection=el('indicatorFormulaDialog').querySelector('[data-formula-section="pf.mixing"]');
  assert.ok(mixingSection.classList.contains('if-selected'));assert.match(mixingSection.textContent,/100/);assert.match(mixingSection.textContent,/aprovadas/);assert.equal(mixingSection.querySelectorAll('.if-band-table tbody tr').length,4);assert.doesNotMatch(mixingSection.textContent,/95% a 105%/);
  assert.match(mixingSection.textContent,/quantidade_calculo/);assert.match(mixingSection.textContent,/producao_formula_realizado_bi/);
  assert.equal(mixingSection.querySelector('details').open,false);
  el('indicatorFormulaDialog').querySelector('.if-close').click();assert.equal(el('indicatorFormulaDialog').open,false);
  assert.equal(el('pfDifference').textContent,'128');assert.equal(el('pfOrders').textContent,'51');assert.equal(el('pfAcceptable').textContent,'51');assert.equal(el('pfAlert').textContent,'0');
  assert.ok(Math.abs(charts[1].option.series[0].data[0].value-2.15)<1e-10);
  assert.equal(charts[3].option.series.length,4);assert.equal(charts[3].option.series[1].data[0],100);
  const withinButton=w.document.querySelector('.pf-band-toggle[data-band="within"]'),regularButton=w.document.querySelector('.pf-band-toggle[data-band="acceptable"]');
  const coefficientBefore=el('pfMixValue').textContent;assert.equal(el('pfClearBands').hidden,true);
  withinButton.click();await wait(()=>/Nenhum ingrediente/.test(el('pfIngredients').textContent));assert.equal(el('pfClearBands').hidden,false);assert.equal(withinButton.getAttribute('aria-pressed'),'true');assert.match(el('pfIngredients').textContent,/Nenhum ingrediente/);assert.equal(el('pfMixValue').textContent,coefficientBefore);
  regularButton.click();await wait(()=>!!el('pfIngredients').querySelector('.pf-mix-chip'));assert.equal(withinButton.getAttribute('aria-pressed'),'false');assert.equal(regularButton.getAttribute('aria-pressed'),'true');assert.ok(el('pfIngredients').querySelector('.pf-mix-chip'));assert.equal(el('pfAcceptable').textContent,'51');assert.equal(el('pfMixValue').textContent,coefficientBefore);
  regularButton.click();assert.equal(regularButton.getAttribute('aria-pressed'),'false');assert.ok(el('pfIngredients').querySelector('.pf-mix-chip'));withinButton.click();await wait(()=>/Nenhum ingrediente/.test(el('pfIngredients').textContent));el('pfClearBands').click();await wait(()=>!!el('pfIngredients').querySelector('.pf-mix-chip'));assert.ok(el('pfIngredients').querySelector('.pf-mix-chip'));assert.equal(withinButton.getAttribute('aria-pressed'),'false');assert.equal(el('pfClearBands').disabled,true);assert.equal(el('pfClearBands').hidden,true);
  assert.equal(charts[1].option.series[0].markLine,undefined);
  assert.equal(el('pfFrequency'),null);assert.equal(el('pfMixReal'),null);assert.equal(w.document.querySelector('.pf-source-box'),null);
  for(const button of w.document.querySelectorAll('button[data-formula-id]')){button.click();const section=el('indicatorFormulaDialog').querySelector('[data-formula-section="'+button.dataset.formulaId+'"]');assert.ok(section);assert.equal(section.querySelectorAll('.if-band-table tbody tr').length,4);el('indicatorFormulaDialog').querySelector('.if-close').click();}
  assert.match(el('pfIngredients').textContent,/-369,75/); // Original difference remains, despite +127.50 in impact.
  assert.equal(el('pfIngredients').querySelector('sem'),null);
  el('pfIngredientSearch').value='not-found';el('pfIngredientSearch').dispatchEvent(new w.Event('input'));
  assert.match(el('pfIngredients').textContent,/Nenhum ingrediente/);assert.equal(el('pfNet').textContent,'4.998');
  const choice=w.document.querySelector('#pf_codigo_formula_ordem input[value="F2"]');choice.click();
  if(mobile){
    await new Promise(r=>setTimeout(r,100));assert.equal(el('pfNet').textContent,'4.998');
    w.document.querySelector('.mobile-filter-apply').click();
  }
  await wait(()=>el('pfNet').textContent==='98');assert.equal(el('pfGross').textContent,'100');assert.equal(el('pfOrderDeviation').hidden,false);assert.ok(el('pfOrderDeviation').textContent.includes('-2,15%'));
  if(mobile)await wait(()=>!w.document.querySelector('.mobile-filter-apply').disabled);
  el('pfReload').click();await wait(()=>el('pfNet').textContent==='98'&&!el('pfReload').disabled);
  assert.equal(w.document.querySelector('#pf_codigo_formula_ordem input[value="F2"]').checked,true);
  assert.equal(el('pfMixValue').textContent,'100%');
  el('limparFormulaFiltros').click();
  if(mobile){await new Promise(r=>setTimeout(r,100));w.document.querySelector('.mobile-filter-apply').click();}
  await wait(()=>el('pfNet').textContent==='4.998');
  {
    const apply=async()=>{if(mobile){await new Promise(r=>setTimeout(r,100));w.document.querySelector('.mobile-filter-apply').click();}};
    const host=el('pf_ordem_producao'),search=host.querySelector('input[type="search"]');assert.ok(search);
    search.value='0005';search.dispatchEvent(new w.Event('input'));
    assert.equal([...host.querySelectorAll('[data-filter-option]')].filter(row=>!row.hidden&&!row.querySelector('[data-all]')).length,3);
    host.querySelector('input[value="00051"]').click();if(mobile)assert.equal(el('pfOrders').textContent,'51');await apply();await wait(()=>el('pfOrders').textContent==='1');assert.equal(el('pfMixValue').textContent,'100%');
    host.querySelector('input[value="00050"]').click();await apply();await wait(()=>el('pfOrders').textContent==='2');
    host.querySelector('[data-all]').click();await apply();await wait(()=>el('pfOrders').textContent==='51');
    host.querySelector('[data-all]').click();await apply();await wait(()=>!host.querySelector('input[value="00051"]').checked);assert.equal(el('pfOrders').textContent,'51');

  }
  // Exercise date Apply: the feed mobile panel must replay dates and invoke the original render.
  if(mobile)await wait(()=>!w.document.querySelector('.mobile-filter-apply').disabled);
  el('pfStart').value='2026-11-03';el('pfStart').dispatchEvent(new w.Event('change',{bubbles:true}));
  if(mobile){w.document.querySelector('.mobile-filter-apply').click();}
  try{await wait(()=>el('pfNet').textContent==='—');}catch(error){error.message+=` mobile=${mobile} cards=${el('pfNet').textContent} state=${el('pfState').textContent} dates=${el('pfStart').value}/${el('pfEnd').value}`;throw error;}assert.equal(el('pfNet').textContent,'—');
  assert.equal(el('pfMixValue').textContent,'—');assert.equal(el('pfMixStatus'),null);assert.equal(el('pfMixHero').dataset.band,'unavailable');assert.equal(el('pfOrderDeviation').hidden,true);
  failure=true;el('pfReload').click();await wait(()=>el('pfState').dataset.state==='error');
  assert.equal(el('pfNet').textContent,'—');assert.equal(el('pfStart').disabled,true);assert.equal(el('pfReload').disabled,false);
  assert.match(el('pfState').textContent,/permissão/);
  dom.window.close();
}
(async()=>{await scenario(false);await scenario(true);console.log('PASS: desktop/mobile analytical view, removed order UI, SVG configuration, scrolling ingredient chart, calculated vs original difference, filters, preserved reload, coefficient bands, shared formula modal and API error state.');})().catch(error=>{console.error(error);process.exitCode=1;});
