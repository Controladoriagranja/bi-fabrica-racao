/* Um snapshot agregado por consulta; sem linhas brutas, tokens persistidos ou credenciais. */
window.ProducaoFormulaPanel=(()=>{
  const endpoint='/api/portal/fabrica_racao/dados/producao_formula_realizado_bi',fields=['produto_produzido','codigo_formula_ordem','ordem_producao'];
  const cache=new Map(),collator=new Intl.Collator('pt-BR',{numeric:true});let session='',generation=0,ingredientOrderFilter=false;
  const integer=n=>Number.isSafeInteger(n)&&n>=0,finite=n=>typeof n==='number'&&Number.isFinite(n);
  function validateStats(s){
    if(!s||!integer(s.valid)||!integer(s.invalid))throw Error('Estatísticas incompletas.');
    let count=0;for(const band of ProducaoFormulaData.bands){const n=s.counts?.[band.key],p=s.percentages?.[band.key];if(!integer(n)||(s.valid?(!finite(p)||Math.abs(p-n/s.valid*100)>.000001):p!==null))throw Error('Classificações incompatíveis.');count+=n;}
    if(count!==s.valid||['sum','absoluteSum'].some(k=>!finite(s[k]))||['mean','absoluteMean','max'].some(k=>s.valid?!finite(s[k]):s[k]!==null))throw Error('Totais de ocorrências incompatíveis.');
  }
  function validateEfficiency(e,total){
    if(!e||e.totalOrders!==total||!integer(total)||['approvedOrders','rejectedOrders','unavailableOrders'].some(k=>!integer(e[k]))||e.approvedOrders+e.rejectedOrders+e.unavailableOrders!==total||
      (total?(!finite(e.value)||Math.abs(e.value-e.approvedOrders/total*100)>.000001):e.value!==null))throw Error('Eficiência incompatível com as ordens.');
  }
  function validate(p){
    if(p?.contract!=='producao-formula-painel-v2'||p.empresa_codigo!=='1'||p.unidade_codigo!=='53'||!p.context?.versao_dados||!Array.isArray(p.items)||!Array.isArray(p.days))throw Error('Resposta do painel incompatível.');
    const s=p.summary;validateStats(s?.occurrences);validateEfficiency(s?.eficiencia_mistura,s?.ordens);
    const quantities=['peso_bruto','peso_liquido','batches','quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg','desvio_calculo_kg'];
    if(quantities.some(k=>s[k]!==null&&!finite(s[k])))throw Error('Quantidades do painel incompatíveis.');
    if(s.ingredientes!==s.occurrences.valid+s.occurrences.invalid)throw Error('Contagem de ingredientes incompatível.');
    for(const key of ['inicio','fim','relatorio_inicio','relatorio_fim','padrao_inicio','padrao_fim'])if(p.context[key]!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(p.context[key]))throw Error('Período incompatível.');
    const seen=new Set();for(const item of p.items){const key=JSON.stringify([item.codigo_item,item.ingrediente]);if(typeof item.codigo_item!=='string'||!item.codigo_item||typeof item.ingrediente!=='string'||!item.ingrediente||seen.has(key)||!integer(item.ordens)||item.ordens>s.ordens||quantities.slice(3).some(k=>item[k]!==null&&!finite(item[k])))throw Error('Ingrediente agrupado inválido.');seen.add(key);validateStats(item.stats);if(item.linhas!==item.stats.valid+item.stats.invalid)throw Error('Ocorrências agrupadas incompatíveis.');}
    if(p.ingredient_days!==undefined){
      if(!Array.isArray(p.ingredient_days))throw Error('Série diária de ingredientes inválida.');const seenDays=new Set(),daySet=new Set(p.days.map(d=>d.data));
      for(const r of p.ingredient_days){const key=JSON.stringify([r.data,r.codigo_item,r.ingrediente]);if(typeof r.data!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.data)||!daySet.has(r.data)||typeof r.codigo_item!=='string'||!r.codigo_item||typeof r.ingrediente!=='string'||!r.ingrediente||seenDays.has(key)||!integer(r.ordens)||r.ordens>s.ordens)throw Error('Série diária de ingredientes incompatível.');seenDays.add(key);validateStats(r.stats);}
    }
    if(p.ingredient_occurrences!==undefined){
      const r=p.ingredient_occurrences;if(r?.contract!=='dosagem-pontos-v1'||!Array.isArray(r.orders)||!Array.isArray(r.ingredients)||!Array.isArray(r.points)||r.orders.length!==s.ordens)throw Error('Ocorrências da dispersão incompatíveis.');
      const days=new Set(p.days.map(d=>d.data)),ids=new Set(),keys=new Set();
      for(const o of r.orders){if(!Array.isArray(o)||o.length!==3||typeof o[0]!=='string'||!o[0]||ids.has(o[0])||typeof o[1]!=='string'||!days.has(o[2]))throw Error('Ordem da dispersão inválida.');ids.add(o[0]);}
      for(const i of r.ingredients){const k=JSON.stringify(i);if(!Array.isArray(i)||i.length!==2||i.some(v=>typeof v!=='string'||!v)||keys.has(k))throw Error('Ingrediente da dispersão inválido.');keys.add(k);}
      const positions=new Set();let valid=0;for(const v of r.points){if(!Array.isArray(v)||v.length!==4||!integer(v[0])||v[0]>=r.orders.length||!integer(v[1])||v[1]>=r.ingredients.length||!Number.isSafeInteger(v[2])||v[2]<1||(v[3]!==null&&!finite(v[3])))throw Error('Ponto da dispersão inválido.');const k=v[0]+':'+v[2];if(positions.has(k))throw Error('Ocorrência duplicada na dispersão.');positions.add(k);if(v[3]!==null)valid++;}
      const expected=p.items.reduce((n,i)=>n+i.stats.valid+i.stats.invalid,0),expectedValid=p.items.reduce((n,i)=>n+i.stats.valid,0);if(r.points.length!==expected||valid!==expectedValid)throw Error('A dispersão não contém todas as ocorrências dos filtros.');
    }
    let orders=0,approved=0;for(const d of p.days){validateEfficiency(d.eficiencia_mistura,d.ordens);validateStats(d.occurrences);orders+=d.ordens;approved+=d.eficiencia_mistura.approvedOrders;}
    if(orders!==s.ordens||approved!==s.eficiencia_mistura.approvedOrders)throw Error('Evolução temporal não confere com o total.');
    for(const field of fields){if(!Array.isArray(p.options?.[field])||p.options[field].some(o=>typeof o.value!=='string'||o.value!==o.label))throw Error('Opções de filtro incompatíveis.');p.options[field].sort((a,b)=>collator.compare(a.label,b.label));}
    return p;
  }
  function params(input){return {...(ingredientOrderFilter?{codigo_item:[...new Set(input.codigo_item||[])].sort()}:{}),inicio:input.inicio||null,fim:input.fim||null,...Object.fromEntries(fields.map(k=>[k,[...new Set(input[k]||[])].sort()])),faixa:input.faixa||null};}
  function clear(){cache.clear();generation++;ingredientOrderFilter=false;}
  async function query(input={}, {signal,get=apiGet,token=getPortalToken}={}){
    const current=token();if(!current)throw Error('Abra a tela pela Central.');if(current!==session){clear();session=current;}
    const epoch=generation,body=params(input),key=JSON.stringify(body),hit=cache.get(key);
    if(hit&&Date.now()-hit.time<15000)return hit.promise;
    const promise=(async()=>{
      const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,25000);
      signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
      try{
        const start=performance.now(),result=await get(endpoint,{}, {signal:controller.signal,json:body});
        if(epoch!==generation){const error=Error('Consulta substituída.');error.name='AbortError';throw error;}
        if(token()!==current)throw Error('A sessão mudou. Abra novamente pela Central.');
        const p=validate(result);if(body.codigo_item?.length&&p.capabilities?.ingredient_order_filter!==true)throw Error('A API não confirmou o filtro global de ingrediente.');ingredientOrderFilter=p.capabilities?.ingredient_order_filter===true;const assertSession=()=>{if(token()!==current)throw Error('A sessão mudou. Abra novamente pela Central.');};
        const snapshot={...p,assertSession,timings:{apiMs:Math.round(performance.now()-start)}};
        const resolved=Promise.resolve(snapshot),entry={time:Date.now(),promise:resolved};
        cache.set(key,entry);cache.set(JSON.stringify({...body,inicio:p.context.relatorio_inicio,fim:p.context.relatorio_fim}),entry);
        while(cache.size>8)cache.delete(cache.keys().next().value);return snapshot;
      }catch(error){if(epoch===generation)cache.delete(key);if(error.status===404||error.status===405||error.status===503)throw Error('A consulta otimizada ainda não está disponível. A API precisa ser atualizada.');if(controller.signal.aborted&&!signal?.aborted)throw Error('A consulta demorou mais de 25 segundos. Tente reduzir o período ou atualizar novamente.');throw error;}
      finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
    })();cache.set(key,{time:Date.now(),promise});return promise;
  }
  return Object.freeze({query,clear,validate,supportsIngredientFilter:()=>ingredientOrderFilter});
})();
