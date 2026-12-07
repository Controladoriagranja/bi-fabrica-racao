/* Agrupamento local exclusivo de Gastos Operacionais; valores em centavos. */
window.ExpenseDrilldown=(()=>{
 'use strict';
 const description=value=>String(value??'').trim()||'—';
 function add(target,row){
  for(const [period,value]of Object.entries(row.values)){
   target.values[period]=(target.values[period]??0)+value;
   if(!Number.isSafeInteger(target.values[period]))throw Error('Valor acima do limite de conferência.');
  }
  target.total+=row.total;
  if(!Number.isSafeInteger(target.total))throw Error('Valor acima do limite de conferência.');
 }
 const group=label=>({identity:label,description:label,values:{},total:0,sources:[],analytics:new Map()});
 function build(records,checks){
  const accounts=new Map(),months=new Set(checks.map(ExpenseMonthly.month));
  for(const record of records){
   const period=ExpenseMonthly.month(record),cents=Math.round(Number(record.valor)*100);
   if(record.valor==null||!Number.isSafeInteger(cents))throw Error('Valor inválido no lançamento de gastos.');
   months.add(period);
   const row={...record,values:{[period]:cents},total:cents};
   const name=description(row.conta),analytic=description(row.analitico);
   if(!accounts.has(name))accounts.set(name,group(name));
   const account=accounts.get(name);add(account,row);account.sources.push(row);
   if(!account.analytics.has(analytic))account.analytics.set(analytic,group(analytic));
   const item=account.analytics.get(analytic);add(item,row);item.sources.push(row);
  }
  const periods=[...months].sort();
  const total=totals([...accounts.values()],periods);
  // A mesma produção em kg já usada pela conferência do topo, uma vez por fábrica/mês.
  const bases=new Map(checks.map(row=>[JSON.stringify([row.empresa_codigo??'',String(row.planta_codigo),ExpenseMonthly.month(row)]),row.producao_kg]));
  let kg=bases.size?0:null;
  for(const value of bases.values()){
   if(value==null||!Number.isFinite(Number(value))||Number(value)<0){kg=null;break;}
   kg+=Number(value);
  }
  if(!kg||!Number.isFinite(kg))kg=null;
  return {accounts,periods,total,kg};
 }
 function totals(rows,periods){
  const result={values:Object.fromEntries(periods.map(p=>[p,null])),total:0};
  for(const row of rows)add(result,row);
  if(!rows.length)result.total=null;
  return result;
 }
 function metrics(row,total,kg){return {
  percentage:row.total==null||!total?null:row.total/total*100,
  cost:row.total==null||!kg?null:row.total/100/kg
 };}
 function matches(row,search){
  if(!search)return true;
  return [row.description,...row.sources.flatMap(source=>[
   source.unidade_codigo,source.unidade,source.conta_codigo,source.conta,
   source.analitico_codigo,source.analitico,source.centro_custo_codigo,source.centro_custo,
   ...Object.values(source.values).map(value=>value/100)
  ])].join(' ').toLocaleLowerCase('pt-BR').includes(search);
 }
 return Object.freeze({build,totals,metrics,matches});
})();
