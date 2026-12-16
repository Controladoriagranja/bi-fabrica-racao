/* Um ponto por ingrediente e periodo. Valores reais sao preservados no tooltip. */
window.DosagemDispersao=(()=>{
 'use strict';
 function bucket(day,period){if(period==='dia')return day;if(period==='mes')return day.slice(0,7)+'-01';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);}
 function model(rows,period='dia',codes=[]){
  const selected=new Set(codes),groups=new Map(),periods=new Set();
  for(const r of rows){if(selected.size&&!selected.has(r.codigo_item))continue;const key=bucket(r.data,period);periods.add(key);const identity=JSON.stringify([key,r.codigo_item,r.ingrediente]);
   const g=groups.get(identity)||{period:key,code:r.codigo_item,name:r.codigo_item+' — '+r.ingrediente,valid:0,invalid:0,sum:0,absoluteSum:0,maximum:null,orders:0};
   g.valid+=r.stats.valid;g.invalid+=r.stats.invalid;g.sum+=r.stats.sum;g.absoluteSum+=r.stats.absoluteSum;g.orders+=r.ordens;if(r.stats.max!=null)g.maximum=Math.max(g.maximum??0,r.stats.max);groups.set(identity,g);
  }
  const eligible=[...groups.values()].filter(g=>g.valid>0),maximum=Math.max(1,...eligible.map(g=>g.valid));
  const points=eligible.map(g=>{const real=g.sum/g.valid,overflow=real>5?'above':real<-5?'below':null;return {...g,real,overflow,absoluteMean:g.absoluteSum/g.valid,value:[g.period,overflow?(real>0?6:-6):real],band:ProducaoFormulaData.classify(real).status,symbolSize:Math.max(8,26*Math.sqrt(g.valid/maximum))};});
  return {periods:[...periods].sort(),points,invalid:[...groups.values()].reduce((n,g)=>n+g.invalid,0)};
 }
 return Object.freeze({model,bucket});
})();
