-- Consumo diário em kg e alcances originais da extração, sem recalcular cobertura.
BEGIN;
CREATE OR REPLACE FUNCTION fabrica_racao.diario_fabrica_alcance_bi(
 p_anos integer[],p_meses integer[],p_dias integer[],p_agrupamento text,p_padrao boolean
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER AS $alcance$
WITH contexto AS MATERIALIZED (
 SELECT fabrica_racao.diario_fabrica_painel_bi(p_anos,p_meses,p_dias,NULL,'dia',p_padrao) c
), dados AS MATERIALIZED (
 SELECT fabrica_racao.diario_fabrica_consulta_bi(
 CASE WHEN p_padrao THEN ARRAY[(c->'filtros_padrao'->>'ano')::integer] ELSE p_anos END,
 CASE WHEN p_padrao THEN ARRAY[(c->'filtros_padrao'->>'mes')::integer] ELSE p_meses END,
 p_dias,NULL,p_agrupamento,false,ARRAY['consumo_mp'],NULL) d FROM contexto
), linhas AS (
 SELECT r FROM dados CROSS JOIN LATERAL jsonb_array_elements(d->'linhas') r
 WHERE r->>'media_diaria' IS NOT NULL
), posicoes AS (
 SELECT DISTINCT ON(p.item_codigo) p.item_codigo,p.alcance_estoque_dias,p.alcance_estoque_compra_dias,c.extraido_em
 FROM fabrica_racao.diario_fabrica_posicoes_mp p JOIN fabrica_racao.diario_fabrica_cargas c ON c.id=p.carga_id
 CROSS JOIN contexto ct
 WHERE c.empresa_codigo='1' AND c.unidade_codigo='53' AND c.planta_codigo='3' AND c.turno='Todos'
 AND (p_anos IS NULL OR extract(year FROM c.periodo_fim)::int=ANY(p_anos))
 AND (p_meses IS NULL OR extract(month FROM c.periodo_fim)::int=ANY(p_meses))
 AND (NOT p_padrao OR (extract(year FROM c.periodo_fim)::int=(ct.c->'filtros_padrao'->>'ano')::int
 AND extract(month FROM c.periodo_fim)::int=(ct.c->'filtros_padrao'->>'mes')::int))
 ORDER BY p.item_codigo,c.extraido_em DESC,c.id DESC
)
SELECT jsonb_build_object('contrato','diario-alcance-v1','agrupamento',p_agrupamento,
 'opcoes',ct.c->'opcoes','filtros_padrao',ct.c->'filtros_padrao','ultima_importacao',ct.c->'ultima_importacao',
 'periodos',d.d->'periodos','linhas',coalesce((SELECT jsonb_agg(r||jsonb_build_object(
 'alcance_estoque',p.alcance_estoque_dias,'alcance_compra',p.alcance_estoque_compra_dias,'posicao_extraida_em',p.extraido_em)
 ORDER BY r->>'descricao',r->>'id') FROM linhas LEFT JOIN posicoes p ON p.item_codigo=split_part(r->>'id',':',2)),'[]'::jsonb),
 'avisos',jsonb_build_array('Consumo em kg. Alcances em dias são os valores originais da extração mais recente aplicável; não são saldos históricos nem médias entre meses.'))
FROM contexto ct CROSS JOIN dados d;
$alcance$;
COMMIT;
