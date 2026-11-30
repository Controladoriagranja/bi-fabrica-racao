/* Somente API autenticada existente. Nunca contém conexão ou credenciais PostgreSQL. */
window.ProducaoFormulaData = (() => {
  'use strict';
  const base='/api/portal/fabrica_racao/dados/', size=500;
  const mixingBand=Object.freeze({min:95,max:105,target:100});
  function mixing(realizado,calculo){
    if(!Number.isFinite(realizado)||!Number.isFinite(calculo)||calculo===0)return {value:null,deviation:null,status:'unavailable',label:'Sem base de cálculo'};
    const value=realizado/calculo*100;
    if(!Number.isFinite(value))return {value:null,deviation:null,status:'unavailable',label:'Sem base de cálculo'};
    const status=value>=mixingBand.min&&value<=mixingBand.max?'within':'outside';
    return {value,deviation:value-mixingBand.target,status,label:status==='within'?'Dentro do esperado':'Fora do esperado'};
  }
  function frequency(outside,valid){return valid>0?outside/valid*100:null;}
  const orderNumbers=['batches','peso_bruto','peso_liquido','percentual_quebra','percentual_quebra_real','diferenca_ordem'];
  const itemNumbers=['quantidade_formula','quantidade_calculo','uso_kg','percentual_uso','diferenca_kg','diferenca_percentual'];
  const number=value=>{
    if(value===null||value===undefined||value===''||typeof value==='boolean')throw Error('Campo numérico ausente na consulta de produção.');
    const result=typeof value==='number'?value:typeof value==='string'&&/^[+-]?\d+(\.\d+)?$/.test(value)?Number(value):NaN;
    if(!Number.isFinite(result))throw Error('Valor numérico incompatível na consulta de produção.');
    return result;
  };
  const text=value=>value===null||value===undefined?'':String(value).trim();
  function day(value){
    const result=text(value);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(result)||new Date(result+'T00:00:00Z').toISOString().slice(0,10)!==result)throw Error('Data de produção inválida.');
    return result;
  }
  function normalize(input){
    const seen=new Set(),itemsSeen=new Set();
    return input.map(raw=>{
      const id=text(raw.ordem_id);
      if(!id||seen.has(id))throw Error('Ordem duplicada ou sem identificação na consulta.');seen.add(id);
      if(text(raw.empresa_codigo).replace(/^0+/,'')!=='1'||text(raw.unidade_codigo).replace(/^0+/,'')!=='53')throw Error('Empresa ou unidade incompatível.');
      const row={...raw,ordem_id:id,data_producao:day(raw.data_producao)};
      for(const key of ['ordem_producao','codigo_formula_ordem','sequencia_ordem','produto_produzido']){
        row[key]=text(raw[key]);if(!row[key])throw Error('Ordem sem identificação completa.');
      }
      for(const key of orderNumbers)row[key]=number(raw[key]);
      if(!Array.isArray(raw.ingredientes))throw Error('Ingredientes da ordem não foram carregados.');
      const positions=new Set();
      row.ingredientes=raw.ingredientes.map(source=>{
        const item={...source,id:text(source.id),ordem_id:id,posicao_item:number(source.posicao_item)};
        if(!item.id||itemsSeen.has(item.id)||!Number.isSafeInteger(item.posicao_item)||item.posicao_item<1||positions.has(item.posicao_item))throw Error('Ingrediente duplicado ou com posição inválida.');
        itemsSeen.add(item.id);positions.add(item.posicao_item);
        for(const key of ['codigo_formula_item','sequencia_item','codigo_item','ingrediente']){item[key]=text(source[key]);if(!item[key])throw Error('Ingrediente sem identificação completa.');}
        for(const key of itemNumbers)item[key]=number(source[key]);
        item.coeficiente_mistura=mixing(item.uso_kg,item.quantidade_calculo);
        return item;
      });
      return row;
    });
  }
  const sum=(rows,key)=>rows.length?rows.reduce((total,row)=>total+row[key],0):null;
  function summary(rows){
    const items=rows.flatMap(row=>row.ingredientes);
    const quantidade_calculo=sum(items,'quantidade_calculo'),uso_kg=sum(items,'uso_kg');
    return {ordens:rows.length,ingredientes:items.length,batches:sum(rows,'batches'),
      peso_bruto:sum(rows,'peso_bruto'),peso_liquido:sum(rows,'peso_liquido'),
      diferenca_ordem:sum(rows,'diferenca_ordem'),quantidade_formula:sum(items,'quantidade_formula'),
      quantidade_calculo,uso_kg,diferenca_kg:sum(items,'diferenca_kg'),
      desvio_calculo_kg:uso_kg===null||quantidade_calculo===null?null:uso_kg-quantidade_calculo,
      coeficiente_mistura:mixing(uso_kg,quantidade_calculo)};
  }
  function reconcile(rows,context){
    const actual=summary(rows);
    for(const key of ['ordens','ingredientes'])if(actual[key]!==number(context[key]))throw Error('Contagem não confere com a fonte. Atualize a consulta.');
    for(const key of ['batches','peso_bruto','peso_liquido','quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg']){
      if(actual[key]===null&&context[key]===null)continue;
      if(Math.abs(number(actual[key])-number(context[key]))>.01)throw Error('Totais não conferem com a fonte. Atualize a consulta.');
    }
    if(rows.length&&(rows.some(row=>row.data_producao<context.inicio||row.data_producao>context.fim)))throw Error('Ordem fora do período informado pela fonte.');
    return actual;
  }
  function matches(row,filters={}){
    if(filters.inicio&&row.data_producao<filters.inicio||filters.fim&&row.data_producao>filters.fim)return false;
    return ['produto_produzido','codigo_formula_ordem','ordem_producao'].every(key=>!filters[key]?.length||filters[key].includes(row[key]));
  }
  const optionCollator=new Intl.Collator('pt-BR',{numeric:true});
  function options(rows,filters,keys=['produto_produzido','codigo_formula_ordem','ordem_producao']){
    return Object.fromEntries(keys.map(key=>{
      const current={...filters};delete current[key];
      return [key,[...new Set(rows.filter(row=>matches(row,current)).map(row=>row[key]))].sort(optionCollator.compare).map(value=>({value,label:value}))];
    }));
  }
  function ingredients(rows){
    const groups=new Map();
    for(const order of rows)for(const item of order.ingredientes){
      const key=JSON.stringify([item.codigo_item,item.ingrediente]);
      if(!groups.has(key))groups.set(key,{codigo_item:item.codigo_item,ingrediente:item.ingrediente,quantidade_formula:0,quantidade_calculo:0,uso_kg:0,diferenca_kg:0,linhas:0,ordens:new Set(),ocorrencias_validas:0,ocorrencias_fora:0,ocorrencias_sem_base:0});
      const group=groups.get(key);for(const field of ['quantidade_formula','quantidade_calculo','uso_kg','diferenca_kg'])group[field]+=item[field];group.linhas++;group.ordens.add(order.ordem_id);
      const coefficient=item.coeficiente_mistura||mixing(item.uso_kg,item.quantidade_calculo);
      if(coefficient.status==='unavailable')group.ocorrencias_sem_base++;
      else{group.ocorrencias_validas++;if(coefficient.status==='outside')group.ocorrencias_fora++;}
    }
    return [...groups.values()].map(item=>({...item,ordens:item.ordens.size,
      desvio_calculo_kg:item.uso_kg-item.quantidade_calculo,
      frequencia_fora_faixa:frequency(item.ocorrencias_fora,item.ocorrencias_validas),
      coeficiente_mistura:mixing(item.uso_kg,item.quantidade_calculo)})).sort((a,b)=>b.uso_kg-a.uso_kg||a.codigo_item.localeCompare(b.codigo_item));
  }
  function evolution(rows){
    const groups=new Map();
    for(const row of rows){if(!groups.has(row.data_producao))groups.set(row.data_producao,[]);groups.get(row.data_producao).push(row);}
    return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([data,orders])=>({data,...summary(orders)}));
  }
  async function load({signal,onProgress=()=>{},get=apiGet,token=getPortalToken}={}){
    const now=()=>typeof performance==='undefined'?Date.now():performance.now(),started=now(),requests=[];
    const read=async(table,page)=>{const start=now();try{return await get(base+table,{pagina:page,tamanho:size},{signal});}finally{requests.push({table,page,ms:Math.round(now()-start)});}};
    const session=token();if(!session)throw Error('Abra o relatório pela Central para carregar a produção.');
    const assertSession=()=>{if(token()!==session)throw Error('A sessão foi alterada. Abra novamente pela Central.');};
    function check(payload,table,page,total){
      if(payload?.esquema!=='fabrica_racao'||payload.tabela!==table||!Array.isArray(payload.dados)||payload.pagina!==page||payload.tamanho!==size||!Number.isSafeInteger(payload.total)||payload.total<0||payload.total>100000||payload.total_paginas!==Math.ceil(payload.total/size)||payload.dados.length!==Math.max(0,Math.min(size,payload.total-(page-1)*size))||total!==undefined&&payload.total!==total)throw Error('Resposta paginada incompleta ou incompatível.');
    }
    async function context(){
      const table='producao_formula_contexto_bi',payload=await read(table,1);assertSession();check(payload,table,1);
      const value=payload.dados[0];
      if(payload.total!==1||value?.contrato!=='producao-formula-v1'||!value.versao_dados||value.empresa_codigo!=='1'||value.unidade_codigo!=='53')throw Error('Contexto de produção incompatível. Confira as views de integração.');
      if(number(value.ordens)>0){day(value.inicio);day(value.fim);}
      return value;
    }
    const before=await context(),table='producao_formula_realizado_bi',raw=[];
    const first=await read(table,1);assertSession();check(first,table,1);
    const total=first.total,pages=first.total_paginas;
    if(total!==number(before.ordens))throw Error('A base mudou durante a consulta. Atualize novamente.');
    raw.push(...first.dados);onProgress(raw.length,total);
    // Bounded batches overlap network latency without flooding the existing API.
    for(let start=2;start<=pages;start+=3){
      const batch=await Promise.allSettled(Array.from({length:Math.min(3,pages-start+1)},async(_,index)=>{
        const page=start+index,payload=await read(table,page);assertSession();check(payload,table,page,total);return payload.dados;
      }));
      const failure=batch.find(result=>result.status==='rejected');if(failure)throw failure.reason;
      for(const result of batch)raw.push(...result.value);
      onProgress(raw.length,total);
    }
    const after=await context();
    if(before.versao_dados!==after.versao_dados)throw Error('Uma importação ocorreu durante a consulta. Atualize para carregar uma versão única.');
    const apiDone=now(),rows=normalize(raw);reconcile(rows,after);assertSession();
    return {rows,context:after,assertSession,timings:{apiMs:Math.round(apiDone-started),validationMs:Math.round(now()-apiDone),totalMs:Math.round(now()-started),requests}};
  }
  return Object.freeze({mixing,mixingBand,frequency,normalize,summary,reconcile,matches,options,ingredients,evolution,load});
})();
