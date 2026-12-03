/* Produção de Ração: cálculos SQL, transporte autenticado existente. */
(() => {
 'use strict';
 const E=id=>document.getElementById(id),fields=[['Grupo','grupo'],['Ano','ano'],['Mes','mes'],['Dia','dia']].map(([s,apiKey])=>({id:'diario'+s,apiKey,multi:true,search:true}));
 const transport=['numero_viagens','distancia_ida_volta','distancia_media_ida_volta','movimento_racao','toneladas_media_viagens','ocupacao_carga','frete_racao','custo_frete_por_tonelada','valor_nf_remessas_transferencias_devolucoes_final_transi'];
 const transportIds=transport.map(k=>k==='movimento_racao'?'calculado:balanca:movimento_racao':'indicador:transporte:'+k);
 let period='dia',available={},generation=0,pending,resetDefault=false;
 const labels={dia:'Dia',semana:'Semana',mes:'Mês'},number=v=>v==null?'—':new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(v);
 const node=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 class DiarioFilters extends FilterController {normalizeOptions(_field,items){return items;}clearMobileFilters(){this.clear();resetDefault=true;}}
 const scroll=document.querySelector('.diario-table-scroll');
 const sizeSections=()=>scroll.style.setProperty('--diario-visible-width',scroll.clientWidth+'px');
 if(window.ResizeObserver)new ResizeObserver(sizeSections).observe(scroll);else window.addEventListener('resize',sizeSections);sizeSections();
 const controller=new DiarioFilters({fields,includeDependentRefresh:false,optionsProvider:async()=>available,onChange:()=>load()});controller.register();
 function status(message,error=false){const el=E('diarioStatus');el.textContent=message;el.classList.toggle('diario-sr-only',!error);el.setAttribute('role',error?'alert':'status');}
 function label(value){const [y,m,d]=value.split('-');if(period==='mes')return `${m}/${y}`;if(period==='dia')return `${d}/${m}/${y}`;const dt=new Date(Date.UTC(+y,+m-1,+d));dt.setUTCDate(dt.getUTCDate()+3);const start=new Date(Date.UTC(dt.getUTCFullYear(),0,1));return `Semana ${Math.ceil((((dt-start)/86400000)+1)/7)} · ${dt.getUTCFullYear()}`;}
 function render(data){
  if(data.contrato!=='diario-fabrica-v1'||!Array.isArray(data.periodos)||!Array.isArray(data.linhas))throw Error('Resposta incompatível com o Diário.');
  const table=document.querySelector('.diario-table-card table'),head=document.createElement('tr');
  for(const title of ['Indicador','Unidade',...(data.periodos.length?data.periodos.map(label):[labels[period]]),'Média','Total']){const th=node('th',title);th.scope='col';head.append(th);}table.tHead.replaceChildren(head);const body=table.tBodies[0];body.replaceChildren();
  for(const item of data.linhas){if(item.section){const section=document.createElement('tr');section.className='diario-section';const heading=document.createElement('th');heading.colSpan=head.children.length;heading.scope='rowgroup';heading.append(node('span',item.section));section.append(heading);body.append(section);continue;}const row=document.createElement('tr');if(item.codigo==='total')row.className='diario-total';const th=node('th',item.codigo==='total'?'Total':item.rotulo||`${item.codigo} — ${item.descricao}`);th.scope='row';row.append(th,node('td',item.unidade));for(const p of data.periodos.length?data.periodos:[null])row.append(node('td',p?number(item.valores[p]):'—'));const avg=node('td',number(item.media));avg.title=`Média diária: ${item.dias_com_valor} dias com valor. Vazios excluídos; zeros incluídos.`;row.append(avg,node('td',number(item.total)));body.append(row);}
  table.style.minWidth=`calc(var(--indicator-width) + var(--unit-width) + 2 * var(--summary-width) + ${Math.max(160,data.periodos.length*120)}px)`;
  E('diarioTableTitle').textContent='Diário da Fábrica · '+labels[period].toLowerCase();E('diarioUpdated').textContent=data.ultima_importacao?new Date(data.ultima_importacao).toLocaleString('pt-BR'):'—';status(data.periodos.length?'Dados atualizados. Unidades indicadas por linha.':'Nenhum dado no período selecionado.',!data.periodos.length);
 }
 async function load(defaults=false){
  defaults=defaults||resetDefault;resetDefault=false;
  const id=++generation;pending?.abort();pending=new AbortController();const request=pending,timer=setTimeout(()=>request.abort(),25000),token=getPortalToken();document.querySelector('.diario-table-card').setAttribute('aria-busy','true');
  try{
   const filters=Object.fromEntries(Object.entries(controller.values()).map(([k,v])=>[k,Array.isArray(v)?v.join(','):v]));
   const params=defaults?{padrao:true,agrupamento:period}:{...filters,grupo:undefined,agrupamento:period};
   const [mainResult,transportResult]=await Promise.allSettled([apiGet('/api/portal/fabrica_racao/diario',params,{signal:request.signal}),apiGet('/api/portal/fabrica_racao/diario',{...params,linhas:transportIds.join(',')},{signal:request.signal})]);
   if(id!==generation||token!==getPortalToken())return;
   if(mainResult.status!=='fulfilled')throw mainResult.reason;
   const data=mainResult.value;
   let extra=transportResult.status==='fulfilled'?transportResult.value:null;
   const transportUnavailable=!extra||extra.contrato!=='diario-fabrica-series-v1'||!Array.isArray(extra.linhas)||!Array.isArray(extra.periodos);
   if(transportUnavailable)extra={periodos:[],linhas:[]};
   data.periodos=[...new Set([...data.periodos,...extra.periodos])].sort();
   const sections=controller.values().grupo||[];
   const production=data.linhas;data.linhas=[];
   if(!sections.length||sections.includes('producao_produto'))data.linhas.push({section:'Produção de Ração'},...production);
   if(!sections.length||sections.includes('transporte')){data.linhas.push({section:'Transporte de Ração'});for(const id of transportIds){const r=extra.linhas.find(x=>x.id===id);if(r)data.linhas.push({...r,codigo:id,rotulo:r.descricao,media:r.media_diaria});}}
   for(const g of data.opcoes.grupo)if(g.value==='producao_produto')g.label='Produção de Ração';
   data.opcoes.grupo.push({value:'transporte',label:'Transporte de Ração'});if(id!==generation||token!==getPortalToken())return;
   available={...data.opcoes,mes:data.opcoes.mes.map(v=>({value:String(v),label:new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(2024,v-1,1))})),dia:data.opcoes.dia.map(v=>({value:String(v),label:String(v).padStart(2,'0')}))};
   if(defaults){controller.clear();for(const k of ['ano','mes'])if(data.filtros_padrao[k])controller.getState(fields.find(f=>f.apiKey===k)).selected=new Set([String(data.filtros_padrao[k])]);}
   await controller.loadOptions({preserve:true});if(id!==generation)return;
   const normalized=Object.fromEntries(Object.entries(controller.values()).map(([k,v])=>[k,Array.isArray(v)?v.join(','):v]));
   if(!defaults&&JSON.stringify(normalized)!==JSON.stringify(filters)){void load();return;}render(data);
   if(transportUnavailable)status('Produção consultada. Transporte de Ração indisponível: a nova consulta da API falhou ou ainda não está instalada. Nenhum valor de Transporte foi preenchido. Clique em Atualizar para tentar novamente.',true);
  }catch(error){if(id===generation){document.querySelector('.diario-table-card tbody').replaceChildren();E('diarioUpdated').textContent='—';status(error.name==='AbortError'?'A consulta demorou demais. Clique em Atualizar.':error.message||'Não foi possível consultar o Diário.',true);}}
  finally{clearTimeout(timer);if(id===generation)document.querySelector('.diario-table-card').setAttribute('aria-busy','false');}
 }
 E('limparDiarioFiltros').onclick=()=>{controller.clear();void load(true);};E('diarioAtualizar').onclick=()=>load();
 document.querySelectorAll('[data-period]').forEach(button=>button.onclick=()=>{period=button.dataset.period;document.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));void load();});void load(true);
})();
