/* Regressao linear simples sobre os totais por ingrediente visiveis. */
window.DosagemDispersao=(()=>{
 'use strict';
 function model(items){
  const points=items.filter(r=>r.stats?.valid>0&&Number.isFinite(r.quantidade_calculo)&&Number.isFinite(r.uso_kg)).map(r=>({name:r.codigo_item+' — '+r.ingrediente,value:[r.quantidade_calculo,r.uso_kg],band:ProducaoFormulaData.classify(r.stats.absoluteMean).status,deviation:r.stats.absoluteMean}));
  if(points.length<2)return {points,regression:null};
  const n=points.length,mx=points.reduce((s,p)=>s+p.value[0],0)/n,my=points.reduce((s,p)=>s+p.value[1],0)/n;
  let xx=0,xy=0,yy=0;for(const p of points){const dx=p.value[0]-mx,dy=p.value[1]-my;xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;}
  if(!xx)return {points,regression:null};
  const slope=xy/xx,intercept=my-slope*mx,min=Math.min(...points.map(p=>p.value[0])),max=Math.max(...points.map(p=>p.value[0]));
  const residual=points.reduce((s,p)=>s+(p.value[1]-(slope*p.value[0]+intercept))**2,0);
  return {points,regression:{slope,intercept,r2:yy?Math.max(0,Math.min(1,1-residual/yy)):null,line:[[min,slope*min+intercept],[max,slope*max+intercept]]}};
 }
 return Object.freeze({model});
})();
