/* Evolucao dos indicadores do Diario: filtros sincronizados com o controlador do Diario. */
window.DiarioGraficos=(()=>{
 'use strict';
 const models=new WeakMap(),names={dia:'Dia',semana:'Semana',mes:'Mês'};
 const icon='<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 2v15h15M5 12l4-5 4 3 4-7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
 const number=value=>value==null?'—':Number(value).toLocaleString('pt-BR',{maximumFractionDigits:2});
 let dialog,chart,active,filters,observer,opener,bridge,locks=[];
 const fields=[['Grupo','grupo'],['Ano','ano'],['Mes','mes'],['Dia','dia']].map(([suffix,apiKey])=>({id:'diarioGrafico'+suffix,apiKey,multi:true,search:true}));
 function bucket(day,period){if(period==='dia')return day;if(period==='mes')return day.slice(0,7)+'-01';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);}
 function series(data,days,period){
  const grouped=new Map();
  for(const day of days){const key=bucket(day,period);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(data.daily?.[day]??null);}
  const periods=[...grouped.keys()].sort();
  const values=periods.map(key=>{const items=grouped.get(key),known=items.filter(v=>v!=null&&Number.isFinite(v));
   if(data.aggregation==='last')return items.at(-1);
   if(data.aggregation==='daily-only'&&period!=='dia')return null;
   if(data.aggregation==='complete-sum'&&known.length!==items.length)return null;
   return known.length?known.reduce((a,b)=>a+b,0):null;
  });return {periods,values};
 }
 function label(day,period){if(period==='dia')return day.split('-').reverse().join('/');if(period==='mes')return day.slice(0,7).split('-').reverse().join('/');const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+3);const start=new Date(Date.UTC(d.getUTCFullYear(),0,1));return 'Semana '+Math.ceil(((d-start)/86400000+1)/7)+' · '+d.getUTCFullYear();}
 const find=selector=>dialog.querySelector(selector);
 function draw(){
  if(!active||!dialog?.open)return;
  const data=active.data,days=data.days.filter(day=>fields.filter(field=>field.apiKey!=='grupo').every(field=>!filters.getState(field).selected.size||filters.getState(field).selected.has(field.apiKey==='ano'?day.slice(0,4):String(Number(day.slice(field.apiKey==='mes'?5:8,field.apiKey==='mes'?7:10))))));
  const result=series(data,days,active.period),style=getComputedStyle(document.body),color=name=>style.getPropertyValue(name).trim();
  const labels=result.periods.map(day=>label(day,active.period)),hasValues=result.values.some(v=>v!=null);
  find('.diario-chart-context').textContent=(data.view==='alcance'?'Alcance':'Produção')+' · '+names[active.period]+' · '+data.unit;
  find('.diario-chart-status').textContent=hasValues?days.length+' dias selecionados · Valores do mesmo recorte do Diário.':data.status||'Sem valores disponíveis para estes filtros.';
  find('.diario-chart-note').textContent=data.aggregation==='last'?'Estoque: último saldo selecionado de cada período, em Ton; saldos não são somados.':data.aggregation==='daily-only'?'Indicador disponível por dia; a consolidação semanal/mensal segue indefinida, como na tabela.':data.aggregation==='complete-sum'?'Paradas em minutos. Após consulta bem-sucedida, dias sem registro são considerados zero.':'Semana e mês somam os valores diários, conforme a tabela. Ausências não são substituídas por zero.';
  if(!chart)chart=echarts.init(find('.diario-chart-host'),null,{renderer:'svg'});
  const visible=Math.max(2,Math.floor(find('.diario-chart-host').clientWidth/115)),line=color('--primary'),font=style.fontFamily;
  chart.setOption({animation:false,textStyle:{fontFamily:font},grid:{left:85,right:60,top:35,bottom:70},
   tooltip:{trigger:'axis',renderMode:'richText',confine:true,backgroundColor:color('--card'),borderColor:color('--border'),textStyle:{color:color('--foreground')},formatter:items=>items.length?items[0].axisValue+'\n'+number(items[0].value)+' '+data.unit:''},
   xAxis:{type:'category',data:labels,axisLabel:{color:color('--foreground'),hideOverlap:true,fontSize:11},axisLine:{lineStyle:{color:color('--border')}}},
   yAxis:{type:'value',name:data.unit,nameTextStyle:{color:color('--muted-foreground')},min:value=>Math.min(0,value.min),max:value=>value.max+(value.max-value.min||Math.abs(value.max)||1)*.15,axisLabel:{color:color('--foreground'),formatter:number},splitLine:{lineStyle:{color:color('--border')}}},
   dataZoom:[{type:'slider',show:false,startValue:Math.max(0,labels.length-visible),endValue:Math.max(0,labels.length-1),maxValueSpan:visible-1,minValueSpan:0,bottom:8,height:18},{type:'inside',maxValueSpan:visible-1,minValueSpan:0,zoomOnMouseWheel:false,moveOnMouseWheel:false}],
   series:[{name:data.title,type:'line',data:result.values,connectNulls:false,symbol:'circle',symbolSize:6,lineStyle:{color:line,width:2},itemStyle:{color:line},label:{show:true,position:'top',color:color('--foreground'),fontSize:11,formatter:p=>number(p.value)},labelLayout:{hideOverlap:true}}]
  },true);window.ChartNativeScroll?.attach(chart);
  dialog.querySelectorAll('[data-chart-period]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.chartPeriod===active.period)));
 }
 function ensure(){
  if(dialog)return;
  dialog=node('dialog',null,'diario-chart-dialog');dialog.setAttribute('aria-labelledby','diarioChartTitle');
  dialog.innerHTML='<header class="diario-chart-header"><div><h2 id="diarioChartTitle"></h2><p class="diario-chart-context"></p></div><button type="button" class="button diario-chart-close">Fechar</button></header><div class="diario-chart-body"><div class="diario-chart-filters"><div><span>Grupo</span><div id="diarioGraficoGrupo" class="checkbox-multiselect"></div></div><div><span>Ano</span><div id="diarioGraficoAno" class="checkbox-multiselect"></div></div><div><span>Mês</span><div id="diarioGraficoMes" class="checkbox-multiselect"></div></div><div><span>Dia</span><div id="diarioGraficoDia" class="checkbox-multiselect"></div></div></div><div class="diario-chart-actions"><button type="button" class="button diario-chart-reset">Restaurar filtros do Diário</button><div class="diario-period" role="group" aria-label="Agrupar gráfico"><button type="button" data-chart-period="dia">Dia</button><button type="button" data-chart-period="semana">Semana</button><button type="button" data-chart-period="mes">Mês</button></div></div><p class="diario-chart-status" role="status"></p><div class="diario-chart-host" role="img"></div><p class="diario-chart-note"></p></div>';
  document.body.append(dialog);
  class ChartFilters extends FilterController{normalizeOptions(_field,items){return items;}}
  filters=new ChartFilters({fields,includeDependentRefresh:false,onChange:()=>bridge?.change(filters.values(),active.period)});
  find('.diario-chart-close').onclick=()=>dialog.close();find('.diario-chart-reset').textContent='Limpar filtros';find('.diario-chart-reset').onclick=()=>bridge?.clear();
  dialog.querySelectorAll('[data-chart-period]').forEach(button=>button.onclick=()=>{bridge?.change(filters.values(),button.dataset.chartPeriod);});
  dialog.addEventListener('close',()=>{filters.closeAll();chart?.dispose();chart=null;observer?.disconnect();active=null;locks.forEach(([el,value])=>el.style.overflow=value);locks=[];opener?.isConnected&&opener.focus({preventScroll:true});});
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  window.addEventListener('resize',()=>{if(dialog.open){chart?.resize();draw();}});
  document.addEventListener('dashboard:theme-changed',()=>{if(dialog.open)draw();});
 }
 function resetFilters(){
  if(!active)return;
  const state=bridge?.snapshot()||{filters:active.data.filters,period:active.data.period,options:{}};
  for(const field of fields){
   const options=(state.options[field.apiKey]||[]).map(item=>typeof item==='object'?{value:String(item.value),label:String(item.label)}:{value:String(item),label:String(item)});
   filters.renderMultiOptions(field,options,state.filters[field.apiKey]||[]);
  }
  active.period=state.period;draw();
 }
 function open(row,source){
  ensure();if(!models.has(row))return;
  opener=source;active={row,data:models.get(row),period:models.get(row).period};
  find('#diarioChartTitle').textContent=active.data.title;find('.diario-chart-host').setAttribute('aria-label','Evolução de '+active.data.title);
  resetFilters();
  if(!dialog.open){locks=[document.documentElement,document.body].map(el=>[el,el.style.overflow]);locks.forEach(([el])=>el.style.overflow='hidden');dialog.showModal();}
  draw();find('.diario-chart-close').focus();
  if(window.ResizeObserver){observer=new ResizeObserver(()=>{if(dialog.open)chart?.resize();});observer.observe(find('.diario-chart-host'));}
 }
 function bind(row,data){
  models.set(row,{...models.get(row),...data});
  const th=row.querySelector('th[scope=row]');if(!th)return;
  if(!th.querySelector('.diario-chart-trigger')){const button=node('button',null,'diario-chart-trigger');button.type='button';button.innerHTML=icon;button.title='Ver evolução: '+data.title;button.setAttribute('aria-label',button.title);button.setAttribute('aria-haspopup','dialog');button.onclick=()=>open(row,button);th.prepend(button);row.classList.add('diario-chart-row');}
  if(active&&(active.row===row||active.data.key===data.key)){active.row=row;active.data=models.get(row);active.bound=true;opener=th.querySelector('.diario-chart-trigger');resetFilters();}
 }
 function loading(){if(active){active.bound=false;active.data={...active.data,daily:{},status:'Aplicando filtros…'};resetFilters();}}
 function finish(){if(active&&!active.bound){active.data={...active.data,days:[],daily:{},status:'Indicador sem dados ou indisponível para os filtros selecionados.'};resetFilters();}}
 return Object.freeze({configure:config=>{bridge=config;},loading,finish,bind,series,close:()=>{if(dialog?.open)dialog.close();}});
})();
