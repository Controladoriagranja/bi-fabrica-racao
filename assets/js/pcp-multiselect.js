"use strict";
window.PcpMulti=(()=>{
 const values=v=>String(v??'').split(',').filter(Boolean);
 const includes=(v,item)=>!v||values(v).includes(String(item));
 function enhance(root,{emptyMeansAll=false}={}){root.querySelectorAll('select:not([data-pcp-multi])').forEach(select=>{
  if(select.type==='select-multiple'||select.closest('.hidden'))return;
  select.dataset.pcpMulti='true';const initial=select.value;select.multiple=true;
  const host=document.createElement('div');host.id=select.id+'Multi';host.className='checkbox-multiselect pcp-select-multi';select.after(host);select.hidden=true;
  const field={id:host.id,apiKey:select.id,multi:true,search:true};let selected=values(initial);
  const controller=new FilterController({fields:[field],includeDependentRefresh:false,onChange:()=>{
   selected=[...controller.getState(field).selected];if(emptyMeansAll){if(!selected.length)selected=['__none__'];else if(selected.length===[...select.options].filter(o=>o.value).length)selected=[];}if(emptyMeansAll)sync();for(const o of select.options)o.selected=selected.includes(o.value);
   select.dispatchEvent(new Event('change',{bubbles:true}));
  }});if(emptyMeansAll){const summary=controller.summary;controller.summary=function(state){if(selected.includes('__none__'))return 'Nenhum selecionado';return state.options.length>1&&state.selected.size===state.options.length?'Todos':summary.call(this,state);};}controller.register();
  function sync(){const options=[...select.options].filter(o=>o.value).map(o=>({value:o.value,label:o.textContent}));for(const o of select.options)o.selected=selected.includes(o.value);controller.renderMultiOptions(field,options,emptyMeansAll&&!selected.length?options.map(o=>o.value):selected.filter(v=>v!=='__none__'));const search=controller.getState(field).search;if(search?.value)search.dispatchEvent(new Event('input'));}
  Object.defineProperty(select,'value',{configurable:true,get:()=>selected.join(','),set:v=>{selected=values(v);sync();}});
  select.pcpMulti={controller,field,sync};new MutationObserver(sync).observe(select,{childList:true,subtree:true});sync();
 });}
 return {enhance,values,includes};
})();
