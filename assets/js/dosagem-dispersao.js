/* Cada ponto e uma ocorrencia original. Semana/mes so mudam a coordenada X. */
window.DosagemDispersao=(()=>{
 'use strict';
 const cache=new WeakMap();
 function bucket(day,period){if(period==='dia')return day;if(period==='mes')return day.slice(0,7)+'-01';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);}
 function model(source,period='dia',codes=[]){
  const key=JSON.stringify([period,[...codes].sort()]),saved=cache.get(source);if(saved?.has(key))return saved.get(key);
  const selected=new Set(codes),eligible=new Set(source.ingredients.map((i,n)=>!selected.size||selected.has(i[0])?n:-1)),orderPeriods=source.orders.map(o=>bucket(o[2],period)),periodsSet=new Set();let invalid=0,min=0,max=0;
  for(const p of source.points)if(eligible.has(p[1]))periodsSet.add(orderPeriods[p[0]]);
  const periods=[...periodsSet].sort(),indexes=new Map(periods.map((v,i)=>[v,i])),points=[],bands={within:[],acceptable:[],outside:[],alert:[]};
  for(const p of source.points){if(!eligible.has(p[1]))continue;if(p[3]===null){invalid++;continue;}const value=p[3],point=[indexes.get(orderPeriods[p[0]]),value,p[0],p[1],p[2]];points.push(point);bands[ProducaoFormulaData.classify(value).status].push(point);min=Math.min(min,value);max=Math.max(max,value);}
  const low=Math.min(-5,min),high=Math.max(5,max),pad=Math.max(.5,(high-low)*.08),result={periods,points,bands,invalid,min:low-pad,max:high+pad};
  const entry=saved||new Map();entry.set(key,result);while(entry.size>6)entry.delete(entry.keys().next().value);cache.set(source,entry);return result;
 }
 return Object.freeze({model,bucket});
})();
