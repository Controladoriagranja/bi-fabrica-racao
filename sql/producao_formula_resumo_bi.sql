-- Resumo exclusivo da Visão Geral. Instalar após o SQL/índice do painel existente.
-- Não chama producao_formula_painel_bi: não calcula ingredientes agrupados,
-- listas de filtros, pesos, distribuições ou gráficos do painel detalhado.
-- SECURITY INVOKER: mesma conexão, escopo e papel somente leitura da API.
CREATE OR REPLACE FUNCTION fabrica_racao.producao_formula_resumo_bi(
 p_inicio date, p_fim date,
 p_produtos text[] DEFAULT NULL, p_formulas text[] DEFAULT NULL,
 p_ordens text[] DEFAULT NULL, p_agrupamento text DEFAULT NULL
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = pg_catalog, fabrica_racao AS $$
WITH recorte AS MATERIALIZED (
 SELECT id,data_producao FROM fabrica_racao.producao_formula_ordens
 WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
 AND data_producao BETWEEN p_inicio AND p_fim
 AND (coalesce(cardinality(p_produtos),0)=0 OR produto_produzido=ANY(p_produtos))
 AND (coalesce(cardinality(p_formulas),0)=0 OR codigo_formula_ordem=ANY(p_formulas))
 AND (coalesce(cardinality(p_ordens),0)=0 OR ordem_producao=ANY(p_ordens))
), por_ordem AS MATERIALIZED (
 SELECT o.id,o.data_producao,
  CASE WHEN bool_or(abs(d.desvio)>=3) THEN 'rejected'
       WHEN count(i.id)=0 OR count(i.id) FILTER(WHERE d.desvio IS NULL)>0 THEN 'unavailable'
       ELSE 'approved' END AS status
 FROM recorte o LEFT JOIN fabrica_racao.producao_formula_ingredientes i ON i.ordem_id=o.id
 CROSS JOIN LATERAL (
  SELECT CASE WHEN i.quantidade_calculo IS NULL OR i.quantidade_calculo=0
    OR i.quantidade_calculo='NaN'::numeric OR i.uso_kg IS NULL OR i.uso_kg='NaN'::numeric
   THEN NULL ELSE coalesce(nullif(i.diferenca_percentual,'NaN'::numeric),
     (i.uso_kg-i.quantidade_calculo)/i.quantidade_calculo*100) END AS desvio
 ) d
 GROUP BY o.id,o.data_producao
), contagens AS (
 SELECT count(*) AS total,count(*) FILTER(WHERE status='approved') AS approved,
 count(*) FILTER(WHERE status='rejected') AS rejected,
 count(*) FILTER(WHERE status='unavailable') AS unavailable FROM por_ordem
), periodos AS (
 SELECT date_trunc(CASE p_agrupamento WHEN 'dia' THEN 'day' WHEN 'semana' THEN 'week' ELSE 'month' END,data_producao)::date AS chave,
 count(*) AS total,count(*) FILTER(WHERE status='approved') AS approved,
 count(*) FILTER(WHERE status='rejected') AS rejected,
 count(*) FILTER(WHERE status='unavailable') AS unavailable
 FROM por_ordem WHERE p_agrupamento IN ('dia','semana','mes') GROUP BY 1
), carga AS (
 SELECT criado_em FROM fabrica_racao.producao_formula_cargas
 WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
 ORDER BY criado_em DESC,id DESC LIMIT 1
)
SELECT jsonb_build_object('contract','eficiencia-mistura-resumo-v1','empresa_codigo','1','unidade_codigo','53',
 'meta',100,'context',jsonb_build_object('relatorio_inicio',p_inicio,'relatorio_fim',p_fim,
 'importado_em',(SELECT criado_em FROM carga)),
 'summary',jsonb_build_object('eficiencia_mistura',jsonb_build_object(
 'value',100.0*c.approved/nullif(c.total,0),'totalOrders',c.total,
 'approvedOrders',c.approved,'rejectedOrders',c.rejected,'unavailableOrders',c.unavailable)),
 'agrupamento',p_agrupamento,'periodos',coalesce((SELECT jsonb_agg(jsonb_build_object(
 'chave',p.chave,'eficiencia_mistura',jsonb_build_object('value',100.0*p.approved/nullif(p.total,0),
 'totalOrders',p.total,'approvedOrders',p.approved,'rejectedOrders',p.rejected,'unavailableOrders',p.unavailable)) ORDER BY p.chave) FROM periodos p),'[]'::jsonb))
FROM contagens c
$$;
