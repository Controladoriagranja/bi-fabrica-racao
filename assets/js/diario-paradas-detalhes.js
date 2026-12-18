/* Detalhamento sob demanda; fontes e descricoes originais da Fabrica. */
window.DiarioParadasDetalhes=(()=>{
 'use strict';
 const table='paradas_producao_ocorrencias_atuais',number=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2}),date=v=>String(v).slice(0,10).split('-').reverse().join('/');
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;};
 let dialog,request,generation=0,opener,locks=[],rows=[],context,summarySort={column:1,direction:-1};
 function group(records,days){
  const wanted=new Set(days),groups=new Map(),seen=new Set();
  for(const r of records){if(String(r.empresa_codigo)!=='1'||String(r.unidade_codigo)!=='53'||!wanted.has(r.data_referencia))continue;
   const minutes=Number(r.minutos),key=String(r.carga_id)+':'+r.linha_origem;
   if(r.minutos==null||String(r.minutos).trim()===''||!Number.isFinite(minutes)||minutes<0||seen.has(key))throw Error('Ocorrências inválidas ou duplicadas.');seen.add(key);
   const description=r.descricao_original==null||!String(r.descricao_original).trim()?'Sem descrição':String(r.descricao_original);
   const item=groups.get(description)||{description,minutes:0,rows:[]};item.minutes+=minutes;item.rows.push(r);groups.set(description,item);
  }return [...groups.values()].sort((a,b)=>b.minutes-a.minutes||a.description.localeCompare(b.description,'pt-BR'));
 }
 function makeTable(head,values){const t=node('table'),thead=t.createTHead(),tr=thead.insertRow();for(const h of head){const th=node('th',h);th.scope='col';tr.append(th);}const body=t.createTBody();for(const value of values){const row=body.insertRow();for(const v of value)row.append(node('td',v??'—'));}return t;}
 function sortable(table,values,state){
  const body=table.tBodies[0],items=[...body.rows].filter(row=>!row.classList.contains('diario-stops-total')).map((row,i)=>({row,keys:values[i],index:i})),headers=[...table.tHead.rows[0].cells];
  function sort(){
   items.sort((a,b)=>{const x=a.keys[state.column],y=b.keys[state.column];if(x==null||y==null)return x==null?(y==null?a.index-b.index:1):-1;return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'pt-BR',{numeric:true,sensitivity:'base'}))*state.direction||a.index-b.index;});
   const total=body.querySelector('.diario-stops-total');for(const item of items)body.insertBefore(item.row,total);
   headers.forEach((th,i)=>{const selected=i===state.column;th.setAttribute('aria-sort',selected?(state.direction===1?'ascending':'descending'):'none');th.querySelector('span').textContent=selected?(state.direction===1?' ↑':' ↓'):' ↕';});
  }
  headers.forEach((th,i)=>{const text=th.textContent,button=node('button',text),arrow=node('span');button.type='button';button.className='diario-stops-sort';button.title='Ordenar por '+text;arrow.setAttribute('aria-hidden','true');button.append(arrow);button.onclick=()=>{state.direction=state.column===i?-state.direction:1;state.column=i;sort();};th.replaceChildren(button);});sort();
 }
 function hours(v){const m=Math.round(v);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
 function summary(){
  const total=rows.reduce((sum,r)=>sum+r.minutes,0),valid=context.expected!=null,percent=v=>valid&&total?number(100*v/total)+'%':valid&&total===0?'0%':'—';
  const t=makeTable(['Descrição','Tempo total (minutos)','Tempo total (horas)','%'],rows.map(r=>[r.description,number(r.minutes),hours(r.minutes),percent(r.minutes)]));
  rows.forEach((item,i)=>{const button=node('button',item.description);button.type='button';button.className='diario-stops-link';button.onclick=()=>detail(item);t.tBodies[0].rows[i].cells[0].replaceChildren(button);});
  t.classList.add('diario-stops-summary-table');
  const totalRow=t.tBodies[0].insertRow();totalRow.className='diario-stops-total';for(const v of ['TOTAL',number(valid?total:null),valid?hours(total):'—',valid?(total?'100%':'0%'):'—'])totalRow.append(node('td',v));
  sortable(t,rows.map(r=>[r.description,r.minutes,r.minutes,valid?r.minutes:null]),summarySort);
  dialog.querySelector('.diario-stops-table').replaceChildren(t);dialog.querySelector('.diario-stops-back').hidden=true;dialog.querySelector('.diario-stops-heading').textContent='Resumo por descrição';
 }
 function detail(item){
  const sorted=[...item.rows].sort((a,b)=>a.data_referencia.localeCompare(b.data_referencia)||String(a.hora_inicial).localeCompare(String(b.hora_inicial))||a.linha_origem-b.linha_origem);
  const t=makeTable(['Data','Célula','Descrição','Hora inicial','Hora final','Tempo (min)','Observação','Equipamento','Usuário'],sorted.map(r=>[date(r.data_referencia),r.celula_original||[r.celula_codigo,r.celula_descricao].filter(Boolean).join(' — '),r.descricao_original,r.hora_inicial,r.hora_final,number(r.minutos),r.observacao,r.equipamento_original,r.usuario_origem]));
  sortable(t,sorted.map(r=>[r.data_referencia,r.celula_original||[r.celula_codigo,r.celula_descricao].filter(Boolean).join(' — '),r.descricao_original,r.hora_inicial,r.hora_final,Number(r.minutos),r.observacao,r.equipamento_original,r.usuario_origem]),{column:0,direction:1});
  dialog.querySelector('.diario-stops-table').replaceChildren(t);dialog.querySelector('.diario-stops-back').hidden=false;dialog.querySelector('.diario-stops-heading').textContent='Detalhes das ocorrências — '+item.description;
 }
 function close(){if(dialog?.open)dialog.close();}
 function ensure(){if(dialog)return;dialog=node('dialog');dialog.className='diario-chart-dialog diario-stops-dialog';dialog.setAttribute('aria-labelledby','diarioStopsTitle');dialog.innerHTML='<header class="diario-chart-header"><div><h2 id="diarioStopsTitle">Paradas de produção</h2><p class="diario-stops-context"></p></div><div class="diario-stops-actions"><button type="button" class="button diario-stops-back" hidden>Voltar ao resumo</button><button type="button" class="button diario-stops-close">Fechar</button></div></header><div class="diario-chart-body"><p class="diario-stops-status" role="status"></p><h3 class="diario-stops-heading">Resumo por descrição</h3><div class="diario-stops-table" tabindex="0" role="region" aria-label="Detalhamento das paradas"></div></div>';
  document.body.append(dialog);dialog.querySelector('.diario-stops-close').onclick=close;dialog.querySelector('.diario-stops-back').onclick=summary;
  dialog.addEventListener('close',()=>{++generation;request?.abort();locks.forEach(([el,value])=>el.style.overflow=value);locks=[];opener?.isConnected&&opener.focus({preventScroll:true});});
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();});
 }
 async function open(selection,source){
  ensure();request?.abort();request=new AbortController();const current=request,id=++generation;opener=source;context={...selection,days:[...selection.days]};rows=[];summarySort={column:1,direction:-1};
  dialog.querySelector('.diario-stops-context').textContent='Fábrica de Ração · '+(context.label||context.days.map(date).join(', '));dialog.querySelector('.diario-stops-status').textContent='Carregando paradas…';dialog.querySelector('.diario-stops-table').replaceChildren();dialog.querySelector('.diario-stops-back').hidden=true;dialog.querySelector('.diario-stops-heading').textContent='Resumo por descrição';dialog.setAttribute('aria-busy','true');
  if(!dialog.open){locks=[document.documentElement,document.body].map(el=>[el,el.style.overflow]);locks.forEach(([el])=>el.style.overflow='hidden');dialog.showModal();}dialog.querySelector('.diario-stops-close').focus();
  const timer=setTimeout(()=>current.abort(),25000);
  try{const records=[];let pages=1,total;
   for(let page=1;page<=pages;page++){
    const data=await apiGet('/api/portal/fabrica_racao/dados/'+table,{pagina:page,tamanho:500},{signal:current.signal});if(id!==generation)return;
    if(data.esquema!=='fabrica_racao'||data.tabela!==table||!Array.isArray(data.dados)||data.pagina!==page||data.tamanho!==500||!Number.isSafeInteger(data.total)||data.total<0||data.total>50000||data.total_paginas!==Math.ceil(data.total/500))throw Error('Resposta de paradas incompatível.');
    if(page===1){total=data.total;pages=data.total_paginas;}if(total!==data.total||pages!==data.total_paginas||data.dados.length!==Math.min(500,total-(page-1)*500))throw Error('Consulta incompleta ou alterada.');records.push(...data.dados);
   }
   rows=group(records,context.days);const sum=rows.reduce((n,r)=>n+r.minutes,0),count=rows.reduce((n,r)=>n+r.rows.length,0);
   if(context.expected!=null&&Math.abs(sum-context.expected)>.00001)throw Error('O detalhamento não coincide com o total da tabela. Atualize o Diário para consultar a mesma carga.');
   summary();dialog.querySelector('.diario-stops-status').textContent=number(sum)+' min · '+number(count)+' ocorrências'+(context.expected==null?' · Cobertura parcial ou não confirmada; o total do período permanece indisponível.':count?'':' · Nenhuma ocorrência no período coberto.');
  }catch(error){if(id===generation){dialog.querySelector('.diario-stops-table').replaceChildren();dialog.querySelector('.diario-stops-status').textContent=error.name==='AbortError'?'Consulta cancelada ou expirada. Feche e tente novamente.':error.message||'Não foi possível carregar as paradas.';}}
  finally{clearTimeout(timer);if(id===generation)dialog.setAttribute('aria-busy','false');}
 }
 function bind(row,{days,period,result}){
  const heading=row.querySelector('th[scope=row]'),label=node('button','Paradas de produção');label.type='button';label.className='diario-stops-link';
  const range=days.length?date(days[0])+' a '+date(days.at(-1)):'Sem dias selecionados';
  label.onclick=()=>open({days,label:range,expected:result.total},label);for(const child of [...heading.childNodes])if(child.nodeType===3||child.classList?.contains('diario-stops-link'))child.remove();heading.append(label);
  if(result.total!=null){const total=node('button',DiarioPresentation.number(result.total));total.type='button';total.className='diario-stops-link';total.onclick=()=>open({days,label:range,expected:result.total},total);row.lastElementChild.replaceChildren(total);}
  for(const cell of row.querySelectorAll('[data-stops-period]')){const key=cell.dataset.stopsPeriod,selected=days.filter(day=>DiarioParadas.bucket(day,period)===key),value=result.values.get(key);if(!selected.length||value==null)continue;const button=node('button',DiarioPresentation.number(value));button.className='diario-stops-link';button.type='button';button.onclick=()=>open({days:selected,label:period==='dia'?date(key):period==='mes'?key.slice(0,7).split('-').reverse().join('/'):'Semana de '+date(key),expected:value},button);cell.replaceChildren(button);}
 }
 return Object.freeze({bind,close,group});
})();
