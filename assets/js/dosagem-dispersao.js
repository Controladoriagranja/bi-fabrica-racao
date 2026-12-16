/* Dispersao do desvio medio absoluto versus taxa fora da faixa por ingrediente. */
window.DosagemDispersao=(()=>{
 'use strict';
 function model(items){
  const eligible=items.filter(r=>r.stats?.valid>0&&Number.isFinite(r.stats.absoluteMean)&&r.stats.absoluteMean>=0&&Number.isFinite(r.stats.counts?.alert)&&r.stats.counts.alert>=0&&r.stats.counts.alert<=r.stats.valid);
  const maximum=Math.max(1,...eligible.map(r=>r.stats.valid));
  const points=eligible.map(r=>({name:r.codigo_item+' — '+r.ingrediente,value:[r.stats.absoluteMean,100*r.stats.counts.alert/r.stats.valid],band:ProducaoFormulaData.classify(r.stats.absoluteMean).status,deviation:r.stats.absoluteMean,occurrences:r.stats.valid,outside:r.stats.counts.alert,invalid:r.stats.invalid,orders:r.ordens,mean:r.stats.mean,maximum:r.stats.max,symbolSize:Math.max(8,30*Math.sqrt(r.stats.valid/maximum))}));
  if(points.length<2)return {points,regression:null};
  const n=points.length,mx=points.reduce((s,p)=>s+p.value[0],0)/n,my=points.reduce((s,p)=>s+p.value[1],0)/n;
  let xx=0,xy=0,yy=0;for(const p of points){const dx=p.value[0]-mx,dy=p.value[1]-my;xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;}
  if(!xx)return {points,regression:null};
  const slope=xy/xx,intercept=my-slope*mx,min=Math.min(...points.map(p=>p.value[0])),max=Math.max(...points.map(p=>p.value[0]));
  const residual=points.reduce((s,p)=>s+(p.value[1]-(slope*p.value[0]+intercept))**2,0);
  return {points,regression:{slope,intercept,r2:yy?Math.max(0,Math.min(1,1-residual/yy)):null,line:[[min,slope*min+intercept],[max,slope*max+intercept]]}};
 }
 function bounds(points,width=560,height=340){
  const margin=Math.max(4,...points.map(p=>p.symbolSize/2+3)),xMax=Math.max(1,...points.map(p=>p.value[0]*1.15));
  const xPad=xMax*margin/Math.max(1,(width||560)-89-2*margin),yPad=100*margin/Math.max(1,(height||340)-103-2*margin);
  return {xMin:-xPad,xMax:xMax+xPad,yMin:-yPad,yMax:100+yPad};
 }
 return Object.freeze({model,bounds});
})();
