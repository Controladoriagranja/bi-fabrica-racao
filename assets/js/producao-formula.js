(() => {
  'use strict';
  const D=ProducaoFormulaData,P=ProducaoFormulaPanel,E=id=>document.getElementById(id);
  const fields=[['produto_produzido','Produto'],['codigo_item','Ingrediente'],['codigo_formula_ordem','Fórmula'],['ordem_producao','Número da ordem de produção']].map(([apiKey,label])=>({id:'pf_'+apiKey,apiKey,label,multi:true,search:true}));
  let snapshot=null,selectedCount=0,viewId=0,request=null,loadId=0,mixIngredientAxis=null,distributionAxis=null,differenceChart=null,mixEvolutionChart=null,mixIngredientsChart=null,scatterChart=null;
  let scatterPeriod='dia',analytics={items:[],days:[],occurrences:null},diagnostics={};
  window.ProducaoFormulaPerformance=Object.freeze({read:()=>JSON.parse(JSON.stringify(diagnostics))});
  const num=(value,digits=2)=>value===null||value===undefined?'—':value.toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:digits});
  const percent=value=>value===null||value===undefined?'—':num(value)+'%';
  const date=value=>value?value.split('-').reverse().join('/'):'—';
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
  const bandIds={within:'Within',acceptable:'Acceptable',outside:'Outside',alert:'Alert'};
  const activeBands=new Set();let visibleIngredients=[],chartIngredientSelection=null;
  const bandButtons=[...document.querySelectorAll('.pf-band-card')].map(card=>{
    const button=text('button','Filtrar ingredientes');button.type='button';button.className='pf-band-toggle';button.dataset.band=card.dataset.band;button.setAttribute('aria-pressed','false');card.append(button);
    button.onclick=()=>{if(!snapshot)return;try{snapshot.assertSession();const key=card.dataset.band;const wasSelected=activeBands.has(key);activeBands.clear();if(!wasSelected)activeBands.add(key);updateBandSelection();void FeedActivity.run(render);}catch(error){fail(error);}};
    return button;
  });
  function updateBandSelection(){
    const ingredients=filters.values().codigo_item||[];visibleIngredients=analytics.items.filter(item=>!ingredients.length||ingredients.includes(item.codigo_item));
    for(const button of bandButtons){const pressed=activeBands.has(button.dataset.band);button.setAttribute('aria-pressed',String(pressed));button.textContent=pressed?'✓ Selecionado · clique para remover':'Filtrar ingredientes';button.closest('article').classList.toggle('is-selected',pressed);}
    E('pfClearBands').disabled=!snapshot||!activeBands.size;E('pfClearBands').hidden=!activeBands.size;
    E('pfBandHint').textContent=activeBands.size?`Filtrando ocorrências: ${bandButtons.filter(b=>activeBands.has(b.dataset.band)).map(b=>b.closest('article').querySelector('h2').textContent).join(' + ')}. Clique novamente para desmarcar. A eficiência usa todas as ordens dos filtros superiores.`:'Clique nos cards para filtrar os gráficos de ingredientes e a tabela. Selecione uma faixa por vez. A eficiência usa todas as ordens dos filtros superiores.';
  }
  E('pfClearBands').onclick=()=>{if(!snapshot)return;try{snapshot.assertSession();activeBands.clear();updateBandSelection();void FeedActivity.run(render);}catch(error){fail(error);}};
  function clearChartIngredient(){
    if(!chartIngredientSelection||!snapshot)return;
    chartIngredientSelection=null;filters.set('codigo_item',[]);void FeedActivity.run(render);
  }
  function selectChartIngredient(code){
    if(!snapshot)return;
    try{snapshot.assertSession();const current=filters.values().codigo_item||[];
      if(chartIngredientSelection===code&&current.length===1&&current[0]===code){clearChartIngredient();return;}
      chartIngredientSelection=code;filters.set('codigo_item',[code]);void FeedActivity.run(render);
    }catch(error){fail(error);}
  }
  function bindIngredientChart(chart,hostId,rows){
    const host=E(hostId);host.title='Clique no ingrediente para filtrar. Clique novamente ou fora dos gráficos para remover.';host.style.cursor='pointer';
    chart.off?.('click');chart.on?.('click',event=>{
      const row=event.componentType==='yAxis'?rows.find(r=>r.codigo_item+' · '+r.ingrediente===event.value):event.componentType==='series'||event.componentType===undefined?rows[event.dataIndex]:null;
      if(row)selectChartIngredient(row.codigo_item);
    });
    const zr=chart.getZr?.();if(zr){if(host.pfBlankClick)zr.off('click',host.pfBlankClick);host.pfBlankClick=event=>{if(!event.target)clearChartIngredient();};zr.on('click',host.pfBlankClick);}
  }
  document.addEventListener('click',event=>{
    if(!chartIngredientSelection||event.target.closest('.pf-chart,.pf-ingredient-axis,.filter-card,.checkbox-multiselect,button,a,input,select,textarea,label,dialog,[data-formula-mount]'))return;
    clearChartIngredient();
  });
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
    const mix=result?.eficiencia_mistura;
    E('pfMixValue').textContent=percent(mix?.value);
    E('pfMixHero').dataset.band=D.classifyEfficiency(mix?.value).status;
    for(const band of D.bands){const suffix=bandIds[band.key];E('pf'+suffix).textContent=result?num(result.occurrences.counts[band.key],0):'—';E('pf'+suffix+'Pct').textContent=result?`${result.occurrences.percentages[band.key]===null?'—':num(result.occurrences.percentages[band.key],0)+'%'} das ocorrências válidas`:'—';}
    const example=mix?.value==null?'Sem ordens neste recorte; eficiência indisponível.':`Recorte atual: ${mix.approvedOrders} ordens aprovadas / ${mix.totalOrders} ordens totais × 100 = ${percent(mix.value)}. Reprovadas por desvio: ${mix.rejectedOrders}; sem base e sem erro comprovado: ${mix.unavailableOrders}. Meta: ${D.efficiencyTarget}%.`;
    const values=filters.values(),filterContext=`Filtros: ${date(E('pfStart').value)} a ${date(E('pfEnd').value)} · Produto: ${values.produto_produzido?.join(', ')||'Todos'} · Fórmula: ${values.codigo_formula_ordem?.join(', ')||'Todas'} · Ordens selecionadas: ${values.ordem_producao?.length>10?values.ordem_producao.length+' selecionadas':values.ordem_producao?.join(', ')||'Todas'}.`;
    FormulaRegistry.updateMixingContext({example,filterContext,importContext:`Última importação: ${snapshot?.context.importado_em?formatarDataHoraBR(snapshot.context.importado_em):'—'}.`});
  }
  const message=(id,value,colspan)=>{const row=document.createElement('tr'),cell=text('td',value);cell.colSpan=colspan;row.append(cell);E(id).replaceChildren(row);};
  for(const field of fields){const host=document.createElement('div');host.className='filter-field';const control=document.createElement('div');control.id=field.id;control.className='checkbox-multiselect';host.append(text('span',field.label),control);if(field.apiKey==='codigo_item')host.title='Filtra os gráficos por ingrediente e a tabela. Eficiência, pesos e cards continuam no recorte das ordens.';E('pfFilters').append(host);}
  class FormulaFilters extends FilterController {
    buildMulti(field){const state=super.buildMulti(field);state?.search?.setAttribute('aria-label','Buscar em '+field.label);return state;}
    renderMultiOptions(field,options,selected){
      if(field.apiKey!=='ordem_producao'||options.length<=500){const state=this.getState(field);state.pfVirtual=false;return super.renderMultiOptions(field,options,selected);}
      const state=this.buildMulti(field),available=new Set(options.map(o=>o.value));state.pfVirtual=true;state.options=options;state.displayOptions=options;
      state.selected=new Set([...(selected===undefined?state.selected:selected)].filter(v=>available.has(v)));state.button.disabled=false;this.applySearch(field);this.updateButton(field);
    }
    applySearch(field){
      const state=this.getState(field);if(!state.pfVirtual)return super.applySearch(field);
      const query=normalize(state.search?.value),matches=state.options.filter(o=>normalize(o.label).includes(query)),shown=matches.slice(0,200);
      state.list.replaceChildren();
      const row=(label,value,all=false)=>{const host=document.createElement('label'),input=document.createElement('input');host.className='checkbox-option';host.dataset.filterOption='';host.dataset.filterLabel=label;input.type='checkbox';if(all){input.dataset.all='';input.checked=state.selected.size===state.options.length;input.indeterminate=state.selected.size>0&&!input.checked;}else{input.value=value;input.checked=state.selected.has(value);}host.append(input,text('span',label));state.list.append(host);
        input.onchange=async()=>{if(this.silent)return;if(all){state.selected=input.checked?new Set(state.options.map(o=>o.value)):new Set();}else if(input.checked)state.selected.add(value);else state.selected.delete(value);this.updateButton(field);this.applySearch(field);await this.emitChange();};};
      row('Selecionar tudo','',true);shown.forEach(o=>row(o.label,o.value));
      const note=text('p',matches.length>200?`Mostrando 200 de ${num(matches.length,0)} resultados. Refine a busca para localizar outra ordem.`:matches.length?'':'Nenhum resultado');note.className='pf-order-results';note.setAttribute('role','status');if(note.textContent)state.list.append(note);
    }
    normalizeOptions(_,items){return items;}
    loadOptions(options){return FeedActivity.run(()=>super.loadOptions(options));}
    clearMobileFilters(){this.clear();activeBands.clear();resetDates();E('pfIngredientSearch').value='';}
  }
  function ingredientOptions(result){
    const unique=new Map();for(const item of result.items)unique.set(item.codigo_item,{value:item.codigo_item,label:item.codigo_item+' — '+item.ingrediente});
    return {...result.options,codigo_item:[...unique.values()].sort((a,b)=>sortCollator.compare(a.label,b.label))};
  }
  const filters=new FormulaFilters({fields,contextProvider:()=>({inicio:E('pfStart').value,fim:E('pfEnd').value,faixa:[...activeBands][0]||null}),
    optionsProvider:async current=>!snapshot?{}:(!current.inicio||!current.fim||current.inicio>current.fim)?ingredientOptions(snapshot):ingredientOptions(await P.query(current,{signal:request?.signal})),onChange:()=>{chartIngredientSelection=null;return FeedActivity.run(render);}});
  function state(value,error=false){E('pfState').hidden=!value;E('pfState').textContent=value||'';E('pfState').dataset.state=error?'error':'info';E('pfState').setAttribute('role',error?'alert':'status');}
  function enabled(value){for(const id of ['pfStart','pfEnd','pfIngredientSearch','pfIngredientSort','limparFormulaFiltros'])E(id).disabled=!value;for(const field of fields)filters.getState(field).button.disabled=!value;sortHeaders.forEach(header=>header.querySelector('button').disabled=!value);bandButtons.forEach(button=>button.disabled=!value);E('pfClearBands').disabled=!value||!activeBands.size;}
  function clear(){
    E('pfScatterStatus').textContent='';E('pfOrderDeviation').hidden=true;E('pfOrderDeviation').textContent='';
    selectedCount=0;analytics={items:[],days:[],occurrences:null};updateBandSelection();for(const id of ['pfNet','pfGross','pfOrders','pfDifference','pfUpdated'])E(id).textContent='—';renderMix(null);
    message('pfIngredients','Aguardando dados válidos.',14);E('pfIngredientTotals').replaceChildren();E('pfIngredientCount').textContent='';
    for(const chart of [mixIngredientAxis,distributionAxis,differenceChart,mixEvolutionChart,mixIngredientsChart,scatterChart])chart?.clear();
  }
  function fail(error){snapshot=null;enabled(false);clear();state(error.message||'Não foi possível consultar a produção.',true);}
  function resetDates(){if(!snapshot)return;const c=snapshot.context;E('pfStart').value=c.padrao_inicio||c.relatorio_inicio||c.inicio||'';E('pfEnd').value=c.padrao_fim||c.relatorio_fim||c.fim||'';}
  async function render(){
    if(!snapshot)return;const started=performance.now(),id=++viewId,generation=loadId;
    try{
      snapshot.assertSession();const inicio=E('pfStart').value,fim=E('pfEnd').value;
      if(!inicio||!fim||inicio>fim){clear();state('Informe um período válido.',true);return;}
      const result=await P.query({...filters.values(),inicio,fim,faixa:[...activeBands][0]||null},{signal:request?.signal});
      if(id!==viewId||generation!==loadId)return;result.assertSession();snapshot=result;
      analytics={items:result.items,days:result.days,occurrences:result.ingredient_occurrences??null};selectedCount=result.summary.ordens;updateBandSelection();
      renderMix(result.summary);
      E('pfNet').textContent=num(result.summary.peso_liquido,0);E('pfGross').textContent=num(result.summary.peso_bruto,0);E('pfOrders').textContent=num(selectedCount,0);E('pfDifference').textContent=num(result.summary.desvio_calculo_kg,0);
      const orderDeviation=E('pfOrderDeviation'),stats=result.summary.occurrences;
      orderDeviation.hidden=selectedCount!==1;
      orderDeviation.textContent=selectedCount===1?`Soma dos desvios dos ingredientes: ${stats.valid?percent(stats.sum):'—'}${stats.invalid?' · '+num(stats.invalid,0)+' sem base':''}`:'';
      orderDeviation.title='Soma assinada dos Dif % válidos dos ingredientes da ordem. Não é a eficiência nem o desvio percentual do peso total.';
      E('pfUpdated').textContent=result.context.importado_em?formatarDataHoraBR(result.context.importado_em):'—';
      const ingredientSelection=filters.values().codigo_item||[],globalIngredient=P.supportsIngredientFilter();
      E('pf_codigo_item').parentElement.title=globalIngredient?'Filtra as ordens que contêm os ingredientes selecionados. A eficiência verifica todos os ingredientes dessas ordens.':'Filtra os gráficos de ingredientes e a tabela; o filtro global aguarda suporte da API.';
      state(!selectedCount?'Nenhuma ordem nos filtros selecionados.':ingredientSelection.length&&!globalIngredient?'Ingrediente selecionado: gráficos e tabela filtrados. O filtro dos cards aguarda atualização da API.':'');renderIngredients();drawCharts();diagnostics={...result.timings,renderMs:Math.round(performance.now()-started),orders:selectedCount};
    }catch(error){if(id===viewId&&generation===loadId&&error.name!=='AbortError')fail(error);}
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
    if(!selectedCount){E('pfScatterStatus').textContent='';for(const chart of [mixIngredientAxis,distributionAxis,differenceChart,mixEvolutionChart,mixIngredientsChart,scatterChart])chart?.clear();return;}
    const style=getComputedStyle(document.body),color=name=>style.getPropertyValue(name).trim(),font=style.fontFamily;
    const dark=document.documentElement.dataset.theme==='dark',neutral=color('--pf-series-neutral');
    const bandColor=key=>color('--pf-band-'+key),intensity=value=>bandColor(D.classify(value).status)||color('--muted-foreground');
    const tooltip={trigger:'axis',confine:true,renderMode:'richText',backgroundColor:color('--card'),borderColor:color('--border'),textStyle:{color:color('--foreground'),fontFamily:font,fontSize:12}};
    const axis={axisLabel:{color:color('--foreground'),fontSize:11,hideOverlap:true},axisLine:{lineStyle:{color:color('--border')}},axisTick:{show:false},splitLine:{lineStyle:{color:color('--border')}}};
    const days=analytics.days;
    const efficiencyMax=D.efficiencyAxisMax(days.map(row=>row.eficiencia_mistura.value));
    mixEvolutionChart??=chartInit('pfMixEvolution');
    const oldZoom=mixEvolutionChart.getOption?.()?.dataZoom?.[0],zoom=oldZoom?{start:oldZoom.start,end:oldZoom.end}:{};
    mixEvolutionChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:65,right:24,top:24,bottom:65},
      tooltip:{...tooltip,formatter:params=>{const row=days[params[0].dataIndex],m=row.eficiencia_mistura;return `${date(row.data)}\nEficiência: ${percent(m.value)}\nOrdens: ${m.totalOrders}\nAprovadas: ${m.approvedOrders}\nReprovadas: ${m.rejectedOrders}\nSem base e sem erro comprovado: ${m.unavailableOrders}\nMeta: ${D.efficiencyTarget}%\n${occurrenceText(row.occurrences)}\nSem base: ${row.occurrences.invalid}`;}},
      xAxis:{...axis,type:'category',data:days.map(row=>date(row.data))},yAxis:{...axis,type:'value',min:0,max:efficiencyMax,axisLabel:{...axis.axisLabel,formatter:v=>percent(v)}},
      dataZoom:[{type:'slider',show:false,height:16,bottom:10,...zoom,...(dark?{fillerColor:'rgba(183,182,232,.2)',handleStyle:{color:neutral}}:{})},{type:'inside',zoomOnMouseWheel:false,moveOnMouseWheel:false,moveOnMouseMove:false}],
      series:[{name:'Eficiência de Dosagem',type:'line',smooth:.25,smoothMonotone:'x',connectNulls:false,symbolSize:6,lineStyle:{color:neutral},itemStyle:{color:neutral},markLine:{silent:true,symbol:['none','none'],label:{show:true,formatter:`Meta: ${D.efficiencyTarget}%`,position:'insideEndBottom',color:color('--foreground')},lineStyle:{color:color('--muted-foreground'),type:'dotted'},data:D.efficiencyTarget<=efficiencyMax?[{yAxis:D.efficiencyTarget}]:[]},data:days.map(row=>({value:row.eficiencia_mistura.value,itemStyle:{color:bandColor(D.classifyEfficiency(row.eficiencia_mistura.value).status)||color('--muted-foreground')}}))}]},true);
    window.ChartNativeScroll?.attach(mixEvolutionChart);
    const ranked=visibleIngredients.filter(i=>i.stats.valid).sort((a,b)=>b.stats.absoluteMean-a.stats.absoluteMean||a.codigo_item.localeCompare(b.codigo_item));
    const distribution=[...ranked].sort((a,b)=>b.stats.percentages.alert-a.stats.percentages.alert||b.stats.percentages.outside-a.stats.percentages.outside||a.codigo_item.localeCompare(b.codigo_item));
    mixIngredientsChart??=chartInit('pfMixIngredients');mixIngredientAxis??=chartInit('pfMixIngredientAxis');differenceChart??=chartInit('pfDifferences');distributionAxis??=chartInit('pfDistributionAxis');
    function bars(hostId,axisId,chart,fixed,rows,max,series,formatter){
      const host=E(hostId),scroll=host.parentElement;host.style.height=`${Math.max(295,rows.length*32+24,scroll.clientHeight)}px`;E(axisId).style.marginRight=`${scroll.offsetWidth-scroll.clientWidth}px`;
      const left=Math.min(170,Math.max(105,host.clientWidth*.30)),right=65,range={min:0,max};chart.resize();fixed.resize();
      fixed.setOption({animation:false,textStyle:{fontFamily:font},grid:{left,right,top:1,bottom:30},xAxis:{...axis,...range,type:'value',axisLabel:{...axis.axisLabel,formatter:v=>percent(v)},splitLine:{show:false}},yAxis:{type:'value',show:false},series:[]},true);
      bindIngredientChart(chart,hostId,rows);if(!rows.length){chart.clear();return;}
      chart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left,right,top:12,bottom:12},tooltip:{...tooltip,formatter:params=>formatter(rows[params[0].dataIndex])},
        xAxis:{...axis,...range,type:'value',axisLabel:{show:false},axisLine:{show:false}},yAxis:{...axis,type:'category',triggerEvent:true,inverse:true,data:rows.map(r=>r.codigo_item+' · '+r.ingrediente),axisLabel:{...axis.axisLabel,width:left-15,overflow:'truncate'}},series},true);
    }
    bars('pfMixIngredients','pfMixIngredientAxis',mixIngredientsChart,mixIngredientAxis,ranked,Math.max(6,...ranked.map(i=>i.stats.absoluteMean*1.15)),[{type:'bar',barMaxWidth:18,
      label:{show:true,position:'right',color:color('--foreground'),fontSize:11,formatter:p=>percent(p.value)},
      data:ranked.map(i=>({value:i.stats.absoluteMean,itemStyle:{color:intensity(i.stats.absoluteMean)}}))}],row=>`${row.codigo_item} · ${row.ingrediente}\nDif % médio absoluto: ${percent(row.stats.absoluteMean)}\nDif % médio assinado: ${percent(row.stats.mean)}\nMaior desvio: ${percent(row.stats.max)}\nOrdens: ${row.ordens}\n${occurrenceText(row.stats)}\nSem base: ${row.stats.invalid}`);
    bars('pfDifferences','pfDistributionAxis',differenceChart,distributionAxis,distribution,100,D.bands.map(band=>({name:band.label,type:'bar',stack:'distribution',barMaxWidth:20,itemStyle:{color:bandColor(band.key)},
      label:{show:true,position:'inside',color:['acceptable','outside'].includes(band.key)?'#101015':'#ffffff',fontSize:10,formatter:p=>{const width=E('pfDifferences').clientWidth,plot=width-Math.min(170,Math.max(105,width*.30))-65,label=percent(p.value);return plot*p.value/100>=label.length*6+8?label:'';}},labelLayout:{hideOverlap:true},data:distribution.map(i=>i.stats.percentages[band.key])})),row=>`${row.codigo_item} · ${row.ingrediente}\nOcorrências válidas: ${row.stats.valid} · Ordens: ${row.ordens}\n${occurrenceText(row.stats)}\nDiferença acumulada (origem): ${num(row.diferenca_kg)} kg\nRealizado − cálculo: ${num(row.desvio_calculo_kg)} kg\nDesvio médio absoluto: ${percent(row.stats.absoluteMean)}\nSem base: ${row.stats.invalid}`);
    drawScatter();

  }
  function scatterLabel(day){if(scatterPeriod==='dia')return date(day);if(scatterPeriod==='mes')return day.slice(0,7).split('-').reverse().join('/');const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+3);const start=new Date(Date.UTC(d.getUTCFullYear(),0,1));return 'SEM '+Math.ceil(((d-start)/86400000+1)/7)+'/'+d.getUTCFullYear();}
  function drawScatter(){
    scatterChart??=chartInit('pfIngredientScatter');
    if(analytics.occurrences===null){scatterChart.clear();E('pfScatterStatus').textContent='Ocorrências individuais indisponíveis. Atualize a função SQL do painel para habilitar este gráfico.';return;}
    const result=DosagemDispersao.model(analytics.occurrences,scatterPeriod,filters.values().codigo_item||[]),labels=result.periods.map(scatterLabel),style=getComputedStyle(document.body),color=k=>style.getPropertyValue(k).trim();
    const width=scatterChart.getWidth?.()||E('pfIngredientScatter').clientWidth||560,visible=Math.max(2,Math.floor((width-89)/60));
    scatterChart.setOption({animation:false,textStyle:{fontFamily:style.fontFamily},grid:{left:65,right:24,top:30,bottom:95},
      tooltip:{trigger:'item',confine:true,renderMode:'richText',backgroundColor:color('--card'),borderColor:color('--border'),textStyle:{color:color('--foreground'),fontSize:12},formatter:p=>{const d=p.data,o=analytics.occurrences.orders[d[2]],i=analytics.occurrences.ingredients[d[3]];return i[0]+' — '+i[1]+'\nOrdem: '+o[1]+' · ID '+o[0]+'\nData: '+date(o[2])+'\n'+scatterLabel(result.periods[d[0]])+'\nPosição do ingrediente: '+d[4]+'\nDesvio real: '+percent(d[1])+'\nFaixa: '+p.seriesName;}},
      legend:{bottom:28,type:'scroll',textStyle:{color:color('--foreground'),fontSize:10},data:D.bands.map(b=>b.label)},
      xAxis:{type:'category',data:labels,boundaryGap:true,axisLabel:{color:color('--foreground'),fontSize:10,hideOverlap:true},axisLine:{show:false},axisTick:{show:false}},
      yAxis:{type:'value',min:result.min,max:result.max,splitNumber:6,name:'Desvio do ingrediente (%)',nameTextStyle:{color:color('--muted-foreground'),fontSize:11},axisLabel:{color:color('--foreground'),fontSize:10,formatter:v=>(v>0?'+':'')+percent(v)},splitLine:{show:false},axisLine:{show:false},axisTick:{show:false}},
      dataZoom:[{type:'slider',show:false,startValue:Math.max(0,labels.length-visible),endValue:Math.max(0,labels.length-1),maxValueSpan:visible-1,minValueSpan:0},{type:'inside',zoomOnMouseWheel:false,moveOnMouseWheel:false,moveOnMouseMove:false}],
      series:D.bands.map((b,i)=>({name:b.label,type:'scatter',symbolSize:4,large:false,progressive:0,clip:true,itemStyle:{color:color('--pf-band-'+b.key),opacity:.6},data:result.bands[b.key],...(i===0?{markLine:{silent:true,symbol:['none','none'],label:{show:false},data:[-5,-3,-1,0,1,3,5].map(v=>({yAxis:v,lineStyle:{color:color('--foreground'),width:v===0?1.5:.8,opacity:v===0?.8:.25,type:v===0?'solid':'dotted'}}))}}:{})}))},true);
    window.ChartNativeScroll?.attach(scatterChart);
    E('pfScatterStatus').textContent=num(result.points.length,0)+' ocorrências · Uma bolinha por ingrediente da ordem, sem médias ou compressão. Pontos coincidentes podem se sobrepor.'+(result.invalid?' · '+num(result.invalid,0)+' sem base, não plotadas':'');
  }
  document.querySelectorAll('[data-scatter-period]').forEach(button=>button.onclick=()=>{scatterPeriod=button.dataset.scatterPeriod;document.querySelectorAll('[data-scatter-period]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));drawScatter();});
  async function load(){
    const previous=snapshot?{...filters.values(),inicio:E('pfStart').value,fim:E('pfEnd').value}:null;
    const id=++loadId;++viewId;request?.abort();request=new AbortController();snapshot=null;P.clear();enabled(false);clear();state('Consultando resumo de produção…');E('pfReload').disabled=true;
    const finish=ApiActivity.begin();
    try{
      let initial=previous||{};
      if(!previous){const q=new URLSearchParams(location.search),inicio=q.get('data_inicio'),fim=q.get('data_fim');if(q.get('origem')==='visao-geral'&&/^\d{4}-\d{2}-\d{2}$/.test(inicio||'')&&/^\d{4}-\d{2}-\d{2}$/.test(fim||'')&&inicio<=fim)initial={inicio,fim};}
      const result=await P.query({...initial,faixa:[...activeBands][0]||null},{signal:request.signal});
      if(id!==loadId)return;snapshot=result;
      const c=result.context;E('pfStart').min=c.inicio||'';E('pfEnd').max=c.fim||'';
      E('pfStart').value=c.relatorio_inicio||'';E('pfEnd').value=c.relatorio_fim||'';
      filters.clear();if(previous)for(const field of fields)filters.set(field.apiKey,previous[field.apiKey]||[]);
      await filters.loadOptions({preserve:!!previous});if(id!==loadId)return;enabled(true);
      if(!c.fim){clear();state('Nenhuma ordem importada para empresa 1 e unidade 53.');return;}
      await render();console.info('[Eficiência de Dosagem] tempos em ms',window.ProducaoFormulaPerformance.read());
    }catch(error){if(id===loadId&&error.name!=='AbortError')fail(error);}
    finally{finish();if(id===loadId)E('pfReload').disabled=false;}
  }
  E('pfReload').onclick=load;
  E('limparFormulaFiltros').onclick=async()=>{if(!snapshot)return;try{filters.clear();chartIngredientSelection=null;activeBands.clear();resetDates();E('pfIngredientSearch').value='';await filters.loadOptions({preserve:false});await FeedActivity.run(render);}catch(error){fail(error);}};
  for(const id of ['pfStart','pfEnd'])E(id).addEventListener('change',async()=>{if(!snapshot||matchMedia('(max-width:767px)').matches)return;try{await filters.loadOptions({preserve:true});await FeedActivity.run(render);}catch(error){fail(error);}});
  E('pfIngredientSearch').oninput=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};
  E('pfIngredientSort').onchange=()=>{if(snapshot){try{snapshot.assertSession();const key=E('pfIngredientSort').value;if(sortValues[key])tableSort={key,direction:'desc'};renderIngredients();}catch(error){fail(error);}}};
  document.addEventListener('dashboard:theme-changed',drawCharts);
  function resizeCharts(){
    for(const [hostId,axisId,chart,fixed] of [['pfMixIngredients','pfMixIngredientAxis',mixIngredientsChart,mixIngredientAxis],['pfDifferences','pfDistributionAxis',differenceChart,distributionAxis]]){
      const host=E(hostId),scroll=host.parentElement,left=Math.min(170,Math.max(105,host.clientWidth*.30));const count=chart?.getOption?.()?.yAxis?.[0]?.data?.length;if(count)host.style.height=Math.max(295,count*32+24,scroll.clientHeight)+'px';E(axisId).style.marginRight=`${scroll.offsetWidth-scroll.clientWidth}px`;
      for(const instance of [chart,fixed]){instance?.resize();if(instance?.getOption?.()?.xAxis)instance.setOption({grid:{left,right:65}});}
    }
    mixEvolutionChart?.resize();if(scatterChart){scatterChart.resize();drawScatter();}
  }
  const chartRow=document.querySelector('.pf-charts:not(.pf-temporal-row)');
  function fitChartRow(){
    if(window.innerWidth<=1100){chartRow.style.removeProperty('--pf-chart-row-height');return;}
    const top=chartRow.getBoundingClientRect().top+window.scrollY,height=Math.max(360,window.innerHeight-top-16);
    chartRow.style.setProperty('--pf-chart-row-height',height+'px');
  }
  const rowResize=new ResizeObserver(fitChartRow);
  document.querySelectorAll('.page-header,.filter-card,.pf-mix-hero,.pf-kpis,#pfState').forEach(el=>rowResize.observe(el));
  window.addEventListener('resize',fitChartRow);document.fonts?.ready.then(fitChartRow);fitChartRow();
  const chartResize=new ResizeObserver(resizeCharts);
  document.querySelectorAll('.pf-chart,.pf-ingredient-axis').forEach(host=>chartResize.observe(host));
  window.addEventListener('resize',resizeCharts);
  window.addEventListener('focus',()=>{if(snapshot)try{snapshot.assertSession();}catch(error){fail(error);}});
  filters.register();enabled(false);load();
})();
