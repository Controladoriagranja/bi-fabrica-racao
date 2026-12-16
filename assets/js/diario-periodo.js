/* Limite de calendario D-1 em Sao Paulo, aplicado antes de agrupar/exibir. */
window.DiarioPeriodo=(()=>{
 'use strict';
 function cutoff(now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  const day=new Date(Date.UTC(+parts.year,+parts.month-1,+parts.day));day.setUTCDate(day.getUTCDate()-1);return day.toISOString().slice(0,10);
 }
 function limit(data,end=cutoff(),start=null){
  const dates=data.periodos||[],removed=dates.some(day=>day>end||(start&&day<start));
  data.periodos=dates.filter(day=>day<=end&&(!start||day>=start));
  for(const row of data.linhas||[]){
   const entries=Object.entries(row.valores||{}),trimmed=entries.some(([day])=>day>end||(start&&day<start));
   row.valores=Object.fromEntries(entries.filter(([day])=>day<=end&&(!start||day>=start)));
   // A API fornece dias; preserva a mesma soma/media descritiva, antes do arredondamento.
   if((removed||trimmed)&&data.contrato!=='diario-estoque-v1'){
    const values=Object.values(row.valores).filter(v=>typeof v==='number'&&Number.isFinite(v)),sum=values.reduce((a,b)=>a+b,0),mean=values.length?sum/values.length:null;
    row.dias_com_valor=values.length;
    if('media' in row)row.media=mean;
    if('media_diaria' in row)row.media_diaria=mean;
    if('total' in row)row.total=row.regra_agregacao==='pendente'?null:values.length?sum:null;
   }
  }
  return data;
 }
 return Object.freeze({cutoff,limit});
})();
