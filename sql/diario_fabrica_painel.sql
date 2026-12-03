-- Apenas consulta às views atuais; nenhum dado ou permissão é modificado.
CREATE OR REPLACE FUNCTION fabrica_racao.diario_fabrica_painel_bi(
 p_anos integer[] DEFAULT NULL, p_meses integer[] DEFAULT NULL,
 p_dias integer[] DEFAULT NULL, p_unidades text[] DEFAULT NULL,
 p_agrupamento text DEFAULT 'dia', p_padrao boolean DEFAULT false
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER AS $df$
WITH base AS MATERIALIZED (
 SELECT * FROM fabrica_racao.diario_fabrica_produtos_atuais
 WHERE empresa_codigo='1' AND unidade_codigo='53' AND planta_codigo='3' AND turno='Todos'
 AND produto_codigo IN ('256','257','258','259','280')
), contexto AS (
 SELECT max(data_referencia) ultima_data,max(importado_em) ultima_importacao FROM base
), filtrado AS MATERIALIZED (
 SELECT b.* FROM base b CROSS JOIN contexto c
 WHERE (p_anos IS NULL OR extract(year FROM data_referencia)::int=ANY(p_anos))
 AND (p_meses IS NULL OR extract(month FROM data_referencia)::int=ANY(p_meses))
 AND (p_dias IS NULL OR extract(day FROM data_referencia)::int=ANY(p_dias))
 AND (p_unidades IS NULL OR unidade_codigo=ANY(p_unidades))
 AND (NOT p_padrao OR date_trunc('month',data_referencia)=date_trunc('month',c.ultima_data))
), diario AS (
 SELECT data_referencia,produto_codigo,max(produto_descricao) descricao,max(unidade_origem) unidade,
 sum(quantidade) valor FROM filtrado GROUP BY data_referencia,produto_codigo
), todas_series AS (
 SELECT data_referencia,produto_codigo,valor FROM diario
 UNION ALL
 SELECT data_referencia,'total',sum(valor) FROM diario GROUP BY data_referencia
), periodos AS (
 SELECT DISTINCT date_trunc(CASE p_agrupamento WHEN 'semana' THEN 'week' WHEN 'mes' THEN 'month' ELSE 'day' END,data_referencia)::date periodo FROM diario
), agrupado AS (
 SELECT produto_codigo,date_trunc(CASE p_agrupamento WHEN 'semana' THEN 'week' WHEN 'mes' THEN 'month' ELSE 'day' END,data_referencia)::date periodo,
 sum(valor) valor FROM todas_series GROUP BY 1,2
), totais AS (
 SELECT produto_codigo,avg(valor) media,sum(valor) total,count(valor) dias_com_valor FROM todas_series GROUP BY produto_codigo
), produtos(codigo,descricao,ordem) AS (
 VALUES ('256','Ração Inicial',1),('257','Ração Pré-Inicial 1',2),('258','Ração Crescimento',3),('259','Ração Final',4),('280','Ração Crescimento 2',5),('total','Total',6)
)
SELECT jsonb_build_object(
 'contrato','diario-fabrica-v1','agrupamento',p_agrupamento,
 'ultima_importacao',(SELECT ultima_importacao FROM contexto),
 'filtros_padrao',jsonb_build_object('ano',(SELECT extract(year FROM ultima_data)::int FROM contexto),'mes',(SELECT extract(month FROM ultima_data)::int FROM contexto)),
 'opcoes',jsonb_build_object(
   'grupo',jsonb_build_array(jsonb_build_object('value','producao_produto','label','Produção por produto')),
   'ano',coalesce((SELECT jsonb_agg(jsonb_build_object('value',y::text,'label',y::text) ORDER BY y) FROM (SELECT DISTINCT extract(year FROM data_referencia)::int y FROM base) t),'[]'::jsonb),
   'mes',coalesce((SELECT jsonb_agg(m ORDER BY m) FROM (SELECT DISTINCT extract(month FROM data_referencia)::int m FROM base WHERE p_anos IS NULL OR extract(year FROM data_referencia)::int=ANY(p_anos)) t),'[]'::jsonb),
   'dia',coalesce((SELECT jsonb_agg(d ORDER BY d) FROM (SELECT DISTINCT extract(day FROM data_referencia)::int d FROM base WHERE (p_anos IS NULL OR extract(year FROM data_referencia)::int=ANY(p_anos)) AND (p_meses IS NULL OR extract(month FROM data_referencia)::int=ANY(p_meses))) t),'[]'::jsonb),
   'unidade',coalesce((SELECT jsonb_agg(jsonb_build_object('value',unidade_codigo,'label',unidade_codigo||' — Fábrica de Ração')) FROM (SELECT DISTINCT unidade_codigo FROM base) t),'[]'::jsonb)),
 'periodos',coalesce((SELECT jsonb_agg(periodo ORDER BY periodo) FROM periodos),'[]'::jsonb),
 'linhas',(SELECT jsonb_agg(jsonb_build_object('codigo',p.codigo,'descricao',p.descricao,'unidade','Ton','media',t.media,'total',t.total,'dias_com_valor',coalesce(t.dias_com_valor,0),
   'valores',coalesce((SELECT jsonb_object_agg(a.periodo::text,a.valor) FROM agrupado a WHERE a.produto_codigo=p.codigo),'{}'::jsonb)) ORDER BY p.ordem)
 FROM produtos p LEFT JOIN totais t ON t.produto_codigo=p.codigo)
);
$df$;
