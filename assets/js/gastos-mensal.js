/* Consolida a mesma conta ou material por mês, usando centavos para preservar os totais. */
"use strict";
window.ExpenseMonthly=(()=>{
 const dimensions=[['empresa_codigo','empresa'],['unidade_codigo','unidade'],['planta_codigo','planta'],['plano_codigo','plano'],['conta_codigo','conta'],['analitico_codigo','analitico'],['centro_custo_codigo','centro_custo']];
 const month=r=>String(r.ano).padStart(4,'0')+'-'+String(r.mes).padStart(2,'0');
 function pivot(records,identity=dimensions){
  const groups=new Map(),periods=new Set();
  for(const r of records){
   const period=month(r);periods.add(period);
   const key=JSON.stringify(identity.map(([code,name])=>r[code]!=null&&String(r[code])!==''?['codigo',String(r[code])]:['nome',r[name]??null]));
   let row=groups.get(key);
   if(!row){row={...r,identity:key,values:{},total:0,latest:period};groups.set(key,row);}
   if(period>row.latest){for(const [code,name]of identity){row[code]=r[code];row[name]=r[name];}row.latest=period;}
   const cents=Math.round(Number(r.valor)*100);
   if(r.valor==null||!Number.isSafeInteger(cents))throw Error('Valor inválido no lançamento de gastos.');
   row.values[period]=(row.values[period]??0)+cents;row.total+=cents;
   if(!Number.isSafeInteger(row.values[period])||!Number.isSafeInteger(row.total))throw Error('Valor acima do limite de conferência.');
  }
  return {rows:[...groups.values()],periods:[...periods].sort()};
 }
 return {pivot,month};
})();
