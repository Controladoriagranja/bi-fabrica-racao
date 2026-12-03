/* Esboço sem API: somente filtros e agrupamento visual da tabela vazia. */
(() => {
  'use strict';
  const E=id=>document.getElementById(id);
  const fields=[['Grupo','grupo'],['Ano','ano'],['Mes','mes'],['Dia','dia'],['Unidade','unidade']].map(([suffix,apiKey])=>({id:'diario'+suffix,apiKey,multi:true,search:true}));
  const months=Array.from({length:12},(_,i)=>({value:String(i+1),label:new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(2024,i,1))}));
  const year=new Date().getFullYear();
  function options(current={}){
    const years=current.ano||[],selectedMonths=current.mes||[];
    const maxDay=selectedMonths.length?Math.max(...selectedMonths.map(m=>Math.max(...(years.length?years:[year]).map(y=>new Date(Number(y),Number(m),0).getDate())))):31;
    // Calendário apenas. Grupos e unidades aguardam os cadastros reais da integração.
    return {grupo:[],unidade:[],ano:Array.from({length:11},(_,i)=>({value:String(year-5+i),label:String(year-5+i)})),mes:months,dia:Array.from({length:maxDay},(_,i)=>({value:String(i+1),label:String(i+1).padStart(2,'0')}))};
  }
  class DiarioFilters extends FilterController { normalizeOptions(_field,items){return items;} }
  const controller=new DiarioFilters({fields,optionsProvider:async current=>options(current),onChange:()=>updateStatus()});
  controller.register();void controller.loadOptions({preserve:false});
  let period='dia';
  function updateStatus(){E('diarioStatus').textContent='Filtros atualizados. Tabela por '+({dia:'dia',semana:'semana',mes:'mês'}[period])+', sem dados vinculados.';}
  E('limparDiarioFiltros').onclick=()=>{controller.clear();void controller.loadOptions({preserve:false});updateStatus();};
  E('diarioAtualizar').onclick=()=>{void controller.loadOptions({preserve:true});updateStatus();};
  document.querySelectorAll('[data-period]').forEach(button=>button.onclick=()=>{
    period=button.dataset.period;
    document.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    E('diarioTableTitle').textContent={dia:'Indicadores por dia',semana:'Indicadores por semana',mes:'Indicadores por mês'}[period];
    E('diarioPeriodHeading').textContent={dia:'Dia',semana:'Semana',mes:'Mês'}[period];
    updateStatus();
  });
})();
