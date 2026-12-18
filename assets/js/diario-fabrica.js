/* Produção de Ração: cálculos SQL, transporte autenticado existente. */
(() => {
 'use strict';
 const E=id=>document.getElementById(id),fields=[['Grupo','grupo'],['Ano','ano'],['Mes','mes'],['Dia','dia']].map(([s,apiKey])=>({id:'diario'+s,apiKey,multi:true,search:true}));
 const transport=['distancia_ida_volta','distancia_media_ida_volta','ocupacao_carga','numero_viagens','toneladas_media_viagens','frete_racao','custo_frete_por_tonelada','movimento_racao','valor_nf_remessas_transferencias_devolucoes_final_transi'];
 const stockProducts=[['257','Ração Pré-Inicial 1'],['256','Ração Inicial'],['258','Ração Crescimento'],['280','Ração Crescimento 2'],['259','Ração Final']];
 const transportIds=transport.map(k=>k==='movimento_racao'?'calculado:balanca:movimento_racao':'indicador:transporte:'+k);
 let alcanceSort={column:1,direction:1},view='producao',activeDays=[],period='dia',available={},generation=0,pending,stockPending,stopsPending,resetDefault=false;
 const labels={dia:'Dia',semana:'Semana',mes:'Mês'},number=DiarioPresentation.number;
 const node=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 class DiarioFilters extends FilterController {normalizeOptions(_field,items){return items;}clearMobileFilters(){this.clear();resetDefault=true;}}
 const scroll=document.querySelector('.diario-table-scroll');
 const sizeSections=()=>{const available=Math.max(160,window.innerHeight-scroll.getBoundingClientRect().top-32),table=scroll.querySelector('table');scroll.style.setProperty('--diario-visible-width',scroll.clientWidth+'px');scroll.style.setProperty('--diario-available-height',available+'px');scroll.style.height=Math.min(available,Math.max(table.scrollHeight,table.getBoundingClientRect().height)+Math.max(16,scroll.offsetHeight-scroll.clientHeight))+'px';};
 if(window.ResizeObserver){const observer=new ResizeObserver(sizeSections);observer.observe(scroll);observer.observe(scroll.querySelector('table'));}window.addEventListener('resize',sizeSections);sizeSections();
 const overviewQuery=new URLSearchParams(location.search),overviewStart=overviewQuery.get('data_inicio'),overviewEnd=overviewQuery.get('data_fim');
 let inheritedRange=overviewQuery.get('origem')==='visao-geral'&&/^\d{4}-\d{2}-\d{2}$/.test(overviewStart||'')&&/^\d{4}-\d{2}-\d{2}$/.test(overviewEnd||'')&&overviewStart<=overviewEnd?{inicio:overviewStart,fim:overviewEnd}:null;
 function limitPeriod(data){return DiarioPeriodo.limit(data,inheritedRange&&inheritedRange.fim<DiarioPeriodo.cutoff()?inheritedRange.fim:DiarioPeriodo.cutoff(),inheritedRange?.inicio);}
 const controller=new DiarioFilters({fields,includeDependentRefresh:false,optionsProvider:async()=>available,onChange:()=>{inheritedRange=null;load();}});controller.register();
 if(inheritedRange){const dates=[];for(let d=new Date(inheritedRange.inicio+'T12:00:00Z');d.toISOString().slice(0,10)<=inheritedRange.fim;d.setUTCDate(d.getUTCDate()+1)){dates.push(d.toISOString().slice(0,10));if(dates.length>3660){inheritedRange=null;break;}}if(inheritedRange){for(const [key,index]of [['ano',0],['mes',1],['dia',2]])controller.getState(fields.find(f=>f.apiKey===key)).selected=new Set(dates.map(d=>String(Number(d.split('-')[index]))));if(['mes','semana','dia'].includes(overviewQuery.get('periodo')))period=overviewQuery.get('periodo');document.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===period)));}}

 window.DiarioGraficos?.configure({
  snapshot:()=>({filters:controller.values(),period,options:Object.fromEntries(fields.map(f=>[f.apiKey,controller.getState(f).options]))}),
  change:(values,grouping)=>{
   for(const field of fields){const state=controller.getState(field);controller.renderMultiOptions(field,state.options,values[field.apiKey]||[]);}
   period=grouping;document.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===period)));void load();
  },
  clear:()=>{inheritedRange=null;controller.clear();void load(true);}
 });
 function bindChart(row,{title,unit,days=activeDays,daily={},aggregation='sum',status=''}){
  const values=controller.values(),selected=Object.fromEntries(fields.map(f=>[f.apiKey,[...(values[f.apiKey]||[])].map(String)]));
  const state=controller.getState(fields[0]),groupLabel=selected.grupo.length?selected.grupo.map(v=>state.options.find(o=>String(o.value)===v)?.label||v).join(', '):'Todos';
  window.DiarioGraficos?.bind(row,{key:view+':'+(row.dataset.stockProduct?'estoque:':'')+row.firstChild.textContent,title,unit,days:[...days],daily:{...daily},aggregation,status,view,period,filters:selected,groupLabel});
 }
 function status(message,error=false){const el=E('diarioStatus');el.textContent=message;el.classList.toggle('diario-sr-only',!error);el.setAttribute('role',error?'alert':'status');}
 function label(value){const [y,m,d]=value.split('-');if(period==='mes')return `${m}/${y}`;if(period==='dia')return `${d}/${m}/${y}`;const dt=new Date(Date.UTC(+y,+m-1,+d));dt.setUTCDate(dt.getUTCDate()+3);const start=new Date(Date.UTC(dt.getUTCFullYear(),0,1));return `Semana ${Math.ceil((((dt-start)/86400000)+1)/7)} · ${dt.getUTCFullYear()}`;}
 function render(data){
  if(data.contrato!=='diario-fabrica-v1'||!Array.isArray(data.periodos)||!Array.isArray(data.linhas))throw Error('Resposta incompatível com o Diário.');
  const table=document.querySelector('.diario-table-card table'),head=document.createElement('tr');
  for(const title of ['Indicador','Unidade',...(data.periodos.length?data.periodos.map(label):[labels[period]]),'Média','Total']){const th=node('th',title);th.scope='col';head.append(th);}table.tHead.replaceChildren(head);const body=table.tBodies[0];body.replaceChildren();
  for(const item of data.linhas){if(item.section){const section=document.createElement('tr');section.className='diario-section';const heading=document.createElement('th');heading.colSpan=head.children.length;heading.scope='rowgroup';heading.append(node('span',item.section));section.append(heading);body.append(section);continue;}const row=document.createElement('tr');if(item.codigo==='total')row.className='diario-total';if(item.highlight)row.classList.add('diario-emphasis');if(item.separator)row.classList.add('diario-separator');const th=node('th',item.codigo==='total'?'Total':item.rotulo||`${item.codigo} — ${item.descricao}`);th.scope='row';row.append(th,node('td',item.unidade));for(const p of data.periodos.length?data.periodos:[null]){const cell=node('td',item.estoque?'':p?number(item.valores[p]):'—');if(item.estoque){row.classList.add('diario-stock-row');row.dataset.stockProduct=item.codigo;cell.dataset.period=p||'';cell.textContent='—';cell.title='Estoque em Ton. Aguardando consulta.';}row.append(cell);}const avg=node('td',number(item.media));avg.title=item.estoque?'Média dos saldos finais dos períodos exibidos, em Ton; zeros incluídos e ausências excluídas.':`Média por ${labels[period]}: ${item.dias_com_valor} períodos com valor. Vazios excluídos; zeros incluídos.`;const totalCell=node('td',number(item.total));if(item.estoque){avg.dataset.stockSummary='media';totalCell.dataset.stockSummary='total';totalCell.title='Último saldo do período selecionado, em Ton; não é soma dos saldos diários.';}row.append(avg,totalCell);body.append(row);bindChart(row,{title:item.codigo==='total'?(item.estoque?'Estoque de Ração — Total':'Produção de Ração — Total'):item.rotulo||`${item.codigo} — ${item.descricao}`,unit:item.unidade,daily:item.dailyValues||{},aggregation:item.estoque?'last':item.regra_agregacao==='pendente'?'daily-only':'sum',status:item.estoque?'Carregando estoque.':''});}
  DiarioPresentation.merge(table);table.style.minWidth=`calc(var(--indicator-width) + var(--unit-width) + 2 * var(--summary-width) + ${Math.max(160,data.periodos.length*120)}px)`;
  E('diarioTableTitle').textContent='Diário da Fábrica · '+labels[period].toLowerCase();E('diarioUpdated').textContent=data.ultima_importacao?new Date(data.ultima_importacao).toLocaleString('pt-BR'):'—';requestAnimationFrame(sizeSections);status(data.periodos.length?'Dados atualizados. Unidades indicadas por linha.':'Nenhum dado no período selecionado.',!data.periodos.length);
 }
 async function loadStops(data,id,token){
  const index=data.linhas.findIndex(item=>item.codigo==='total'&&!item.estoque);
  if(index<0)return;
  const row=document.createElement('tr');row.className='diario-paradas-row';
  const title=node('th','Paradas de produção');title.scope='row';row.append(title,node('td','min'));
  for(const key of data.periodos.length?data.periodos:[null]){const cell=node('td','—');cell.dataset.stopsPeriod=key||'';row.append(cell);}
  const average=node('td','—'),total=node('td','—');row.append(average,total);
  scroll.querySelector('tbody').children[index].after(row);
  bindChart(row,{title:'Paradas de produção',unit:'min',aggregation:'complete-sum',status:'Carregando paradas.'});
  if(!activeDays.length)return;
  const days=[...activeDays],grouping=period,request=new AbortController();stopsPending=request;
  const timer=setTimeout(()=>request.abort(),20000);row.setAttribute('aria-busy','true');row.title='Consultando paradas de produção.';
  try{
   const result=await DiarioParadas.load(days,grouping,request.signal);
   if(id!==generation||token!==getPortalToken()||!row.isConnected)return;
   for(const cell of row.querySelectorAll('[data-stops-period]'))cell.textContent=number(result.values.get(cell.dataset.stopsPeriod)??null);
   average.textContent=number(result.average);total.textContent=number(result.total);DiarioPresentation.merge(row.closest('table'));
   bindChart(row,{title:'Paradas de produção',unit:'min',days,daily:result.daily,aggregation:'complete-sum'});
   window.DiarioParadasDetalhes?.bind(row,{days,period:grouping,result});
   const coverage=`${result.covered} de ${result.selected} dias com registro na view. Dias sem registro considerados zero.`;
   row.title=coverage;average.title='Média dos totais dos períodos exibidos, incluindo semanas parciais. Dias sem registro incluídos como zero. '+coverage;
   total.title='Soma dos dias selecionados; dias sem registro considerados zero. '+coverage;
  }catch(error){
   if(id===generation&&row.isConnected){row.title=error.name==='AbortError'?'Consulta de paradas cancelada ou expirada. Clique em Atualizar.':'Paradas indisponíveis ou ainda sem acesso pela API. Os demais indicadores foram preservados.';bindChart(row,{title:'Paradas de produção',unit:'min',aggregation:'complete-sum',status:row.title});}
  }finally{clearTimeout(timer);row.setAttribute('aria-busy','false');}
 }
 function stockStatus(message){for(const section of document.querySelectorAll('.diario-section')){const span=section.querySelector('span');if(span?.textContent.startsWith('Estoque de Ração'))span.textContent='Estoque de Ração'+(message?' · '+message:'');}}
 async function loadStock(params,id,token){
  if(!document.querySelector('.diario-stock-row'))return;
  stockPending?.abort();const request=new AbortController();stockPending=request;const timer=setTimeout(()=>request.abort(),20000);stockStatus('carregando');
  try{
   const data=await apiGet('/api/portal/fabrica_racao/diario',{...params,grupo:undefined,linhas:undefined,estoque:true,agrupamento:'dia'},{signal:request.signal});
   if(id!==generation||token!==getPortalToken())return;
   if(data.contrato!=='diario-estoque-v1'||data.unidade!=='kg'||!Array.isArray(data.linhas))throw Error('Resposta de estoque incompatível');
   const dates=[...data.periodos].filter(day=>activeDays.includes(day)).sort(),stocks=new Map(data.linhas.map(r=>[r.codigo,r]));
   const all=dates.map(day=>{const values=stockProducts.map(([code])=>stocks.get(code)?.valores?.[day]?.final);return [day,values.every(v=>Number.isFinite(v))?values.reduce((a,b)=>a+b,0):null];});
   let found=false;
   const bucket=day=>{if(period==='dia')return day;if(period==='mes')return day.slice(0,7)+'-01';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);};
   for(const row of document.querySelectorAll('.diario-stock-row')){
    const code=row.dataset.stockProduct;
    const daily=code==='total'?all:dates.map(day=>[day,stocks.get(code)?.valores?.[day]?.final??null]);
    if(daily.some(([,v])=>v!==null&&!Number.isFinite(v)))throw Error('Saldo inválido');
    const values=new Map();for(const [day,value] of daily)values.set(bucket(day),value);
    for(const cell of row.querySelectorAll('[data-period]')){const value=values.get(cell.dataset.period);cell.textContent=number(value==null?null:value/1000);cell.title='kg ÷ 1.000 = Ton. Último saldo do período; saldos não são somados.';if(value!=null)found=true;}
    const valid=[...values.values()].filter(v=>v!==null),mean=valid.length?valid.reduce((a,b)=>a+b,0)/valid.length/1000:null,last=daily.length?daily.at(-1)[1]:null;
    row.querySelector('[data-stock-summary=media]').textContent=number(mean);
    row.querySelector('[data-stock-summary=total]').textContent=number(last==null?null:last/1000);
    bindChart(row,{title:code==='total'?'Estoque de Ração — Total':stockProducts.find(p=>p[0]===code)?.[1]+' — Estoque',unit:'Ton',daily:Object.fromEntries(daily.map(([day,value])=>[day,value==null?null:value/1000])),aggregation:'last'});
   }
   DiarioPresentation.merge(scroll.querySelector('table'));stockStatus(found?'':'sem dados no período');
  }catch(error){if(id===generation){for(const cell of document.querySelectorAll('.diario-stock-row [data-period],.diario-stock-row [data-stock-summary]'))cell.textContent='—';for(const row of document.querySelectorAll('.diario-stock-row'))bindChart(row,{title:row.dataset.stockProduct==='total'?'Estoque de Ração — Total':row.firstChild.textContent+' — Estoque',unit:'Ton',aggregation:'last',status:'Estoque indisponível; tente Atualizar.'});stockStatus('consulta indisponível; tente Atualizar');}}
  finally{clearTimeout(timer);}
 }
 async function loadAlcance(defaults,filters,id,token,request){
  const params=defaults?{padrao:true,agrupamento:'dia',alcance:true}:{...filters,grupo:undefined,agrupamento:'dia',alcance:true};
  const data=limitPeriod(await apiGet('/api/portal/fabrica_racao/diario',params,{signal:request.signal}));
  if(id!==generation||token!==getPortalToken())return;
  if(data.contrato!=='diario-alcance-v1'||!Array.isArray(data.linhas))throw Error('Resposta de Alcance incompatível.');
  const items=data.linhas.filter(r=>Object.values(r.valores||{}).some(v=>Number.isFinite(v)));
  const days=[...data.periodos].filter(day=>items.some(r=>r.valores[day]!=null)).sort();
  const bucket=day=>{if(period==='dia')return day;if(period==='mes')return day.slice(0,7)+'-01';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);};
  const periods=[...new Set(days.map(bucket))];
  available={...data.opcoes,grupo:[],mes:data.opcoes.mes.map(v=>({value:String(v),label:new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(2024,v-1,1))})),dia:data.opcoes.dia.map(v=>({value:String(v),label:String(v).padStart(2,'0')}))};
  if(defaults){controller.clear();for(const k of ['ano','mes'])if(data.filtros_padrao[k])controller.getState(fields.find(f=>f.apiKey===k)).selected=new Set([String(data.filtros_padrao[k])]);}
  await controller.loadOptions({preserve:true});if(id!==generation)return;
  const currentFilters=Object.fromEntries(Object.entries(controller.values()).map(([k,v])=>[k,Array.isArray(v)?v.join(','):v]));
  if(!defaults&&JSON.stringify(currentFilters)!==JSON.stringify(filters)){void load();return;}
  const table=scroll.querySelector('table');table.classList.add('diario-alcance');const head=document.createElement('tr');
  for(const title of ['Matéria-prima','Un',...(periods.length?periods.map(label):[labels[period]]),'Média','Alcanc. Est.','Alcanc. Est.+Comp.','Cons. Total']){const th=node('th',title);th.scope='col';head.append(th);}
  const titles=['Média dos períodos exibidos do consumo (kg)','Alcance do estoque (dias)','Alcance do estoque + compras (dias)','Consumo total do período (kg)'];titles.forEach((title,i)=>head.children[head.children.length-4+i].title=title);
  table.tHead.replaceChildren(head);const body=table.tBodies[0];body.replaceChildren();const sortable=[];
  for(const r of items){const row=document.createElement('tr'),th=node('th',r.id.split(':').at(-1)+' — '+r.descricao);th.scope='row';row.append(th,node('td',r.unidade));const sums=new Map();for(const day of days){const k=bucket(day),v=r.valores[day];if(!sums.has(k))sums.set(k,null);if(v!=null)sums.set(k,(sums.get(k)??0)+v);}
   for(const k of periods.length?periods:[null])row.append(node('td',number(k?sums.get(k):null)));
   const daily=[...sums.values()].filter(v=>v!=null),avg=daily.length?daily.reduce((a,b)=>a+b,0)/daily.length:null,total=daily.length?daily.reduce((a,b)=>a+b,0):null;
   bindChart(row,{title:r.id.split(':').at(-1)+' — '+r.descricao,unit:r.unidade,days,daily:r.valores});
   row.append(node('td',number(avg)));for(const value of [r.alcance_estoque,r.alcance_compra]){const cell=node('td',number(value));cell.title='Dias de alcance informados na extração: '+(r.posicao_extraida_em?new Date(r.posicao_extraida_em).toLocaleString('pt-BR'):'data não informada')+'. Não recalculado pelos filtros de dia.';row.append(cell);}row.append(node('td',number(total)));body.append(row);sortable.push({row,values:[avg,r.alcance_estoque,r.alcance_compra,total],id:r.id});
  }
  const summaryHeaders=[...head.children].slice(-4);
  function sortRows(){
   sortable.sort((a,b)=>{const x=a.values[alcanceSort.column],y=b.values[alcanceSort.column];if(x==null||y==null)return x==null?(y==null?a.id.localeCompare(b.id):1):-1;return (x-y)*alcanceSort.direction||a.id.localeCompare(b.id,'pt-BR',{numeric:true});});
   for(const item of sortable)body.append(item.row);
   summaryHeaders.forEach((th,i)=>{const active=i===alcanceSort.column;th.setAttribute('aria-sort',active?(alcanceSort.direction===1?'ascending':'descending'):'none');th.querySelector('.diario-sort-arrow').textContent=active?(alcanceSort.direction===1?'↑':'↓'):'↕';});
  }
  summaryHeaders.forEach((th,i)=>{const text=th.textContent,button=node('button',text),arrow=node('span','↕');button.type='button';button.className='diario-sort-button';button.title='Ordenar por '+text;arrow.className='diario-sort-arrow';arrow.setAttribute('aria-hidden','true');button.append(arrow);th.replaceChildren(button);button.onclick=()=>{alcanceSort={column:i,direction:alcanceSort.column===i?-alcanceSort.direction:1};sortRows();};});sortRows();
  DiarioPresentation.merge(table);table.style.minWidth=`calc(var(--indicator-width) + var(--unit-width) + 4 * var(--summary-width) + ${Math.max(160,periods.length*120)}px)`;
  E('diarioTableTitle').textContent='Alcance · '+labels[period].toLowerCase();E('diarioUpdated').textContent=data.ultima_importacao?new Date(data.ultima_importacao).toLocaleString('pt-BR'):'—';
  requestAnimationFrame(sizeSections);status(periods.length?'Consumo de matérias-primas atualizado.':'Nenhuma matéria-prima com consumo no período.',!periods.length);
  scroll.scrollLeft=scroll.scrollWidth;requestAnimationFrame(()=>{if(id===generation)scroll.scrollLeft=scroll.scrollWidth;});document.fonts?.ready.then(()=>{if(id===generation)scroll.scrollLeft=scroll.scrollWidth;});
 }
 async function load(defaults=false){
  defaults=defaults||resetDefault;resetDefault=false;
  E('diarioDataLimit').textContent='Dados até '+DiarioPeriodo.cutoff().split('-').reverse().join('/')+' (D−1)';
  window.DiarioParadasDetalhes?.close();window.DiarioGraficos?.loading();const id=++generation;pending?.abort();stockPending?.abort();stopsPending?.abort();pending=new AbortController();const request=pending,timer=setTimeout(()=>request.abort(),25000),token=getPortalToken();document.querySelector('.diario-table-card').setAttribute('aria-busy','true');
  try{
   const filters=Object.fromEntries(Object.entries(controller.values()).map(([k,v])=>[k,Array.isArray(v)?v.join(','):v]));
   if(view==='alcance'){await loadAlcance(defaults,filters,id,token,request);return;}
   scroll.querySelector('table').classList.remove('diario-alcance');
   const params=defaults?{padrao:true,agrupamento:'dia'}:{...filters,grupo:undefined,agrupamento:'dia'};
   const [mainResult,transportResult]=await Promise.allSettled([apiGet('/api/portal/fabrica_racao/diario',params,{signal:request.signal}),apiGet('/api/portal/fabrica_racao/diario',{...params,linhas:transportIds.join(',')},{signal:request.signal})]);
   if(id!==generation||token!==getPortalToken())return;
   if(mainResult.status!=='fulfilled')throw mainResult.reason;
   const data=limitPeriod(mainResult.value);
   let extra=transportResult.status==='fulfilled'?transportResult.value:null;
   const transportUnavailable=!extra||extra.contrato!=='diario-fabrica-series-v1'||!Array.isArray(extra.linhas)||!Array.isArray(extra.periodos);
   if(transportUnavailable)extra={periodos:[],linhas:[]};else limitPeriod(extra);
   const candidates=[...new Set([...data.periodos,...extra.periodos])].sort();
   activeDays=candidates.filter(day=>transportUnavailable||[...data.linhas,...extra.linhas].some(r=>r.valores?.[day]!=null));
   const bucket=day=>{if(period==='dia')return day;if(period==='mes')return day.slice(0,7)+'-01';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);};
   data.periodos=[...new Set(activeDays.map(bucket))];
   for(const r of [...data.linhas,...extra.linhas]){r.dailyValues={...r.valores};const grouped={},counts={};for(const day of activeDays){const key=bucket(day),value=r.valores?.[day];if(!(key in grouped))grouped[key]=null;if(Number.isFinite(value)){grouped[key]=(grouped[key]??0)+value;counts[key]=(counts[key]||0)+1;}}if(r.regra_agregacao==='pendente')for(const key of Object.keys(grouped))if(counts[key])grouped[key]/=counts[key];r.valores=grouped;{const valid=Object.values(grouped).filter(Number.isFinite),total=valid.length?valid.reduce((a,b)=>a+b,0):null;r.total=r.regra_agregacao==='pendente'?null:total;r.media=r.media_diaria=valid.length?total/valid.length:null;r.dias_com_valor=valid.length;}}

   const sections=controller.values().grupo||[];
   const productOrder=['257','256','258','280','259','total'];
   const production=data.linhas.filter(r=>productOrder.includes(String(r.codigo))).sort((a,b)=>productOrder.indexOf(String(a.codigo))-productOrder.indexOf(String(b.codigo)));data.linhas=[];
   if(!sections.length||sections.includes('producao_produto'))data.linhas.push({section:'Produção de Ração'},...production);
   if(!sections.length||sections.includes('transporte')){data.linhas.push({section:'Transporte de Ração'});for(const id of transportIds){let r=extra.linhas.find(x=>x.id===id);if(r&&id.endsWith(':valor_nf_remessas_transferencias_devolucoes_final_transi')){const convert=v=>v==null?null:v/1000;r={...r,unidade:'R$/Ton',media_diaria:convert(r.media_diaria),total:convert(r.total),dailyValues:Object.fromEntries(Object.entries(r.dailyValues).map(([k,v])=>[k,convert(v)])),valores:Object.fromEntries(Object.entries(r.valores).map(([k,v])=>[k,convert(v)]))};}if(r)data.linhas.push({...r,codigo:id,rotulo:r.descricao,media:r.media_diaria,highlight:['frete_racao','custo_frete_por_tonelada','movimento_racao','valor_nf_remessas_transferencias_devolucoes_final_transi'].some(k=>id.endsWith(':'+k)),separator:id.endsWith(':frete_racao')});}}
   if(!sections.length||sections.includes('estoque'))data.linhas.push({section:'Estoque de Ração'},...stockProducts.map(([codigo,descricao])=>({codigo,descricao,estoque:true,unidade:'Ton',valores:{},media:null,total:null})),{codigo:'total',descricao:'Total',estoque:true,unidade:'Ton',valores:{},media:null,total:null});
   for(const g of data.opcoes.grupo)if(g.value==='producao_produto')g.label='Produção de Ração';
   data.opcoes.grupo.push({value:'transporte',label:'Transporte de Ração'},{value:'estoque',label:'Estoque de Ração'});if(id!==generation||token!==getPortalToken())return;
   available={...data.opcoes,mes:data.opcoes.mes.map(v=>({value:String(v),label:new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(2024,v-1,1))})),dia:data.opcoes.dia.map(v=>({value:String(v),label:String(v).padStart(2,'0')}))};
   if(defaults){controller.clear();for(const k of ['ano','mes'])if(data.filtros_padrao[k])controller.getState(fields.find(f=>f.apiKey===k)).selected=new Set([String(data.filtros_padrao[k])]);}
   await controller.loadOptions({preserve:true});if(id!==generation)return;
   const normalized=Object.fromEntries(Object.entries(controller.values()).map(([k,v])=>[k,Array.isArray(v)?v.join(','):v]));
   if(!defaults&&JSON.stringify(normalized)!==JSON.stringify(filters)){void load();return;}render(data);void loadStops(data,id,token);
   scroll.scrollLeft=scroll.scrollWidth;requestAnimationFrame(()=>{if(id===generation)scroll.scrollLeft=scroll.scrollWidth;});document.fonts?.ready.then(()=>{if(id===generation)scroll.scrollLeft=scroll.scrollWidth;});
   const stockParams=defaults?{agrupamento:period,ano:data.filtros_padrao.ano,mes:data.filtros_padrao.mes}:{...filters,grupo:undefined,agrupamento:period};
   void loadStock(stockParams,id,token);
   if(transportUnavailable)status('Produção consultada. Transporte de Ração indisponível: a nova consulta da API falhou ou ainda não está instalada. Nenhum valor de Transporte foi preenchido. Clique em Atualizar para tentar novamente.',true);
  }catch(error){if(id===generation){document.querySelector('.diario-table-card tbody').replaceChildren();E('diarioUpdated').textContent='—';status(error.name==='AbortError'?'A consulta demorou demais. Clique em Atualizar.':error.message||'Não foi possível consultar o Diário.',true);}}
  finally{clearTimeout(timer);if(id===generation){document.querySelector('.diario-table-card').setAttribute('aria-busy','false');window.DiarioGraficos?.finish();}}
 }
 E('limparDiarioFiltros').onclick=()=>{inheritedRange=null;controller.clear();void load(true);};E('diarioAtualizar').onclick=()=>load();
 document.querySelectorAll('[data-period]').forEach(button=>button.onclick=()=>{period=button.dataset.period;document.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));void load();});
 document.querySelectorAll('[data-diario-view]').forEach(button=>button.onclick=()=>{if(button.dataset.diarioView===view)return;view=button.dataset.diarioView;if(view==='alcance')alcanceSort={column:1,direction:1};document.querySelectorAll('[data-diario-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));controller.getState(fields.find(f=>f.apiKey==='grupo')).selected.clear();scroll.querySelector('tbody').replaceChildren();void load();});void load(!inheritedRange);
})();
