(() => {
  'use strict';
  const D=ProducaoFormulaData,E=id=>document.getElementById(id),pageSize=50;
  const fields=[['produto_produzido','Produto'],['codigo_formula_ordem','Fórmula']].map(([apiKey,label])=>({id:'pf_'+apiKey,apiKey,label,multi:true,search:true}));
  let snapshot=null,selected=[],request=null,loadId=0,page=1,evolutionChart=null,differenceChart=null,mixEvolutionChart=null,mixIngredientsChart=null,dialogOpener=null;
  const num=(value,digits=3)=>value===null||value===undefined?'—':value.toLocaleString('pt-BR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const date=value=>value?value.split('-').reverse().join('/'):'—';
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
  const percent=value=>value===null||value===undefined?'—':num(value,2)+'%';
  function mixChip(result){
    const badge=text('span',percent(result.value));badge.className='pf-mix-chip';badge.dataset.mixStatus=result.status;
    badge.title=`${result.label}. Faixa aceitável: 95% a 105%. Classificação antes do arredondamento.`;
    badge.setAttribute('aria-label',`${percent(result.value)} · ${result.label}`);return badge;
  }
  function renderMix(result){
    const mix=result?.coeficiente_mistura||D.mixing(null,null);
    E('pfMixHero').dataset.mixStatus=mix.status;E('pfMixValue').textContent=percent(mix.value);E('pfMixStatus').textContent=mix.label;
    E('pfMixReal').textContent=result?.uso_kg==null?'—':num(result.uso_kg)+' kg';E('pfMixCalculated').textContent=result?.quantidade_calculo==null?'—':num(result.quantidade_calculo)+' kg';
    const items=result?D.ingredients(selected):[],counts={within:0,outside:0,unavailable:0};
    items.forEach(item=>counts[item.coeficiente_mistura.status]++);
    E('pfMixCounts').textContent=items.length?`${counts.within} ingredientes dentro · ${counts.outside} fora · ${counts.unavailable} sem base de cálculo`:'Sem ingredientes no recorte.';
    const example=mix.value===null?'Sem base de cálculo para este recorte. É necessário um total calculado diferente de zero.':`No recorte atual: (${num(result.uso_kg)} / ${num(result.quantidade_calculo)}) × 100 = ${percent(mix.value)}. Os valores exibidos são arredondados; a conta usa a precisão original.`;
    const values=filters.values();const filterContext=`Filtros: ${date(E('pfStart').value)} a ${date(E('pfEnd').value)} · Produto: ${values.produto_produzido?.join(', ')||'Todos'} · Fórmula: ${values.codigo_formula_ordem?.join(', ')||'Todas'}.`;
    const importContext=`Última importação: ${snapshot?.context.importado_em?formatarDataHoraBR(snapshot.context.importado_em):'—'}.`;
    FormulaRegistry.updateMixingContext({example,filterContext,importContext});
  }
  const message=(id,value,colspan)=>{const row=document.createElement('tr'),cell=text('td',value);cell.colSpan=colspan;row.append(cell);E(id).replaceChildren(row);};
  for(const field of fields){const host=document.createElement('div');host.className='filter-field';const control=document.createElement('div');control.id=field.id;control.className='checkbox-multiselect';host.append(text('span',field.label),control);E('pfFilters').append(host);}
  class FormulaFilters extends FilterController {
    normalizeOptions(_,items){return items;}
    loadOptions(options){return FeedActivity.run(()=>super.loadOptions(options));}
    clearMobileFilters(){this.clear();resetDates();E('pfIngredientSearch').value='';E('pfOrderSearch').value='';}
  }
  const filters=new FormulaFilters({fields,contextProvider:()=>({inicio:E('pfStart').value,fim:E('pfEnd').value}),
    optionsProvider:async current=>snapshot?D.options(snapshot.rows,current):{},onChange:()=>FeedActivity.run(render)});
  function state(value,error=false){E('pfState').hidden=!value;E('pfState').textContent=value||'';E('pfState').dataset.state=error?'error':'info';E('pfState').setAttribute('role',error?'alert':'status');}
  function enabled(value){for(const id of ['pfStart','pfEnd','pfIngredientSearch','pfIngredientSort','pfOrderSearch','limparFormulaFiltros'])E(id).disabled=!value;for(const field of fields)filters.getState(field).button.disabled=!value;}
  function clear(){
    selected=[];for(const id of ['pfNet','pfGross','pfOrders','pfBatches','pfUsed','pfDifference','pfUpdated'])E(id).textContent='—';
    renderMix(null);
    for(const [id,columns]of [['pfIngredients',9],['pfOrderRows',12]])message(id,'Aguardando dados válidos.',columns);
    E('pfIngredientTotals').replaceChildren();E('pfIngredientCount').textContent='';E('pfOrderCount').textContent='';E('pfPage').textContent='—';E('pfPrev').disabled=true;E('pfNext').disabled=true;
    evolutionChart?.clear();differenceChart?.clear();mixEvolutionChart?.clear();mixIngredientsChart?.clear();if(E('pfOrderDialog').open)E('pfOrderDialog').close();
  }
  function fail(error){snapshot=null;enabled(false);clear();state(error.message||'Não foi possível consultar a produção.',true);}
  function resetDates(){if(!snapshot)return;const c=snapshot.context;E('pfStart').value=c.relatorio_inicio||c.inicio||'';E('pfEnd').value=c.relatorio_fim||c.fim||'';}
  function render(){
    if(!snapshot)return;
    try{
      snapshot.assertSession();
      const inicio=E('pfStart').value,fim=E('pfEnd').value;
      if(!inicio||!fim||inicio>fim){clear();state('Informe um período válido.',true);return;}
      selected=snapshot.rows.filter(row=>D.matches(row,{...filters.values(),inicio,fim}));page=1;
      const result=D.summary(selected),context=snapshot.context;
      renderMix(result);
      E('pfNet').textContent=num(result.peso_liquido);E('pfGross').textContent=num(result.peso_bruto);E('pfOrders').textContent=num(result.ordens,0);E('pfBatches').textContent=num(result.batches);
      E('pfUsed').textContent=num(result.uso_kg);E('pfDifference').textContent=num(result.diferenca_kg);
      E('pfUpdated').textContent=context.importado_em?formatarDataHoraBR(context.importado_em):'—';
      E('pfContext').textContent=`Empresa 1 · Unidade 53 · ${num(result.ordens,0)} ordens · ${num(result.ingredientes,0)} linhas de ingredientes`;
      E('pfPeriod').textContent=`${date(inicio)} a ${date(fim)} · Data da produção`;
      state(selected.length?'':'Nenhuma ordem nos filtros selecionados.');
      renderIngredients();renderOrders();drawCharts();
    }catch(error){fail(error);}
  }
  function renderIngredients(){
    const query=normalize(E('pfIngredientSearch').value);
    const rows=D.ingredients(selected).filter(row=>!query||normalize(row.codigo_item+' '+row.ingrediente).includes(query));
    const ordering=E('pfIngredientSort').value;
    if(ordering!=='usage')rows.sort((a,b)=>{
      const x=a.coeficiente_mistura.value,y=b.coeficiente_mistura.value;
      if(x===null||y===null)return x===y?a.codigo_item.localeCompare(b.codigo_item):x===null?1:-1;
      return (ordering==='deviation'?Math.abs(b.coeficiente_mistura.deviation)-Math.abs(a.coeficiente_mistura.deviation):ordering==='lowest'?x-y:y-x)||a.codigo_item.localeCompare(b.codigo_item);
    });
    const body=E('pfIngredients');body.replaceChildren();
    for(const item of rows){const row=document.createElement('tr');for(const key of ['codigo_item','ingrediente','quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg','coeficiente_mistura','ordens','linhas']){
      if(key==='coeficiente_mistura'){const cell=document.createElement('td');cell.append(mixChip(item.coeficiente_mistura));row.append(cell);}else row.append(text('td',typeof item[key]==='number'?num(item[key],['ordens','linhas'].includes(key)?0:3):item[key]));}body.append(row);}
    if(!rows.length)message('pfIngredients','Nenhum ingrediente nesta pesquisa.',9);
    const footer=E('pfIngredientTotals');footer.replaceChildren();
    if(rows.length){const row=document.createElement('tr');row.append(text('td',''),text('td',query?'Total exibido':'Total'));
      for(const key of ['quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg'])row.append(text('td',num(rows.reduce((total,item)=>total+item[key],0))));
      const mixCell=document.createElement('td');mixCell.append(mixChip(D.mixing(rows.reduce((sum,item)=>sum+item.uso_kg,0),rows.reduce((sum,item)=>sum+item.quantidade_calculo,0))));row.append(mixCell);
      row.append(text('td','—'),text('td',num(rows.reduce((total,item)=>total+item.linhas,0),0)));footer.append(row);}
    E('pfIngredientCount').textContent=`${num(rows.length,0)} ingredientes${query?' · pesquisa apenas nesta tabela':''}`;
  }
  function renderOrders(){
    if(!snapshot)return;
    try{snapshot.assertSession();}catch(error){fail(error);return;}
    const query=normalize(E('pfOrderSearch').value),rows=selected.filter(row=>!query||normalize(row.ordem_producao+' '+row.codigo_formula_ordem+' '+row.produto_produzido).includes(query)).sort((a,b)=>b.data_producao.localeCompare(a.data_producao)||a.ordem_producao.localeCompare(b.ordem_producao,'pt-BR',{numeric:true})||a.ordem_id.localeCompare(b.ordem_id));
    const pages=Math.ceil(rows.length/pageSize);page=Math.max(1,Math.min(page,pages||1));
    const body=E('pfOrderRows');body.replaceChildren();
    for(const order of rows.slice((page-1)*pageSize,page*pageSize)){
      const row=document.createElement('tr');
      for(const key of ['data_producao','ordem_producao','codigo_formula_ordem','sequencia_ordem','produto_produzido','batches','peso_bruto','peso_liquido','percentual_quebra','percentual_quebra_real','diferenca_ordem']){
        let value=key==='data_producao'?date(order[key]):typeof order[key]==='number'?num(order[key],key.startsWith('percentual_')?2:3):order[key];
        if(key.startsWith('percentual_'))value+=' %';row.append(text('td',value));
      }
      const cell=document.createElement('td'),button=text('button',`Ver ${order.ingredientes.length} itens`);button.className='button';button.type='button';button.setAttribute('aria-label',`Ver ingredientes da ordem ${order.ordem_producao}, fórmula ${order.codigo_formula_ordem}, sequência ${order.sequencia_ordem}`);button.onclick=()=>showOrder(order,button);cell.append(button);row.append(cell);body.append(row);
    }
    if(!rows.length)message('pfOrderRows','Nenhuma ordem nesta pesquisa.',12);
    E('pfOrderCount').textContent=`${num(rows.length,0)} ordens${query?' · pesquisa apenas nesta tabela':''}`;
    E('pfPage').textContent=pages?`${page} / ${pages}`:'0 / 0';E('pfPrev').disabled=page<=1;E('pfNext').disabled=page>=pages;
  }
  function showOrder(order,opener){
    try{snapshot.assertSession();}catch(error){fail(error);return;}
    dialogOpener=opener;E('pfDialogTitle').textContent=`Ordem ${order.ordem_producao} · ${order.produto_produzido}`;
    E('pfDialogContext').textContent=`${date(order.data_producao)} · Fórmula ${order.codigo_formula_ordem} · Sequência ${order.sequencia_ordem} · Líquido: ${num(order.peso_liquido)} kg · Diferença da ordem: ${num(order.diferenca_ordem)}`;
    const body=E('pfDialogRows');body.replaceChildren();
    for(const item of order.ingredientes){const row=document.createElement('tr');for(const key of ['posicao_item','codigo_formula_item','sequencia_item','codigo_item','ingrediente','quantidade_formula','quantidade_calculo','uso_kg','percentual_uso','diferenca_kg','diferenca_percentual']){
      let value=typeof item[key]==='number'?num(item[key],key==='posicao_item'?0:['percentual_uso','diferenca_percentual'].includes(key)?2:3):item[key];if(['percentual_uso','diferenca_percentual'].includes(key))value+=' %';row.append(text('td',value));}const mixCell=document.createElement('td');mixCell.append(mixChip(item.coeficiente_mistura));row.append(mixCell);body.append(row);}
    if(!order.ingredientes.length)message('pfDialogRows','Ordem sem ingredientes importados.',12);
    E('pfOrderDialog').showModal();E('pfDialogClose').focus();
  }
  function drawCharts(){
    if(!selected.length){evolutionChart?.clear();differenceChart?.clear();mixEvolutionChart?.clear();mixIngredientsChart?.clear();return;}
    const style=getComputedStyle(document.body),color=name=>style.getPropertyValue(name).trim(),font=style.fontFamily;
    const days=D.evolution(selected),items=D.ingredients(selected).sort((a,b)=>Math.abs(b.diferenca_kg)-Math.abs(a.diferenca_kg)).slice(0,12);
    const tooltip={trigger:'axis',confine:true,renderMode:'richText',backgroundColor:color('--card'),borderColor:color('--border'),textStyle:{color:color('--foreground'),fontFamily:font}};
    const axis={axisLabel:{color:color('--foreground'),fontSize:12},axisLine:{lineStyle:{color:color('--border')}},axisTick:{show:false},splitLine:{lineStyle:{color:color('--border')}}};
    evolutionChart??=echarts.init(E('pfEvolution'));differenceChart??=echarts.init(E('pfDifferences'));
    evolutionChart.setOption({animation:false,textStyle:{fontFamily:font},legend:{data:['Produção líquida','Uso ingredientes'],textStyle:{color:color('--foreground')}},
      tooltip:{...tooltip,formatter:params=>{const row=days[params[0].dataIndex];return `${date(row.data)}\nProdução líquida: ${num(row.peso_liquido)} kg\nUso ingredientes: ${num(row.uso_kg)} kg\nOrdens: ${row.ordens}`;}},
      grid:{left:85,right:20,top:48,bottom:65},xAxis:{...axis,type:'category',data:days.map(row=>date(row.data)),axisLabel:{...axis.axisLabel,hideOverlap:true}},yAxis:{...axis,type:'value',name:'kg',axisLabel:{...axis.axisLabel,formatter:value=>num(value,0)}},
      dataZoom:[{type:'slider',height:16,bottom:10}],series:[{name:'Produção líquida',type:'line',data:days.map(row=>row.peso_liquido),itemStyle:{color:color('--primary')}},{name:'Uso ingredientes',type:'line',data:days.map(row=>row.uso_kg),itemStyle:{color:color('--accent')}}]},true);
    differenceChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:10,right:65,top:18,bottom:30,containLabel:true},
      tooltip:{...tooltip,formatter:params=>{const row=items[params[0].dataIndex];return `${row.codigo_item} · ${row.ingrediente}\nDiferença da origem: ${num(row.diferenca_kg)} kg\nRealizado: ${num(row.uso_kg)} kg`;}},
      xAxis:{...axis,type:'value',name:'kg'},yAxis:{...axis,type:'category',inverse:true,data:items.map(row=>row.codigo_item+' · '+row.ingrediente),axisLabel:{...axis.axisLabel,width:150,overflow:'truncate'}},
      series:[{type:'bar',barMaxWidth:18,data:items.map(row=>({value:row.diferenca_kg,itemStyle:{color:row.diferenca_kg<0?color('--accent'):color('--primary')}}))}]},true);
    const band=D.mixingBand,green=color('--pf-mix-green'),red=color('--pf-mix-red'),mixColor=item=>item.status==='within'?green:item.status==='outside'?red:color('--muted-foreground');
    const allIngredients=D.ingredients(selected),ranked=allIngredients.filter(item=>item.coeficiente_mistura.value!==null).sort((a,b)=>Math.abs(b.coeficiente_mistura.deviation)-Math.abs(a.coeficiente_mistura.deviation)||a.codigo_item.localeCompare(b.codigo_item)).slice(0,12);
    mixEvolutionChart??=echarts.init(E('pfMixEvolution'));mixIngredientsChart??=echarts.init(E('pfMixIngredients'));
    const values=days.map(row=>row.coeficiente_mistura.value).filter(value=>value!==null),lo=Math.min(band.min,...values),hi=Math.max(band.max,...values),padding=Math.max(2,(hi-lo)*.08);
    const referenceArea={silent:true,itemStyle:{color:color('--pf-mix-band')},data:[[{yAxis:band.min},{yAxis:band.max}]]};
    const lineReferences={silent:true,symbol:['none','none'],label:{show:false},lineStyle:{color:green,type:'dashed'},data:[{yAxis:band.min},{yAxis:band.max},{yAxis:band.target,lineStyle:{color:color('--muted-foreground'),type:'dotted'}}]};
    mixEvolutionChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:65,right:24,top:24,bottom:65},
      tooltip:{...tooltip,formatter:params=>{const row=days[params[0].dataIndex];return `${date(row.data)}\nCoeficiente: ${percent(row.coeficiente_mistura.value)}\n${row.coeficiente_mistura.label}\nRealizado: ${num(row.uso_kg)} kg\nCálculo: ${num(row.quantidade_calculo)} kg`;}},
      xAxis:{...axis,type:'category',data:days.map(row=>date(row.data)),axisLabel:{...axis.axisLabel,hideOverlap:true}},yAxis:{...axis,type:'value',name:'%',min:lo-padding,max:hi+padding,axisLabel:{...axis.axisLabel,formatter:value=>percent(value)}},
      dataZoom:[{type:'slider',height:16,bottom:10}],series:[{name:'Coeficiente de Mistura',type:'line',connectNulls:false,symbolSize:7,lineStyle:{color:color('--primary')},markArea:referenceArea,markLine:lineReferences,data:days.map(row=>({value:row.coeficiente_mistura.value,itemStyle:{color:mixColor(row.coeficiente_mistura)}}))}]},true);
    E('pfMixChartNote').textContent=`${ranked.length} de ${allIngredients.length} ingredientes · Maiores desvios do alvo 100% · Verde: 95% a 105%; vermelho: fora. ${allIngredients.filter(item=>item.coeficiente_mistura.value===null).length} sem base de cálculo. Tabela completa abaixo.`;
    if(!ranked.length){mixIngredientsChart.clear();return;}
    mixIngredientsChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:10,right:75,top:24,bottom:32,containLabel:true},
      tooltip:{...tooltip,formatter:params=>{const row=ranked[params[0].dataIndex];return `${row.codigo_item} · ${row.ingrediente}\nCoeficiente: ${percent(row.coeficiente_mistura.value)}\n${row.coeficiente_mistura.label}\nDesvio do alvo: ${num(row.coeficiente_mistura.deviation,2)} p.p.\nRealizado: ${num(row.uso_kg)} kg\nCálculo: ${num(row.quantidade_calculo)} kg`;}},
      xAxis:{...axis,type:'value',name:'%',min:Math.min(0,...ranked.map(row=>row.coeficiente_mistura.value)),max:Math.max(110,...ranked.map(row=>row.coeficiente_mistura.value*1.08)),axisLabel:{...axis.axisLabel,formatter:value=>percent(value)}},
      yAxis:{...axis,type:'category',inverse:true,data:ranked.map(row=>row.codigo_item+' · '+row.ingrediente),axisLabel:{...axis.axisLabel,width:140,overflow:'truncate'}},
      series:[{type:'bar',barMaxWidth:18,label:{show:true,position:'right',color:color('--foreground'),fontSize:11,formatter:p=>percent(p.value)},
        markArea:{silent:true,itemStyle:{color:color('--pf-mix-band')},data:[[{xAxis:band.min},{xAxis:band.max}]]},markLine:{silent:true,symbol:['none','none'],label:{show:false},lineStyle:{color:color('--muted-foreground'),type:'dotted'},data:[{xAxis:band.target}]},
        data:ranked.map(row=>({value:row.coeficiente_mistura.value,itemStyle:{color:mixColor(row.coeficiente_mistura)}}))}]},true);
  }
  async function load(){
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
    }catch(error){if(id===loadId&&error.name!=='AbortError')fail(error);}
    finally{finish();if(id===loadId)E('pfReload').disabled=false;}
  }
  E('pfReload').onclick=load;
  E('limparFormulaFiltros').onclick=async()=>{if(!snapshot)return;try{filters.clear();resetDates();E('pfIngredientSearch').value='';E('pfOrderSearch').value='';await filters.loadOptions({preserve:false});await FeedActivity.run(render);}catch(error){fail(error);}};
  for(const id of ['pfStart','pfEnd'])E(id).addEventListener('change',async()=>{if(!snapshot||matchMedia('(max-width:767px)').matches)return;try{await filters.loadOptions({preserve:true});await FeedActivity.run(render);}catch(error){fail(error);}});
  E('pfIngredientSearch').oninput=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};E('pfOrderSearch').oninput=()=>{page=1;renderOrders();};
  E('pfIngredientSort').onchange=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};
  E('pfPrev').onclick=()=>{page--;renderOrders();};E('pfNext').onclick=()=>{page++;renderOrders();};
  E('pfDialogClose').onclick=()=>E('pfOrderDialog').close();E('pfOrderDialog').addEventListener('close',()=>dialogOpener?.isConnected&&dialogOpener.focus({preventScroll:true}));
  E('pfOrderDialog').addEventListener('click',event=>{if(event.target!==E('pfOrderDialog'))return;const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();});
  document.addEventListener('dashboard:theme-changed',drawCharts);
  const chartResize=new ResizeObserver(()=>{evolutionChart?.resize();differenceChart?.resize();mixEvolutionChart?.resize();mixIngredientsChart?.resize();});
  document.querySelectorAll('.pf-charts').forEach(host=>chartResize.observe(host));
  window.addEventListener('focus',()=>{if(snapshot)try{snapshot.assertSession();}catch(error){fail(error);}});
  filters.register();enabled(false);load();
})();
