-- Executar uma vez em bi_granja com o responsável pelo banco.
-- Somente funções SELECT, SECURITY INVOKER. Não altera dados, robôs ou permissões.
BEGIN;
CREATE OR REPLACE FUNCTION fabrica_racao.producao_formula_stats_bi(
  n bigint, invalid bigint, green bigint, yellow bigint, orange bigint, red bigint,
  signed_sum numeric, absolute_sum numeric, maximum numeric
) RETURNS jsonb LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT jsonb_build_object('valid',n,'invalid',invalid,
   'counts',jsonb_build_object('within',green,'acceptable',yellow,'outside',orange,'alert',red),
   'percentages',jsonb_build_object('within',100.0*green/nullif(n,0),'acceptable',100.0*yellow/nullif(n,0),'outside',100.0*orange/nullif(n,0),'alert',100.0*red/nullif(n,0)),
   'sum',coalesce(signed_sum,0),'absoluteSum',coalesce(absolute_sum,0),
   'mean',signed_sum/nullif(n,0),'absoluteMean',absolute_sum/nullif(n,0),'max',maximum)
$$;

CREATE OR REPLACE FUNCTION fabrica_racao.producao_formula_painel_bi(
  p_inicio date DEFAULT NULL, p_fim date DEFAULT NULL,
  p_produtos text[] DEFAULT NULL, p_formulas text[] DEFAULT NULL,
  p_ordens text[] DEFAULT NULL, p_faixa text DEFAULT NULL
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = pg_catalog, fabrica_racao AS $$
WITH limites AS (
 SELECT min(data_producao) inicio, max(data_producao) fim,
        max(atualizado_em) versao, count(*) ordens
 FROM fabrica_racao.producao_formula_ordens
 WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
), periodo AS (
 SELECT coalesce(p_inicio,greatest(inicio,fim-29)) inicio,coalesce(p_fim,fim) fim FROM limites
), base AS MATERIALIZED (
 SELECT o.* FROM fabrica_racao.producao_formula_ordens o CROSS JOIN periodo p
 WHERE ltrim(o.empresa_codigo,'0')='1' AND ltrim(o.unidade_codigo,'0')='53'
   AND o.data_producao BETWEEN p.inicio AND p.fim
), recorte AS MATERIALIZED (
 SELECT base.*,(row_number() OVER(ORDER BY id)-1)::integer scatter_order_idx FROM base WHERE
 (coalesce(cardinality(p_produtos),0)=0 OR produto_produzido=ANY(p_produtos)) AND
 (coalesce(cardinality(p_formulas),0)=0 OR codigo_formula_ordem=ANY(p_formulas)) AND
 (coalesce(cardinality(p_ordens),0)=0 OR ordem_producao=ANY(p_ordens))
), desvios AS MATERIALIZED (
 SELECT i.*,o.data_producao,o.scatter_order_idx,
   CASE WHEN i.quantidade_calculo IS NULL OR i.quantidade_calculo=0 OR i.quantidade_calculo='NaN'::numeric OR i.uso_kg IS NULL OR i.uso_kg='NaN'::numeric
        THEN NULL ELSE coalesce(nullif(i.diferenca_percentual,'NaN'::numeric),(i.uso_kg-i.quantidade_calculo)/i.quantidade_calculo*100) END AS desvio
 FROM fabrica_racao.producao_formula_ingredientes i JOIN recorte o ON o.id=i.ordem_id
), itens AS MATERIALIZED (
 SELECT d.*,CASE WHEN desvio IS NULL THEN 'unavailable' WHEN abs(desvio)<=1 THEN 'within'
   WHEN abs(desvio)<=3 THEN 'acceptable' WHEN abs(desvio)<=5 THEN 'outside' ELSE 'alert' END faixa
 FROM desvios d
), por_ordem AS MATERIALIZED (
 SELECT o.id,o.data_producao,o.peso_bruto,o.peso_liquido,o.batches,
  CASE WHEN count(i.id) FILTER(WHERE abs(i.desvio)>=3)>0 THEN 'rejected'
       WHEN count(i.id)=0 OR count(i.id) FILTER(WHERE i.desvio IS NULL)>0 THEN 'unavailable'
       ELSE 'approved' END status
 FROM recorte o LEFT JOIN itens i ON i.ordem_id=o.id
 GROUP BY o.id,o.data_producao,o.peso_bruto,o.peso_liquido,o.batches
), stats AS (
 SELECT fabrica_racao.producao_formula_stats_bi(count(desvio),count(*) FILTER(WHERE desvio IS NULL),
 count(*) FILTER(WHERE faixa='within'),count(*) FILTER(WHERE faixa='acceptable'),
 count(*) FILTER(WHERE faixa='outside'),count(*) FILTER(WHERE faixa='alert'),
 sum(desvio),sum(abs(desvio)),max(abs(desvio))) AS value FROM itens
), totais AS (
 SELECT count(*) ordens,sum(peso_bruto) peso_bruto,sum(peso_liquido) peso_liquido,sum(batches) batches,
 jsonb_build_object('value',100.0*count(*) FILTER(WHERE status='approved')/nullif(count(*),0),
 'totalOrders',count(*),'approvedOrders',count(*) FILTER(WHERE status='approved'),
 'rejectedOrders',count(*) FILTER(WHERE status='rejected'),
 'unavailableOrders',count(*) FILTER(WHERE status='unavailable')) eficiencia_mistura FROM por_ordem
), quantidades AS (
 SELECT count(*) ingredientes,sum(nullif(quantidade_formula,'NaN'::numeric)) quantidade_formula,sum(nullif(quantidade_calculo,'NaN'::numeric)) quantidade_calculo,
 sum(nullif(uso_kg,'NaN'::numeric)) uso_kg,sum(nullif(diferenca_kg,'NaN'::numeric)) diferenca_kg,sum(nullif(uso_kg,'NaN'::numeric))-sum(nullif(quantidade_calculo,'NaN'::numeric)) desvio_calculo_kg FROM itens
), agrupados AS (
 SELECT codigo_item,ingrediente,sum(nullif(quantidade_formula,'NaN'::numeric)) quantidade_formula,sum(nullif(quantidade_calculo,'NaN'::numeric)) quantidade_calculo,
 sum(nullif(uso_kg,'NaN'::numeric)) uso_kg,sum(nullif(diferenca_kg,'NaN'::numeric)) diferenca_kg,sum(nullif(uso_kg,'NaN'::numeric))-sum(nullif(quantidade_calculo,'NaN'::numeric)) desvio_calculo_kg,
 count(*) linhas,count(DISTINCT ordem_id) ordens,
 fabrica_racao.producao_formula_stats_bi(count(desvio),count(*) FILTER(WHERE desvio IS NULL),
 count(*) FILTER(WHERE faixa='within'),count(*) FILTER(WHERE faixa='acceptable'),
 count(*) FILTER(WHERE faixa='outside'),count(*) FILTER(WHERE faixa='alert'),
 sum(desvio),sum(abs(desvio)),max(abs(desvio))) stats
 FROM itens WHERE p_faixa IS NULL OR faixa=p_faixa GROUP BY codigo_item,ingrediente
), ingredientes_diarios AS (
 SELECT data_producao::text data,codigo_item,ingrediente,count(DISTINCT ordem_id) ordens,
 fabrica_racao.producao_formula_stats_bi(count(desvio),count(*) FILTER(WHERE desvio IS NULL),
 count(*) FILTER(WHERE faixa='within'),count(*) FILTER(WHERE faixa='acceptable'),
 count(*) FILTER(WHERE faixa='outside'),count(*) FILTER(WHERE faixa='alert'),
 sum(desvio),sum(abs(desvio)),max(abs(desvio))) stats
 FROM itens WHERE p_faixa IS NULL OR faixa=p_faixa GROUP BY data_producao,codigo_item,ingrediente
), scatter_itens AS MATERIALIZED (
 -- Indices calculados em uma passagem; evita dois JOINs adicionais sobre CTEs sem indice.
 SELECT scatter_order_idx,posicao_item,codigo_item,ingrediente,desvio,
 (dense_rank() OVER(ORDER BY codigo_item,ingrediente)-1)::integer ingredient_idx
 FROM itens WHERE p_faixa IS NULL OR faixa=p_faixa
), scatter_ordens AS MATERIALIZED (
 SELECT id,ordem_producao,data_producao::text data,scatter_order_idx idx FROM recorte
), scatter_ingredientes AS MATERIALIZED (
 SELECT DISTINCT codigo_item,ingrediente,ingredient_idx idx FROM scatter_itens
), diario_ordens AS (
 SELECT data_producao,count(*) ordens,
 jsonb_build_object('value',100.0*count(*) FILTER(WHERE status='approved')/count(*),
 'totalOrders',count(*),'approvedOrders',count(*) FILTER(WHERE status='approved'),
 'rejectedOrders',count(*) FILTER(WHERE status='rejected'),
 'unavailableOrders',count(*) FILTER(WHERE status='unavailable')) eficiencia_mistura
 FROM por_ordem GROUP BY data_producao
), diario_itens AS (
 SELECT data_producao,
 fabrica_racao.producao_formula_stats_bi(count(desvio),count(*) FILTER(WHERE desvio IS NULL),
 count(*) FILTER(WHERE faixa='within'),count(*) FILTER(WHERE faixa='acceptable'),
 count(*) FILTER(WHERE faixa='outside'),count(*) FILTER(WHERE faixa='alert'),
 sum(desvio),sum(abs(desvio)),max(abs(desvio))) occurrences FROM itens GROUP BY data_producao
), carga AS (
 SELECT criado_em FROM fabrica_racao.producao_formula_cargas
 WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
 ORDER BY criado_em DESC,id DESC LIMIT 1
), op_produtos AS (
 SELECT DISTINCT produto_produzido valor FROM base
 WHERE (coalesce(cardinality(p_formulas),0)=0 OR codigo_formula_ordem=ANY(p_formulas))
 AND (coalesce(cardinality(p_ordens),0)=0 OR ordem_producao=ANY(p_ordens))
), op_formulas AS (
 SELECT DISTINCT codigo_formula_ordem valor FROM base
 WHERE (coalesce(cardinality(p_produtos),0)=0 OR produto_produzido=ANY(p_produtos))
 AND (coalesce(cardinality(p_ordens),0)=0 OR ordem_producao=ANY(p_ordens))
), op_ordens AS (
 SELECT DISTINCT ordem_producao valor FROM base
 WHERE (coalesce(cardinality(p_produtos),0)=0 OR produto_produzido=ANY(p_produtos))
 AND (coalesce(cardinality(p_formulas),0)=0 OR codigo_formula_ordem=ANY(p_formulas))
)
SELECT jsonb_build_object('contract','producao-formula-painel-v2','empresa_codigo','1','unidade_codigo','53',
 'context',jsonb_build_object('inicio',l.inicio,'fim',l.fim,'relatorio_inicio',p.inicio,'relatorio_fim',p.fim,
 'padrao_inicio',greatest(l.inicio,l.fim-29),'padrao_fim',l.fim,'importado_em',(SELECT criado_em FROM carga),'versao_dados',concat(l.versao,'|',l.ordens)),
 'summary',to_jsonb(t)||to_jsonb(q)||jsonb_build_object('occurrences',s.value),
 'items',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY uso_kg DESC NULLS LAST,codigo_item) FROM agrupados a),'[]'),
 'ingredient_occurrences',jsonb_build_object('contract','dosagem-pontos-v1',
 'orders',coalesce((SELECT jsonb_agg(jsonb_build_array(id::text,ordem_producao,data) ORDER BY idx) FROM scatter_ordens),'[]'::jsonb),
 'ingredients',coalesce((SELECT jsonb_agg(jsonb_build_array(codigo_item,ingrediente) ORDER BY idx) FROM scatter_ingredientes),'[]'::jsonb),
 'points',coalesce((SELECT jsonb_agg(jsonb_build_array(i.scatter_order_idx,i.ingredient_idx,i.posicao_item,i.desvio) ORDER BY i.scatter_order_idx,i.posicao_item)
 FROM scatter_itens i),'[]'::jsonb)),
 'ingredient_days',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY data,codigo_item,ingrediente) FROM ingredientes_diarios d),'[]'),
 'days',coalesce((SELECT jsonb_agg(jsonb_build_object('data',o.data_producao,'ordens',o.ordens,
 'eficiencia_mistura',o.eficiencia_mistura,'occurrences',coalesce(i.occurrences,fabrica_racao.producao_formula_stats_bi(0,0,0,0,0,0,NULL,NULL,NULL))) ORDER BY o.data_producao)
 FROM diario_ordens o LEFT JOIN diario_itens i USING(data_producao)),'[]'),
 'options',jsonb_build_object(
 'produto_produzido',coalesce((SELECT jsonb_agg(jsonb_build_object('value',valor,'label',valor) ORDER BY valor) FROM op_produtos),'[]'),
 'codigo_formula_ordem',coalesce((SELECT jsonb_agg(jsonb_build_object('value',valor,'label',valor) ORDER BY valor) FROM op_formulas),'[]'),
 'ordem_producao',coalesce((SELECT jsonb_agg(jsonb_build_object('value',valor,'label',valor) ORDER BY valor) FROM op_ordens),'[]')))
FROM limites l CROSS JOIN periodo p CROSS JOIN totais t CROSS JOIN quantidades q CROSS JOIN stats s
$$;
COMMIT;
