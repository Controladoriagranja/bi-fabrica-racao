/* Dados oficiais, conferência separada do total rateado no Custo Produção. */
(()=>{'use strict';
const E=id=>document.getElementById(id),query=new URLSearchParams(location.search),months=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const fields=[['ano','Ano'],['mes','Mês'],['planta_codigo','Fábrica']].map(([apiKey,label])=>({id:'expense_'+apiKey,apiKey,label,multi:true,search:true}));
const columns=[['unidade','Origem'],['conta_codigo','Conta'],['conta','Descrição da conta'],['analitico_codigo','Analítico'],['analitico','Descrição do analítico'],['centro_custo_codigo','Centro de custo'],['centro_custo','Descrição do centro de custo']];
let rows=[],checks=[],sort='valor',direction=-1,controller,version=0;
const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;},num=(v,d=2)=>v==null?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}),money=v=>v==null?'—':'R$ '+num(v),period=r=>String(r.mes).padStart(2,'0')+'/'+r.ano;
for(const f of fields){const host=text('div','','filter-field');host.append(text('span',f.label));const control=text('div','','checkbox-multiselect');control.id=f.id;host.append(control);E('costFilters').append(host);}
class ExpenseFilters extends FilterController{normalizeOptions(f,items){return items;}summary(s){return s.options.length&&s.selected.size===s.options.length?'Todos':!s.selected.size?'Nenhum':super.summary(s);}values(){const out=super.values();for(const f of fields){const s=this.getState(f);if(s.options.length&&!s.selected.size)out[f.apiKey]=['__nenhum__'];}return out;}}
const filters=new ExpenseFilters({fields,includeDependentRefresh:false,onChange:render});
function options(initial){for(const f of fields){const state=filters.getState(f),old=[...state.selected],all=state.selected.size===state.options.length,map=new Map();for(const r of checks)map.set(String(r[f.apiKey]),f.apiKey==='mes'?months[Number(r.mes)-1]:f.apiKey==='planta_codigo'?r.planta:String(r.ano));
if(query.has(f.apiKey)&&!map.has(query.get(f.apiKey)))map.set(query.get(f.apiKey),f.apiKey==='mes'?months[Number(query.get(f.apiKey))-1]:f.apiKey==='planta_codigo'?(query.get(f.apiKey)==='5'?'Fabrica Racao Salome':'Fabrica Racao Igaratinga'):query.get(f.apiKey));
const list=[...map].map(([value,label])=>({value,label})).sort((a,b)=>f.apiKey==='mes'||f.apiKey==='ano'?Number(a.value)-Number(b.value):a.label.localeCompare(b.label,'pt-BR',{numeric:true}));filters.renderMultiOptions(f,list,initial&&query.has(f.apiKey)?[query.get(f.apiKey)]:!initial&&!all?old:list.map(x=>x.value));}}
function render(){
 const selected=filters.values(),matches=r=>fields.every(f=>!selected[f.apiKey]?.length||selected[f.apiKey].includes(String(r[f.apiKey]))),search=E('materialSearch').value.trim().toLocaleLowerCase('pt-BR');
 const selectedChecks=checks.filter(matches).sort((a,b)=>a.ano-b.ano||a.mes-b.mes||String(a.planta_codigo).localeCompare(String(b.planta_codigo)));
 const details=rows.filter(r=>r.quadro==='analitico'&&r.tipo_linha==='detalhe'&&matches(r));
 const pivot=ExpenseMonthly.pivot(details),periods=[...new Set([...selectedChecks.map(ExpenseMonthly.month),...pivot.periods])].sort();
 const label=p=>p.slice(5)+'/'+p.slice(0,4),monthly=periods.map(p=>['month:'+p,label(p)+' (R$)',2]);
 const tableColumns=[...columns,...monthly,...(periods.length>1?[['total','Total (R$)',2]]:[])];
 if(!tableColumns.some(([k])=>k===sort))sort=periods.length>1?'total':monthly[0]?.[0]||'conta_codigo';
 const amount=(r,key)=>key==='total'?r.total:key.startsWith('month:')?r.values[key.slice(6)]:null;
 const numeric=key=>key==='total'||key.startsWith('month:');
 const grouped=pivot.rows.filter(r=>!search||[...columns.map(([k])=>r[k]??''),...Object.values(r.values).map(v=>v/100)].join(' ').toLocaleLowerCase('pt-BR').includes(search));
 grouped.sort((a,b)=>{const x=numeric(sort)?amount(a,sort):a[sort],y=numeric(sort)?amount(b,sort):b[sort];if(x==null)return y==null?0:1;if(y==null)return -1;const comparison=numeric(sort)?x-y:String(x).localeCompare(String(y),'pt-BR',{numeric:true});return direction*comparison||a.identity.localeCompare(b.identity);});
 E('materialHeaders').replaceChildren();for(const [key,title]of tableColumns){const th=text('th','');th.scope='col';th.setAttribute('aria-sort',sort===key?(direction===1?'ascending':'descending'):'none');const button=text('button',title+' '+(sort===key?(direction===1?'↑':'↓'):'↕'));button.type='button';button.onclick=()=>{direction=sort===key?-direction:numeric(key)?-1:1;sort=key;render();};th.append(button);E('materialHeaders').append(th);}
 const table=E('materialRows').closest('table');table.classList.toggle('expense-monthly',periods.length>1);table.style.minWidth=(900+Math.max(1,periods.length)*135+(periods.length>1?135:0))+'px';
 const body=E('materialRows');body.replaceChildren();const multiplePlants=new Set(selectedChecks.map(r=>r.planta_codigo)).size>1;
 for(const r of grouped){const tr=document.createElement('tr');tr.dataset.identity=r.identity;for(const [key]of tableColumns){const value=numeric(key)?amount(r,key):null;const td=text('td',numeric(key)?value==null?'—':num(value/100):key==='unidade'?r.unidade_codigo+' - '+r.unidade:r[key]||'—');if(key==='unidade'&&multiplePlants)td.append(text('small',' · '+r.planta));if(key.startsWith('month:')){td.dataset.month=key.slice(6);td.dataset.cents=value==null?'':String(value);}tr.append(td);}body.append(tr);}
 if(!grouped.length){const tr=text('tr',''),td=text('td','Nenhum lançamento disponível para os filtros selecionados.');td.colSpan=tableColumns.length;tr.append(td);body.append(tr);}
 const byPlant=new Map();for(const r of selectedChecks){const id=String(r.planta_codigo);if(!byPlant.has(id))byPlant.set(id,[]);byPlant.get(id).push(r);}
 const footer=E('materialTotals');footer.replaceChildren();footer.classList.toggle('single-total',byPlant.size===1);E('freightCheck').replaceChildren();
 for(const list of byPlant.values()){
  const tr=text('tr','','total'),title=text('td','Total dos lançamentos · '+list[0].planta);title.colSpan=columns.length;tr.append(title);let total=0;
  for(const p of periods){const r=list.find(r=>ExpenseMonthly.month(r)===p),cents=r?.soma_detalhes==null?null:Math.round(Number(r.soma_detalhes)*100);tr.append(text('td',cents==null?'—':num(cents/100)));total+=cents??0;}
  if(periods.length>1)tr.append(text('td',num(total/100)));footer.append(tr);
  const card=text('section','','card freight-check');card.append(text('h3',list[0].planta+(list.length===1?' · '+period(list[0]):' · Conferência mensal')));
  if(list.length===1){const r=list[0];card.append(text('p','Soma dos lançamentos: '+money(r.soma_detalhes)),text('p','Resumo por destino: '+money(r.total_destino)),text('p','Gastos Operacionais no Custo Produção: '+money(r.total_custo_producao)));
   if(r.diferenca_detalhes!=null&&Math.round(Number(r.diferenca_detalhes)*100)!==0)card.append(text('p','Diferença entre detalhes e resumo: '+money(r.diferenca_detalhes),'difference'));
   card.append(text('p',r.total_custo_producao==null?'Custo Produção ainda não disponível para comparar.':Math.round(Number(r.diferenca_custo)*100)===0?'Conferido: resumo e Custo Produção com o mesmo valor.':'Diferença entre relatórios: '+money(r.diferenca_custo)+' (resumo − Custo Produção).',r.total_custo_producao!=null&&Math.round(Number(r.diferenca_custo)*100)===0?'matched':'difference'));
   card.append(text('p','Custo/kg exibido: '+money(r.total_custo_producao)+' ÷ '+num(r.producao_kg,0)+' kg = '+(r.gastos_operacionais_kg==null?'—':money(r.gastos_operacionais_kg))+'/kg.','freight-formula'));
  }else{
   const scroll=text('div','','expense-check-scroll'),summaryTable=text('table','','expense-check-table'),head=text('thead',''),header=text('tr','');for(const h of ['Mês','Lançamentos (R$)','Resumo destino (R$)','Custo Produção (R$)','Diferença (R$)'])header.append(text('th',h));head.append(header);summaryTable.append(head);const summaryBody=text('tbody','');
   for(const r of list){const row=text('tr','');for(const v of [period(r),num(r.soma_detalhes),num(r.total_destino),num(r.total_custo_producao),num(r.diferenca_custo)])row.append(text('td',v));if(r.diferenca_custo!=null&&Math.round(Number(r.diferenca_custo)*100)!==0)row.lastChild.classList.add('difference');summaryBody.append(row);}summaryTable.append(summaryBody);scroll.append(summaryTable);card.append(scroll,text('p','Diferença = resumo por destino − Custo Produção.','freight-formula'));
  }
  E('freightCheck').append(card);
 }
 E('materialTitle').textContent=selectedChecks.length===1?'Gastos Operacionais · '+selectedChecks[0].planta+' · '+period(selectedChecks[0]):'Gastos Operacionais · Valores por mês';
 E('materialCount').textContent=grouped.length+' conta(s)/analítico(s)/centro(s) de custo · '+periods.length+' mês(es). Uma linha por combinação; — indica ausência de lançamento.'+(search?' A pesquisa filtra as linhas; a conferência mantém os totais completos.':'');
 E('costStatus').textContent='CS_RATFAB · Gerencial · Valores mensais em colunas · '+selectedChecks.length+' período(s) de fábrica no recorte.';
}
async function read(table,signal){
 const endpoint='/api/portal/fabrica_racao/dados/'+table;
 const first=await apiGet(endpoint,{pagina:1,tamanho:500},{signal});
 const valid=(p,page)=>p.esquema==='fabrica_racao'&&p.tabela===table&&Array.isArray(p.dados)&&p.pagina===page&&Number.isSafeInteger(p.total)&&p.total<=100000&&p.tamanho===500&&p.total_paginas===Math.ceil(p.total/500);
 if(!valid(first,1))throw Error('Resposta incompatível da consulta de gastos operacionais.');
 const result=[],ids=new Set();
 const append=(p,page)=>{if(!valid(p,page)||p.total!==first.total||p.total_paginas!==first.total_paginas)throw Error('A base mudou durante a consulta. Atualize novamente.');for(const r of p.dados){if(!r.chave_hash||ids.has(r.chave_hash))throw Error('Registro duplicado na consulta.');ids.add(r.chave_hash);result.push(r);}};
 append(first,1);
 for(let start=2;start<=first.total_paginas;start+=3){const pages=Array.from({length:Math.min(3,first.total_paginas-start+1)},(_,i)=>start+i);const batch=await Promise.all(pages.map(pagina=>apiGet(endpoint,{pagina:pagina,tamanho:500},{signal})));batch.forEach((p,i)=>append(p,pages[i]));}
 if(result.length!==first.total)throw Error('Consulta incompleta. Atualize novamente.');return result;
}
async function load(initial=false){
 const id=++version;controller?.abort();controller=new AbortController();E('costReload').disabled=true;E('costStatus').textContent='Consultando composição dos gastos operacionais…';
 try{
  const [data,summary]=await Promise.all([read('gastos_detalhes',controller.signal),read('gastos_conferencia',controller.signal)]);if(id!==version)return;
  const identity=r=>JSON.stringify([String(r.planta_codigo),Number(r.ano),Number(r.mes)]),revisions=new Map(summary.map(r=>[identity(r),String(r.carga_id)]));
  if(data.some(r=>revisions.get(identity(r))!==String(r.carga_id)))throw Error('A base mudou durante a consulta. Atualize novamente.');
  rows=data;checks=summary;options(initial);render();const latest=checks.map(r=>r.importado_em).filter(Boolean).sort().at(-1);E('costUpdated').textContent=latest?formatarDataHoraBR(latest):'—';
 }catch(e){if(e.name!=='AbortError'&&id===version)E('costStatus').textContent=e.message;}
 finally{if(id===version)E('costReload').disabled=false;}
}
E('materialSearch').oninput=render;E('costReload').onclick=()=>load();E('costClear').onclick=()=>{for(const f of fields)query.delete(f.apiKey);E('materialSearch').value='';for(const f of fields)filters.getState(f).selected=new Set(filters.getState(f).options.map(o=>String(o.value)));options(false);render();};const back=new URL('custo-producao.html',location.href);for(const f of fields)if(query.has(f.apiKey))back.searchParams.set(f.apiKey,query.get(f.apiKey));E('materialsBack').href=back.href;load(true);
})();
