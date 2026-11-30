(() => {
  'use strict';
  const D=ProducaoFormulaData,E=id=>document.getElementById(id);
  const fields=[['produto_produzido','Produto'],['codigo_formula_ordem','Fórmula']].map(([apiKey,label])=>({id:'pf_'+apiKey,apiKey,label,multi:true,search:true}));
  let snapshot=null,selected=[],request=null,loadId=0,frequencyChart=null,differenceChart=null,mixEvolutionChart=null,mixIngredientsChart=null;
  const num=(value,digits=2)=>value===null||value===undefined?'—':value.toLocaleString('pt-BR',{minimumFractionDigits:(digits===3?2:digits),maximumFractionDigits:(digits===3?2:digits)});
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
    E('pfWithin').textContent=result?num(counts.within,0):'—';E('pfOutside').textContent=result?num(counts.outside,0):'—';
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
    clearMobileFilters(){this.clear();resetDates();E('pfIngredientSearch').value='';}
  }
  const filters=new FormulaFilters({fields,contextProvider:()=>({inicio:E('pfStart').value,fim:E('pfEnd').value}),
    optionsProvider:async current=>snapshot?D.options(snapshot.rows,current):{},onChange:()=>FeedActivity.run(render)});
  function state(value,error=false){E('pfState').hidden=!value;E('pfState').textContent=value||'';E('pfState').dataset.state=error?'error':'info';E('pfState').setAttribute('role',error?'alert':'status');}
  function enabled(value){for(const id of ['pfStart','pfEnd','pfIngredientSearch','pfIngredientSort','limparFormulaFiltros'])E(id).disabled=!value;for(const field of fields)filters.getState(field).button.disabled=!value;}
  function clear(){
    selected=[];for(const id of ['pfNet','pfGross','pfBatches','pfWithin','pfOutside','pfDifference','pfUpdated'])E(id).textContent='—';
    renderMix(null);
    for(const [id,columns]of [['pfIngredients',9]])message(id,'Aguardando dados válidos.',columns);
    E('pfIngredientTotals').replaceChildren();E('pfIngredientCount').textContent='';
    frequencyChart?.clear();differenceChart?.clear();mixEvolutionChart?.clear();mixIngredientsChart?.clear();
  }
  function fail(error){snapshot=null;enabled(false);clear();state(error.message||'Não foi possível consultar a produção.',true);}
  function resetDates(){if(!snapshot)return;const c=snapshot.context;E('pfStart').value=c.relatorio_inicio||c.inicio||'';E('pfEnd').value=c.relatorio_fim||c.fim||'';}
  function render(){
    if(!snapshot)return;
    try{
      snapshot.assertSession();
      const inicio=E('pfStart').value,fim=E('pfEnd').value;
      if(!inicio||!fim||inicio>fim){clear();state('Informe um período válido.',true);return;}
      selected=snapshot.rows.filter(row=>D.matches(row,{...filters.values(),inicio,fim}));
      const result=D.summary(selected),context=snapshot.context;
      renderMix(result);
      E('pfNet').textContent=num(result.peso_liquido);E('pfGross').textContent=num(result.peso_bruto);E('pfBatches').textContent=num(result.batches);
      E('pfDifference').textContent=num(result.desvio_calculo_kg);
      E('pfUpdated').textContent=context.importado_em?formatarDataHoraBR(context.importado_em):'—';
      E('pfContext').textContent=`Empresa 1 · Unidade 53 · ${num(result.ordens,0)} ordens · ${num(result.ingredientes,0)} linhas de ingredientes`;
      E('pfPeriod').textContent=`${date(inicio)} a ${date(fim)} · Data da produção`;
      state(selected.length?'':'Nenhuma ordem nos filtros selecionados.');
      renderIngredients();drawCharts();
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
  function frequencyColor(value,green,amber,red){
    const progress=Math.max(0,Math.min(100,value))/100,start=progress<=.5?green:amber,end=progress<=.5?amber:red,t=progress<=.5?progress*2:(progress-.5)*2;
    const rgb=hex=>hex.replace('#','').match(/../g).map(value=>parseInt(value,16)),a=rgb(start),b=rgb(end);
    return '#'+a.map((value,i)=>Math.round(value+(b[i]-value)*t).toString(16).padStart(2,'0')).join('');
  }
  function drawCharts(){
    if(!selected.length){frequencyChart?.clear();differenceChart?.clear();mixEvolutionChart?.clear();mixIngredientsChart?.clear();return;}
    const style=getComputedStyle(document.body),color=name=>style.getPropertyValue(name).trim(),font=style.fontFamily;
    const days=D.evolution(selected),items=D.ingredients(selected).sort((a,b)=>Math.abs(b.desvio_calculo_kg)-Math.abs(a.desvio_calculo_kg)).slice(0,12);
    const tooltip={trigger:'axis',confine:true,renderMode:'richText',backgroundColor:color('--card'),borderColor:color('--border'),textStyle:{color:color('--foreground'),fontFamily:font}};
    const axis={axisLabel:{color:color('--foreground'),fontSize:12},axisLine:{lineStyle:{color:color('--border')}},axisTick:{show:false},splitLine:{lineStyle:{color:color('--border')}}};
    differenceChart??=echarts.init(E('pfDifferences'));
    differenceChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:10,right:65,top:18,bottom:30,containLabel:true},
      tooltip:{...tooltip,formatter:params=>{const row=items[params[0].dataIndex];return `${row.codigo_item} · ${row.ingrediente}\nRealizado − cálculo: ${num(row.desvio_calculo_kg)} kg\nDiferença original: ${num(row.diferenca_kg)} kg\nRealizado: ${num(row.uso_kg)} kg`;}},
      xAxis:{...axis,type:'value',name:'kg',axisLabel:{...axis.axisLabel,formatter:value=>num(value)}},yAxis:{...axis,type:'category',inverse:true,data:items.map(row=>row.codigo_item+' · '+row.ingrediente),axisLabel:{...axis.axisLabel,width:150,overflow:'truncate'}},
      series:[{type:'bar',barMaxWidth:18,markLine:{silent:true,symbol:['none','none'],data:[{xAxis:0}],label:{show:false}},data:items.map(row=>({value:row.desvio_calculo_kg,itemStyle:{color:row.desvio_calculo_kg<0?color('--accent'):color('--primary')}}))}]},true);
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
    const frequencyItems=allIngredients.filter(item=>item.frequencia_fora_faixa!==null).sort((a,b)=>b.frequencia_fora_faixa-a.frequencia_fora_faixa||b.ocorrencias_fora-a.ocorrencias_fora||a.codigo_item.localeCompare(b.codigo_item));
    const noBase=allIngredients.reduce((sum,item)=>sum+item.ocorrencias_sem_base,0);
    E('pfFrequencyNote').textContent=`${frequencyItems.length} ingredientes com base válida · ${noBase} linhas sem base, excluídas do denominador. Verde: 0%; âmbar: 50%; vermelho: 100%, com gradiente contínuo. Role para ver todos.`;
    E('pfFrequency').style.height=`${Math.max(340,frequencyItems.length*32+60)}px`;
    frequencyChart??=echarts.init(E('pfFrequency'));frequencyChart.clear();frequencyChart.resize();
    if(frequencyItems.length)frequencyChart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:10,right:135,top:18,bottom:35,containLabel:true},
      tooltip:{...tooltip,formatter:params=>{const row=frequencyItems[params[0].dataIndex];return `${row.codigo_item} · ${row.ingrediente}\nFora da faixa: ${percent(row.frequencia_fora_faixa)}\n${row.ocorrencias_fora} de ${row.ocorrencias_validas} ocorrências válidas\nSem base: ${row.ocorrencias_sem_base} linhas`;}},
      xAxis:{...axis,type:'value',min:0,max:100,axisLabel:{...axis.axisLabel,formatter:value=>percent(value)}},
      yAxis:{...axis,type:'category',inverse:true,data:frequencyItems.map(row=>row.codigo_item+' · '+row.ingrediente),axisLabel:{...axis.axisLabel,width:140,overflow:'truncate'}},
      series:[{type:'bar',barMaxWidth:18,label:{show:true,position:'right',fontSize:11,color:color('--foreground'),formatter:p=>{const row=frequencyItems[p.dataIndex];return `${percent(p.value)} (${row.ocorrencias_fora}/${row.ocorrencias_validas})`;}},
        data:frequencyItems.map(row=>({value:row.frequencia_fora_faixa,itemStyle:{color:frequencyColor(row.frequencia_fora_faixa,green,color('--pf-frequency-amber'),red)}}))}]},true);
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
  E('limparFormulaFiltros').onclick=async()=>{if(!snapshot)return;try{filters.clear();resetDates();E('pfIngredientSearch').value='';await filters.loadOptions({preserve:false});await FeedActivity.run(render);}catch(error){fail(error);}};
  for(const id of ['pfStart','pfEnd'])E(id).addEventListener('change',async()=>{if(!snapshot||matchMedia('(max-width:767px)').matches)return;try{await filters.loadOptions({preserve:true});await FeedActivity.run(render);}catch(error){fail(error);}});
  E('pfIngredientSearch').oninput=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};
  E('pfIngredientSort').onchange=()=>{if(snapshot){try{snapshot.assertSession();renderIngredients();}catch(error){fail(error);}}};
  document.addEventListener('dashboard:theme-changed',drawCharts);
  const chartResize=new ResizeObserver(()=>{frequencyChart?.resize();differenceChart?.resize();mixEvolutionChart?.resize();mixIngredientsChart?.resize();});
  document.querySelectorAll('.pf-charts').forEach(host=>chartResize.observe(host));
  window.addEventListener('focus',()=>{if(snapshot)try{snapshot.assertSession();}catch(error){fail(error);}});
  filters.register();enabled(false);load();
})();
