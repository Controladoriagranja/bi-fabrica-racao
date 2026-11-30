(() => {
  'use strict';
  const D=ProducaoFormulaData,E=id=>document.getElementById(id),pageSize=50;
  const fields=[['produto_produzido','Produto'],['codigo_formula_ordem','Fórmula']].map(([apiKey,label])=>({id:'pf_'+apiKey,apiKey,label,multi:true,search:true}));
  let snapshot=null,selected=[],request=null,loadId=0,page=1,evolutionChart=null,differenceChart=null,dialogOpener=null;
  const num=(value,digits=3)=>value===null||value===undefined?'—':value.toLocaleString('pt-BR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const date=value=>value?value.split('-').reverse().join('/'):'—';
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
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
  function enabled(value){for(const id of ['pfStart','pfEnd','pfIngredientSearch','pfOrderSearch','limparFormulaFiltros'])E(id).disabled=!value;for(const field of fields)filters.getState(field).button.disabled=!value;}
  function clear(){
    selected=[];for(const id of ['pfNet','pfGross','pfOrders','pfBatches','pfUsed','pfDifference','pfUpdated'])E(id).textContent='—';
    for(const [id,columns]of [['pfIngredients',8],['pfOrderRows',12]])message(id,'Aguardando dados válidos.',columns);
    E('pfIngredientTotals').replaceChildren();E('pfIngredientCount').textContent='';E('pfOrderCount').textContent='';E('pfPage').textContent='—';E('pfPrev').disabled=true;E('pfNext').disabled=true;
    evolutionChart?.clear();differenceChart?.clear();if(E('pfOrderDialog').open)E('pfOrderDialog').close();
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
    const body=E('pfIngredients');body.replaceChildren();
    for(const item of rows){const row=document.createElement('tr');for(const key of ['codigo_item','ingrediente','quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg','ordens','linhas'])row.append(text('td',typeof item[key]==='number'?num(item[key],['ordens','linhas'].includes(key)?0:3):item[key]));body.append(row);}
    if(!rows.length)message('pfIngredients','Nenhum ingrediente nesta pesquisa.',8);
    const footer=E('pfIngredientTotals');footer.replaceChildren();
    if(rows.length){const row=document.createElement('tr');row.append(text('td',''),text('td',query?'Total exibido':'Total'));
      for(const key of ['quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg'])row.append(text('td',num(rows.reduce((total,item)=>total+item[key],0))));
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
        let value=key==='data_producao'?date(order[key]):typeof order[key]==='number'?num(order[key]):order[key];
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
      let value=typeof item[key]==='number'?num(item[key],key==='posicao_item'?0:3):item[key];if(['percentual_uso','diferenca_percentual'].includes(key))value+=' %';row.append(text('td',value));}body.append(row);}
    if(!order.ingredientes.length)message('pfDialogRows','Ordem sem ingredientes importados.',11);
    E('pfOrderDialog').showModal();E('pfDialogClose').focus();
  }
  function drawCharts(){
    if(!selected.length){evolutionChart?.clear();differenceChart?.clear();return;}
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
  }
  async function load(){
    const id=++loadId;request?.abort();request=new AbortController();snapshot=null;enabled(false);clear();state('Consultando ordens e ingredientes…');E('pfReload').disabled=true;
    const finish=ApiActivity.begin();
    try{
      const result=await D.load({signal:request.signal,onProgress:(count,total)=>{if(id===loadId)state(`Carregando ordens: ${num(count,0)} de ${num(total,0)}…`);}});
      if(id!==loadId)return;snapshot=result;
      const c=result.context;E('pfStart').min=c.inicio&&c.relatorio_inicio?[c.inicio,c.relatorio_inicio].sort()[0]:c.inicio||'';E('pfEnd').max=c.fim&&c.relatorio_fim?[c.fim,c.relatorio_fim].sort().at(-1):c.fim||'';
      resetDates();filters.clear();await filters.loadOptions({preserve:false});if(id!==loadId)return;enabled(true);
      if(!result.rows.length){clear();state('Nenhuma ordem importada para empresa 1 e unidade 53.');return;}
      render();
    }catch(error){if(id===loadId&&error.name!=='AbortError')fail(error);}
    finally{finish();if(id===loadId)E('pfReload').disabled=false;}
  }
  E('pfReload').onclick=load;
  E('limparFormulaFiltros').onclick=async()=>{if(!snapshot)return;try{filters.clear();resetDates();E('pfIngredientSearch').value='';E('pfOrderSearch').value='';await filters.loadOptions({preserve:false});await FeedActivity.run(render);}catch(error){fail(error);}};
  for(const id of ['pfStart','pfEnd'])E(id).addEventListener('change',async()=>{if(!snapshot||matchMedia('(max-width:767px)').matches)return;try{await filters.loadOptions({preserve:true});await FeedActivity.run(render);}catch(error){fail(error);}});
  E('pfIngredientSearch').oninput=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};E('pfOrderSearch').oninput=()=>{page=1;renderOrders();};
  E('pfPrev').onclick=()=>{page--;renderOrders();};E('pfNext').onclick=()=>{page++;renderOrders();};
  E('pfDialogClose').onclick=()=>E('pfOrderDialog').close();E('pfOrderDialog').addEventListener('close',()=>dialogOpener?.isConnected&&dialogOpener.focus({preventScroll:true}));
  E('pfOrderDialog').addEventListener('click',event=>{if(event.target!==E('pfOrderDialog'))return;const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();});
  document.addEventListener('dashboard:theme-changed',drawCharts);
  new ResizeObserver(()=>{evolutionChart?.resize();differenceChart?.resize();}).observe(document.querySelector('.pf-charts'));
  window.addEventListener('focus',()=>{if(snapshot)try{snapshot.assertSession();}catch(error){fail(error);}});
  filters.register();enabled(false);load();
})();
