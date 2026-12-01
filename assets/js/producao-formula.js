(() => {
  'use strict';
  const D=ProducaoFormulaData,E=id=>document.getElementById(id);
  const fields=[['produto_produzido','Produto'],['codigo_formula_ordem','Fórmula']].map(([apiKey,label])=>({id:'pf_'+apiKey,apiKey,label,multi:true,search:true}));
  let snapshot=null,selected=[],request=null,loadId=0,mixIngredientAxis=null,distributionAxis=null,differenceChart=null,mixEvolutionChart=null,mixIngredientsChart=null;
  let analytics={items:[],days:[]},diagnostics={};
  window.ProducaoFormulaPerformance=Object.freeze({read:()=>JSON.parse(JSON.stringify(diagnostics))});
  const num=(value,digits=2)=>value===null||value===undefined?'—':value.toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:digits});
  const percent=value=>value===null||value===undefined?'—':num(value)+'%';
  const date=value=>value?value.split('-').reverse().join('/'):'—';
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
  const bandIds={within:'Within',acceptable:'Acceptable',outside:'Outside',alert:'Alert'};
  const activeBands=new Set();let visibleIngredients=[];
  const bandButtons=[...document.querySelectorAll('.pf-band-card')].map(card=>{
    const button=text('button','Filtrar ingredientes');button.type='button';button.className='pf-band-toggle';button.dataset.band=card.dataset.band;button.setAttribute('aria-pressed','false');card.append(button);
    button.onclick=()=>{if(!snapshot)return;try{snapshot.assertSession();const key=card.dataset.band;activeBands.has(key)?activeBands.delete(key):activeBands.add(key);updateBandSelection();renderIngredients();drawCharts();}catch(error){fail(error);}};
    return button;
  });
  function updateBandSelection(){
    visibleIngredients=activeBands.size?D.ingredients(selected.map(order=>({...order,ingredientes:order.ingredientes.filter(item=>activeBands.has(item.desvio.status))})).filter(order=>order.ingredientes.length)):analytics.items;
    for(const button of bandButtons){const pressed=activeBands.has(button.dataset.band);button.setAttribute('aria-pressed',String(pressed));button.textContent=pressed?'✓ Selecionado · clique para remover':'Filtrar ingredientes';button.closest('article').classList.toggle('is-selected',pressed);}
    E('pfClearBands').disabled=!snapshot||!activeBands.size;
    E('pfBandHint').textContent=activeBands.size?`Filtrando ocorrências: ${bandButtons.filter(b=>activeBands.has(b.dataset.band)).map(b=>b.closest('article').querySelector('h2').textContent).join(' + ')}. Clique novamente para desmarcar. O coeficiente das ordens permanece completo.`:'Clique nos cards para filtrar os gráficos de ingredientes e a tabela. Você pode combinar faixas. O coeficiente das ordens permanece completo.';
  }
  E('pfClearBands').onclick=()=>{if(!snapshot)return;try{snapshot.assertSession();activeBands.clear();updateBandSelection();renderIngredients();drawCharts();}catch(error){fail(error);}};
  let tableSort={key:'usage',direction:'desc'};
  const sortValues={code:r=>r.codigo_item,ingredient:r=>r.ingrediente,formula:r=>r.quantidade_formula,calculation:r=>r.quantidade_calculo,usage:r=>r.uso_kg,differenceSigned:r=>r.diferenca_kg,mean:r=>r.stats.mean,deviation:r=>r.stats.absoluteMean,maximum:r=>r.stats.max,within:r=>r.stats.counts.within,acceptable:r=>r.stats.counts.acceptable,outside:r=>r.stats.counts.outside,alerts:r=>r.stats.counts.alert,orders:r=>r.ordens,difference:r=>r.diferenca_kg===null?null:Math.abs(r.diferenca_kg),alertPct:r=>r.stats.percentages.alert,withinPct:r=>r.stats.percentages.within};
  const sortCollator=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
  const columnKeys=['code','ingredient','formula','calculation','usage','differenceSigned','mean','deviation','maximum','within','acceptable','outside','alerts','orders'];
  const customSortOption=text('option','Ordenação pelo cabeçalho');customSortOption.value='column';customSortOption.hidden=true;customSortOption.disabled=true;E('pfIngredientSort').append(customSortOption);
  const sortHeaders=[...E('pfIngredients').closest('table').querySelectorAll('thead th')];
  function updateSortHeaders(){for(const header of sortHeaders){const active=header.dataset.sortKey===tableSort.key;header.setAttribute('aria-sort',active?(tableSort.direction==='asc'?'ascending':'descending'):'none');header.querySelector('.pf-sort-arrow').textContent=active?(tableSort.direction==='asc'?'↑':'↓'):'↕';}}
  sortHeaders.forEach((header,index)=>{
    const key=columnKeys[index],label=header.textContent,button=text('button',label),arrow=text('span','↕');header.dataset.sortKey=key;button.type='button';button.className='pf-sort-button';arrow.className='pf-sort-arrow';arrow.setAttribute('aria-hidden','true');button.append(arrow);button.title='Ordenar por '+label+(D.bands.some(b=>b.key===key)||key==='alerts'?' (quantidade de ocorrências)':'');header.replaceChildren(button);
    button.onclick=()=>{if(!snapshot)return;try{snapshot.assertSession();tableSort={key,direction:tableSort.key===key?(tableSort.direction==='asc'?'desc':'asc'):['code','ingredient'].includes(key)?'asc':'desc'};customSortOption.textContent=`${label} ${tableSort.direction==='asc'?'↑':'↓'}`;customSortOption.hidden=false;E('pfIngredientSort').value='column';renderIngredients();}catch(error){fail(error);}};
  });
  updateSortHeaders();
  function legend(host){for(const band of D.bands){const item=text('span',`${band.range} — ${band.label}`);item.dataset.band=band.key;host.append(item);}}
  document.querySelectorAll('[data-band-legend]').forEach(legend);
  function chip(value){const result=D.classify(value),badge=text('span',percent(value));badge.className='pf-mix-chip';badge.dataset.band=result.status;badge.title=result.label+' · Classificação antes do arredondamento';return badge;}
  function occurrenceText(stats){return D.bands.map(b=>`${b.label}: ${num(stats.counts[b.key],0)} (${percent(stats.percentages[b.key])})`).join('\n');}
  function renderMix(result){
    const mix=result?.coeficiente_mistura;
    E('pfMixValue').textContent=percent(mix?.value);
    for(const band of D.bands){const suffix=bandIds[band.key];E('pf'+suffix).textContent=result?num(result.occurrences.counts[band.key],0):'—';E('pf'+suffix+'Pct').textContent=result?`${percent(result.occurrences.percentages[band.key])} das ocorrências válidas`:'—';}
    E('pfValidity').textContent=result?`${num(result.occurrences.valid,0)} ocorrências classificáveis · ${num(result.occurrences.invalid,0)} sem base de cálculo · ${mix.validOrders} ordens na média · ${mix.invalidOrders} ordens sem coeficiente completo.`:'';
    const example=mix?.value==null?'Sem ordens com coeficiente completo neste recorte.':`Recorte atual: média de ${mix.validOrders} coeficientes de ordens = ${percent(mix.value)}. ${mix.invalidOrders} ordens sem coeficiente completo, excluídas da média.`;
    const values=filters.values(),filterContext=`Filtros: ${date(E('pfStart').value)} a ${date(E('pfEnd').value)} · Produto: ${values.produto_produzido?.join(', ')||'Todos'} · Fórmula: ${values.codigo_formula_ordem?.join(', ')||'Todas'} · Número da ordem contém: ${E('pfOrderSearch').value.trim()||'Todos'}.`;
    FormulaRegistry.updateMixingContext({example,filterContext,importContext:`Última importação: ${snapshot?.context.importado_em?formatarDataHoraBR(snapshot.context.importado_em):'—'}.`});
  }
  const message=(id,value,colspan)=>{const row=document.createElement('tr'),cell=text('td',value);cell.colSpan=colspan;row.append(cell);E(id).replaceChildren(row);};
  for(const field of fields){const host=document.createElement('div');host.className='filter-field';const control=document.createElement('div');control.id=field.id;control.className='checkbox-multiselect';host.append(text('span',field.label),control);E('pfFilters').append(host);}
  // Keep the free-text order field after the existing selectors.
  E('pfFilters').append(E('pfOrderSearch').closest('label'));
  class FormulaFilters extends FilterController {
    normalizeOptions(_,items){return items;}
    loadOptions(options){return FeedActivity.run(()=>super.loadOptions(options));}
    clearMobileFilters(){this.clear();activeBands.clear();resetDates();E('pfOrderSearch').value='';E('pfIngredientSearch').value='';}
  }
  const filters=new FormulaFilters({fields,contextProvider:()=>({inicio:E('pfStart').value,fim:E('pfEnd').value,ordem_pesquisa:E('pfOrderSearch').value.trim()}),
    optionsProvider:async current=>snapshot?D.options(snapshot.rows,current,fields.map(field=>field.apiKey)):{},onChange:()=>FeedActivity.run(render)});
  function state(value,error=false){E('pfState').hidden=!value;E('pfState').textContent=value||'';E('pfState').dataset.state=error?'error':'info';E('pfState').setAttribute('role',error?'alert':'status');}
  function enabled(value){for(const id of ['pfStart','pfEnd','pfOrderSearch','pfClearOrder','pfIngredientSearch','pfIngredientSort','limparFormulaFiltros'])E(id).disabled=!value;for(const field of fields)filters.getState(field).button.disabled=!value;sortHeaders.forEach(header=>header.querySelector('button').disabled=!value);bandButtons.forEach(button=>button.disabled=!value);E('pfClearBands').disabled=!value||!activeBands.size;}
  function clear(){
    selected=[];analytics={items:[],days:[]};updateBandSelection();for(const id of ['pfNet','pfGross','pfOrders','pfDifference','pfUpdated'])E(id).textContent='—';renderMix(null);
    message('pfIngredients','Aguardando dados válidos.',14);E('pfIngredientTotals').replaceChildren();E('pfIngredientCount').textContent='';
    E('pfMixChartNote').textContent='';E('pfDistributionNote').textContent='';
    for(const chart of [mixIngredientAxis,distributionAxis,differenceChart,mixEvolutionChart,mixIngredientsChart])chart?.clear();
  }
  function fail(error){snapshot=null;enabled(false);clear();state(error.message||'Não foi possível consultar a produção.',true);}
  function resetDates(){if(!snapshot)return;const c=snapshot.context;E('pfStart').value=c.relatorio_inicio||c.inicio||'';E('pfEnd').value=c.relatorio_fim||c.fim||'';}
  function render(){
    if(!snapshot)return;const started=performance.now();
    try{
      snapshot.assertSession();const inicio=E('pfStart').value,fim=E('pfEnd').value;
      if(!inicio||!fim||inicio>fim){clear();state('Informe um período válido.',true);return;}
      const currentFilters={...filters.values(),inicio,fim,ordem_pesquisa:E('pfOrderSearch').value.trim()};
      selected=snapshot.rows.filter(row=>D.matches(row,currentFilters));
      analytics={items:D.ingredients(selected),days:D.evolution(selected)};
      updateBandSelection();
      const result=D.summary(selected),context=snapshot.context;renderMix(result);
      E('pfNet').textContent=num(result.peso_liquido);E('pfGross').textContent=num(result.peso_bruto);E('pfOrders').textContent=num(result.ordens,0);E('pfDifference').textContent=num(result.desvio_calculo_kg);
      E('pfUpdated').textContent=context.importado_em?formatarDataHoraBR(context.importado_em):'—';
      E('pfContext').textContent=`Empresa 1 · Unidade 53 · ${num(result.ordens,0)} ordens · ${num(result.ingredientes,0)} ocorrências de ingredientes`;
      E('pfPeriod').textContent=`${date(inicio)} a ${date(fim)} · Data da produção`;
      state(selected.length?'':'Nenhuma ordem nos filtros selecionados.');renderIngredients();drawCharts();diagnostics.renderMs=Math.round(performance.now()-started);
    }catch(error){fail(error);}
  }
  function renderIngredients(){
    const query=normalize(E('pfIngredientSearch').value),rows=visibleIngredients.filter(row=>!query||normalize(row.codigo_item+' '+row.ingrediente).includes(query));
    const sortValue=sortValues[tableSort.key],direction=tableSort.direction==='asc'?1:-1;
    rows.sort((a,b)=>{const x=sortValue(a),y=sortValue(b),tie=sortCollator.compare(a.codigo_item,b.codigo_item)||sortCollator.compare(a.ingrediente,b.ingrediente);if(x===null||y===null)return x===y?tie:x===null?1:-1;return direction*(typeof x==='string'?sortCollator.compare(x,y):x-y)||tie;});
    updateSortHeaders();
    const appendStats=(row,stats)=>{
      row.append(text('td',percent(stats.mean)));
      for(const value of [stats.absoluteMean,stats.max]){const cell=document.createElement('td');cell.append(chip(value));row.append(cell);}
      for(const band of D.bands){const cell=text('td',`${num(stats.counts[band.key],0)} (${percent(stats.percentages[band.key])})`);cell.dataset.band=band.key;row.append(cell);}
    };
    const body=E('pfIngredients');body.replaceChildren();
    for(const item of rows){const row=document.createElement('tr');for(const key of ['codigo_item','ingrediente','quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg'])row.append(text('td',typeof item[key]==='number'||item[key]===null?num(item[key]):item[key]));appendStats(row,item.stats);row.append(text('td',num(item.ordens,0)));body.append(row);}
    if(!rows.length)message('pfIngredients','Nenhum ingrediente nesta pesquisa.',14);
    const footer=E('pfIngredientTotals');footer.replaceChildren();
    if(rows.length){const total=D.ingredientTotals(rows),row=document.createElement('tr');row.append(text('td',''),text('td',query?'Total exibido':'Total'));
      for(const key of ['quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg'])row.append(text('td',num(total[key])));
      appendStats(row,total.stats);row.append(text('td','—'));footer.append(row);
    }
    const invalid=rows.reduce((sum,row)=>sum+row.stats.invalid,0);
    E('pfIngredientCount').textContent=`${num(rows.length,0)} ingredientes · ${num(invalid,0)} ocorrências sem base${query?' · pesquisa apenas nesta tabela':''}`;
  }
  function chartInit(id){return echarts.init(E(id),null,{renderer:'svg'});}
  function drawCharts(){
    if(!selected.length){for(const chart of [mixIngredientAxis,distributionAxis,differenceChart,mixEvolutionChart,mixIngredientsChart])chart?.clear();return;}
    const style=getComputedStyle(document.body),color=name=>style.getPropertyValue(name).trim(),font=style.fontFamily;
    const dark=document.documentElement.dataset.theme==='dark',neutral=color('--pf-series-neutral');
    const bandColor=key=>color('--pf-band-'+key),intensity=value=>bandColor(D.classify(value).status)||color('--muted-foreground');
    const tooltip={trigger:'axis',confine:true,renderMode:'richText',backgroundColor:color('--card'),borderColor:color('--border'),textStyle:{color:color('--foreground'),fontFamily:font,fontSize:12}};
    const axis={axisLabel:{color:color('--foreground'),fontSize:11,hideOverlap:true},axisLine:{lineStyle:{color:color('--border')}},axisTick:{show:false},splitLine:{lineStyle:{color:color('--border')}}};
    const days=analytics.days,values=days.map(row=>row.coeficiente_mistura.value).filter(v=>v!==null),lo=Math.min(100,...values),hi=Math.max(100,...values),padding=Math.max(2,(hi-lo)*.08);
    mixEvolutionChart??=chartInit('pfMixEvolution');
    const oldZoom=mixEvolutionChart.getOption?.()?.dataZoom?.[0],zoom=oldZoom?{start:oldZoom.start,end:oldZoom.end}:{};
    mixEvolutionChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:65,right:24,top:24,bottom:65},
      tooltip:{...tooltip,formatter:params=>{const row=days[params[0].dataIndex],m=row.coeficiente_mistura;return `${date(row.data)}\nCoeficiente médio: ${percent(m.value)}\nOrdens: ${row.ordens} (${m.validOrders} válidas; ${m.invalidOrders} sem coeficiente)\n${occurrenceText(row.occurrences)}\nSem base: ${row.occurrences.invalid}`;}},
      xAxis:{...axis,type:'category',data:days.map(row=>date(row.data))},yAxis:{...axis,type:'value',min:lo-padding,max:hi+padding,axisLabel:{...axis.axisLabel,formatter:v=>percent(v)}},
      dataZoom:[{type:'slider',height:16,bottom:10,...zoom,...(dark?{fillerColor:'rgba(183,182,232,.2)',handleStyle:{color:neutral}}:{})}],
      series:[{name:'Coeficiente médio das ordens',type:'line',smooth:.25,smoothMonotone:'x',connectNulls:false,symbolSize:6,lineStyle:{color:neutral},itemStyle:{color:neutral},markLine:{silent:true,symbol:['none','none'],label:{show:false},lineStyle:{color:color('--muted-foreground'),type:'dotted'},data:[{yAxis:100}]},data:days.map(row=>row.coeficiente_mistura.value)}]},true);
    const ranked=visibleIngredients.filter(i=>i.stats.valid).sort((a,b)=>b.stats.absoluteMean-a.stats.absoluteMean||a.codigo_item.localeCompare(b.codigo_item));
    const distribution=[...ranked].sort((a,b)=>b.stats.percentages.alert-a.stats.percentages.alert||b.stats.percentages.outside-a.stats.percentages.outside||a.codigo_item.localeCompare(b.codigo_item));
    const unavailable=visibleIngredients.filter(i=>!i.stats.valid),note=`${ranked.length} ingredientes com ocorrências válidas · ${visibleIngredients.reduce((n,i)=>n+i.stats.invalid,0)} ocorrências sem base, excluídas dos percentuais.${unavailable.length?' Sem ocorrências válidas: '+unavailable.map(i=>i.codigo_item+' · '+i.ingrediente).join('; '):''} Role para ver todos.${activeBands.size?' Percentuais e médias usam somente as ocorrências das faixas selecionadas.':''}`;
    E('pfMixChartNote').textContent=note;E('pfDistributionNote').textContent=note;
    mixIngredientsChart??=chartInit('pfMixIngredients');mixIngredientAxis??=chartInit('pfMixIngredientAxis');differenceChart??=chartInit('pfDifferences');distributionAxis??=chartInit('pfDistributionAxis');
    function bars(hostId,axisId,chart,fixed,rows,max,series,formatter){
      const host=E(hostId),scroll=host.parentElement;host.style.height=`${Math.max(295,rows.length*32+24)}px`;E(axisId).style.marginRight=`${scroll.offsetWidth-scroll.clientWidth}px`;
      const left=Math.min(170,Math.max(105,host.clientWidth*.30)),right=65,range={min:0,max};chart.resize();fixed.resize();
      fixed.setOption({animation:false,textStyle:{fontFamily:font},grid:{left,right,top:1,bottom:30},xAxis:{...axis,...range,type:'value',axisLabel:{...axis.axisLabel,formatter:v=>percent(v)},splitLine:{show:false}},yAxis:{type:'value',show:false},series:[]},true);
      if(!rows.length){chart.clear();return;}
      chart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left,right,top:12,bottom:12},tooltip:{...tooltip,formatter:params=>formatter(rows[params[0].dataIndex])},
        xAxis:{...axis,...range,type:'value',axisLabel:{show:false},axisLine:{show:false}},yAxis:{...axis,type:'category',inverse:true,data:rows.map(r=>r.codigo_item+' · '+r.ingrediente),axisLabel:{...axis.axisLabel,width:left-15,overflow:'truncate'}},series},true);
    }
    bars('pfMixIngredients','pfMixIngredientAxis',mixIngredientsChart,mixIngredientAxis,ranked,Math.max(6,...ranked.map(i=>i.stats.absoluteMean*1.15)),[{type:'bar',barMaxWidth:18,
      label:{show:true,position:'right',color:color('--foreground'),fontSize:11,formatter:p=>percent(p.value)},
      data:ranked.map(i=>({value:i.stats.absoluteMean,itemStyle:{color:intensity(i.stats.absoluteMean)}}))}],row=>`${row.codigo_item} · ${row.ingrediente}\nDif % médio absoluto: ${percent(row.stats.absoluteMean)}\nDif % médio assinado: ${percent(row.stats.mean)}\nMaior desvio: ${percent(row.stats.max)}\nOrdens: ${row.ordens}\n${occurrenceText(row.stats)}\nSem base: ${row.stats.invalid}`);
    bars('pfDifferences','pfDistributionAxis',differenceChart,distributionAxis,distribution,100,D.bands.map(band=>({name:band.label,type:'bar',stack:'distribution',barMaxWidth:20,itemStyle:{color:bandColor(band.key)},
      label:{show:true,position:'inside',color:['acceptable','outside'].includes(band.key)?'#101015':'#ffffff',fontSize:10,formatter:p=>{const width=E('pfDifferences').clientWidth,plot=width-Math.min(170,Math.max(105,width*.30))-65,label=percent(p.value);return plot*p.value/100>=label.length*6+8?label:'';}},labelLayout:{hideOverlap:true},data:distribution.map(i=>i.stats.percentages[band.key])})),row=>`${row.codigo_item} · ${row.ingrediente}\nOcorrências válidas: ${row.stats.valid} · Ordens: ${row.ordens}\n${occurrenceText(row.stats)}\nDiferença acumulada (origem): ${num(row.diferenca_kg)} kg\nRealizado − cálculo: ${num(row.desvio_calculo_kg)} kg\nDesvio médio absoluto: ${percent(row.stats.absoluteMean)}\nSem base: ${row.stats.invalid}`);
  }
  async function load(){
    const started=performance.now();
    const previous=snapshot?{values:filters.values(),inicio:E('pfStart').value,fim:E('pfEnd').value}:null;
    const id=++loadId;request?.abort();request=new AbortController();snapshot=null;enabled(false);clear();state('Consultando ordens e ingredientes…');E('pfReload').disabled=true;
    const finish=ApiActivity.begin();
    try{
      const result=await D.load({signal:request.signal,onProgress:(count,total)=>{if(id===loadId)state(`Carregando ordens: ${num(count,0)} de ${num(total,0)}…`);}});
      if(id!==loadId)return;snapshot=result;
      const c=result.context;E('pfStart').min=c.inicio&&c.relatorio_inicio?[c.inicio,c.relatorio_inicio].sort()[0]:c.inicio||'';E('pfEnd').max=c.fim&&c.relatorio_fim?[c.fim,c.relatorio_fim].sort().at(-1):c.fim||'';
      if(previous){E('pfStart').value=previous.inicio;E('pfEnd').value=previous.fim;}else resetDates();
      filters.clear();if(previous)for(const field of fields)filters.set(field.apiKey,previous.values[field.apiKey]||[]);
      await filters.loadOptions({preserve:!!previous});if(id!==loadId)return;enabled(true);
      if(!result.rows.length){clear();state('Nenhuma ordem importada para empresa 1 e unidade 53.');return;}
      render();
      diagnostics={...diagnostics,...result.timings,readyMs:Math.round(performance.now()-started),orders:result.rows.length};
      console.info('[Produção Fórmula] tempos em ms',window.ProducaoFormulaPerformance.read());
    }catch(error){if(id===loadId&&error.name!=='AbortError')fail(error);}
    finally{finish();if(id===loadId)E('pfReload').disabled=false;}
  }
  E('pfReload').onclick=load;
  E('limparFormulaFiltros').onclick=async()=>{if(!snapshot)return;try{filters.clear();activeBands.clear();resetDates();E('pfIngredientSearch').value='';E('pfOrderSearch').value='';await filters.loadOptions({preserve:false});await FeedActivity.run(render);}catch(error){fail(error);}};
  for(const id of ['pfStart','pfEnd','pfOrderSearch'])E(id).addEventListener('change',async()=>{if(!snapshot||matchMedia('(max-width:767px)').matches)return;try{await filters.loadOptions({preserve:true});await FeedActivity.run(render);}catch(error){fail(error);}});
  let orderTimer;
  E('pfOrderSearch').addEventListener('input',()=>{clearTimeout(orderTimer);orderTimer=setTimeout(()=>E('pfOrderSearch').dispatchEvent(new Event('change',{bubbles:true})),180);});
  E('pfClearOrder').onclick=()=>{clearTimeout(orderTimer);E('pfOrderSearch').value='';E('pfOrderSearch').dispatchEvent(new Event('change',{bubbles:true}));E('pfOrderSearch').focus();};
  E('pfIngredientSearch').oninput=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};
  E('pfIngredientSort').onchange=()=>{if(snapshot){try{snapshot.assertSession();const key=E('pfIngredientSort').value;if(sortValues[key])tableSort={key,direction:'desc'};renderIngredients();}catch(error){fail(error);}}};
  document.addEventListener('dashboard:theme-changed',drawCharts);
  function resizeCharts(){
    for(const [hostId,axisId,chart,fixed] of [['pfMixIngredients','pfMixIngredientAxis',mixIngredientsChart,mixIngredientAxis],['pfDifferences','pfDistributionAxis',differenceChart,distributionAxis]]){
      const host=E(hostId),scroll=host.parentElement,left=Math.min(170,Math.max(105,host.clientWidth*.30));E(axisId).style.marginRight=`${scroll.offsetWidth-scroll.clientWidth}px`;
      for(const instance of [chart,fixed]){instance?.resize();if(instance?.getOption?.()?.xAxis)instance.setOption({grid:{left,right:65}});}
    }
    mixEvolutionChart?.resize();
  }
  const chartResize=new ResizeObserver(resizeCharts);
  document.querySelectorAll('.pf-chart,.pf-ingredient-axis').forEach(host=>chartResize.observe(host));
  window.addEventListener('resize',resizeCharts);
  window.addEventListener('focus',()=>{if(snapshot)try{snapshot.assertSession();}catch(error){fail(error);}});
  filters.register();enabled(false);load();
})();
