-- Estoque em kg, consulta de leitura. Executar após a carga de estoque.
BEGIN;
-- Unidade confirmada pelo responsável para esta planilha; pesos não são alterados.
UPDATE fabrica_racao.estoque_racao_cargas SET unidade_peso='kg'
 WHERE sha256_origem='1dbb0d8bca2335a62eeb37d07b738dc934f01046ad50f80c30e76d5d29058ccf'
 AND empresa_codigo='1' AND unidade_codigo='53' AND armazem_codigo='153' AND unidade_peso IS NULL;
CREATE INDEX IF NOT EXISTS estoque_racao_movimentos_carga_produto_data
 ON fabrica_racao.estoque_racao_movimentos(carga_id,produto_codigo,data_movimento,linha_origem);
CREATE OR REPLACE FUNCTION fabrica_racao.estoque_racao_painel_bi(
 p_anos integer[],p_meses integer[],p_dias integer[],p_agrupamento text,p_padrao boolean
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER AS $stock$
WITH cargas AS MATERIALIZED (
 SELECT * FROM fabrica_racao.estoque_racao_cargas
 WHERE empresa_codigo='1' AND unidade_codigo='53' AND armazem_codigo='153'
), limites AS (
 SELECT min(periodo_inicio) inicio,max(periodo_fim) fim FROM cargas
), calendario AS (
 SELECT d::date dia FROM limites l CROSS JOIN LATERAL generate_series(
 CASE WHEN p_padrao THEN date_trunc('month',l.fim)::date
      WHEN p_anos IS NOT NULL THEN greatest(l.inicio,make_date((SELECT min(y) FROM unnest(p_anos)y),1,1)) ELSE l.inicio END,
 CASE WHEN p_anos IS NOT NULL THEN least(l.fim,make_date((SELECT max(y)+1 FROM unnest(p_anos)y),1,1)-1) ELSE l.fim END,
 interval '1 day') d
 WHERE (p_anos IS NULL OR extract(year FROM d)::int=ANY(p_anos))
 AND (p_meses IS NULL OR extract(month FROM d)::int=ANY(p_meses))
 AND (p_dias IS NULL OR extract(day FROM d)::int=ANY(p_dias))
), versoes AS (
 SELECT cal.dia,c.id carga_id FROM calendario cal CROSS JOIN LATERAL (
 SELECT id FROM cargas WHERE cal.dia BETWEEN periodo_inicio AND periodo_fim
 ORDER BY extraido_em DESC,importado_em DESC,id DESC LIMIT 1) c
), diarios AS MATERIALIZED (
 SELECT m.carga_id,m.produto_codigo,m.data_movimento,
 (array_agg(saldo_anterior ORDER BY linha_origem DESC))[1] inicial,
 sum(peso_movimento) variacao,(array_agg(saldo_atual ORDER BY linha_origem))[1] final
 FROM fabrica_racao.estoque_racao_movimentos m
 WHERE m.carga_id IN (SELECT DISTINCT carga_id FROM versoes)
 AND produto_codigo IN ('256','257','258','259','280')
 GROUP BY m.carga_id,m.produto_codigo,m.data_movimento
), produtos(codigo,descricao,ordem) AS (
 VALUES ('256','Ração Inicial',1),('257','Ração Pré-Inicial 1',2),('258','Ração Crescimento',3),('259','Ração Final',4),('280','Ração Crescimento 2',5)
), saldos AS (
 SELECT v.dia,p.codigo,
 CASE WHEN d.data_movimento=v.dia THEN d.inicial ELSE d.final END inicial,
 CASE WHEN d.data_movimento=v.dia THEN d.variacao WHEN d.final IS NOT NULL THEN 0 END variacao,
 d.final
 FROM versoes v CROSS JOIN produtos p LEFT JOIN LATERAL (
 SELECT * FROM diarios WHERE carga_id=v.carga_id AND produto_codigo=p.codigo AND data_movimento<=v.dia
 ORDER BY data_movimento DESC LIMIT 1) d ON true
), periodos AS (
 SELECT codigo,date_trunc(CASE p_agrupamento WHEN 'semana' THEN 'week' WHEN 'mes' THEN 'month' ELSE 'day' END,dia)::date periodo,
 (array_agg(inicial ORDER BY dia))[1] inicial,
 CASE WHEN count(variacao)=count(*) THEN sum(variacao) END variacao,
 (array_agg(final ORDER BY dia DESC))[1] final
 FROM saldos GROUP BY 1,2
)
SELECT jsonb_build_object('contrato','diario-estoque-v1','unidade','kg','agrupamento',p_agrupamento,
 'ultima_importacao',(SELECT max(importado_em) FROM cargas),
 'periodos',coalesce((SELECT jsonb_agg(d ORDER BY d) FROM (SELECT DISTINCT periodo d FROM periodos) s),'[]'::jsonb),
 'linhas',(SELECT jsonb_agg(jsonb_build_object('codigo',p.codigo,'descricao',p.descricao,'unidade','kg','valores',
 coalesce((SELECT jsonb_object_agg(t.periodo::text,jsonb_build_object('inicial',t.inicial,'variacao',t.variacao,'final',t.final)) FROM periodos t WHERE t.codigo=p.codigo),'{}'::jsonb)) ORDER BY p.ordem) FROM produtos p),
 'avisos',jsonb_build_array('Dia sem movimento mantém apenas saldo anterior conhecido da mesma carga. Antes do primeiro saldo conhecido, indisponível. Semana/mês: abertura do primeiro dia selecionado, variação dos dias selecionados e fechamento do último. Saldos não são somados. Filtros de dias descontínuos não representam um intervalo contínuo.'));
$stock$;
COMMIT;
