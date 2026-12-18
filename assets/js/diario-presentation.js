/* Apresentacao dos Diarios: nao modifica valores usados em calculos. */
window.DiarioPresentation=(()=>{
 const formatter=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const number=value=>typeof value==='number'&&Number.isFinite(value)?formatter.format(value):'—';
 const pairs=new WeakMap(),has=cell=>!['','—'].includes(cell.textContent.trim());
 function merge(table){
  for(const row of table.tBodies[0]?.rows||[]){
   if(row.classList.contains('diario-section')||row.classList.contains('pm-section')||row.cells.length<4)continue;
   let pair=pairs.get(row);
   if(pair){for(const c of pair){c.colSpan=1;c.classList.remove('diary-summary-merged');row.append(c);}row.classList.remove('diary-merged-row');}
   else{pair=[...row.cells].slice(-2);if(pair.some(c=>c.colSpan!==1))continue;pairs.set(row,pair);}
   const [mean,total]=pair;
   if(has(mean)===has(total))continue;
   const keep=has(mean)?mean:total,remove=keep===mean?total:mean;
   remove.remove();keep.colSpan=2;keep.classList.add('diary-summary-merged');row.classList.add('diary-merged-row');
  }
 }
 return Object.freeze({number,merge});
})();
