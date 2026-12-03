-- Extensão do Diário, sem alterar a consulta atual dos cinco produtos.
-- Execute após diario_fabrica_painel.sql, no banco bi_granja.
-- Valores originais mantidos. Novas séries ficam disponíveis pela API, sem mudar a tela.
BEGIN;
CREATE OR REPLACE VIEW fabrica_racao.diario_fabrica_series_bi AS
 SELECT d.empresa_codigo,d.unidade_codigo,d.planta_codigo,d.turno,d.data_referencia,
 'indicador:'||d.secao||':'||d.indicador_codigo AS id,
 d.secao AS grupo,d.descricao_origem AS descricao,d.unidade_origem AS unidade,
 d.valor,d.importado_em,
 CASE WHEN d.secao='balanca' OR (d.secao='producao' AND d.indicador_codigo='producao')
 OR (d.secao='produtos' AND d.indicador_codigo='total')
 OR (d.secao='transporte' AND d.indicador_codigo IN ('numero_viagens','distancia_ida_volta','toneladas_transportadas','frete_racao','valor_nf_remessas_transferencias_devolucoes_final_transi'))
 THEN 'soma' ELSE 'pendente' END AS regra_agregacao
 FROM fabrica_racao.diario_fabrica_indicadores_atuais d
 UNION ALL
 SELECT d.empresa_codigo,d.unidade_codigo,d.planta_codigo,d.turno,d.data_referencia,
 'produto:'||d.produto_codigo,'producao_produto',d.produto_descricao,d.unidade_origem,
 d.quantidade,d.importado_em,'soma'
 FROM fabrica_racao.diario_fabrica_produtos_atuais d
 UNION ALL
 SELECT d.empresa_codigo,d.unidade_codigo,d.planta_codigo,d.turno,d.data_referencia,
 'consumo_mp:'||d.item_codigo,'consumo_mp',d.item_descricao,d.unidade_origem,
 d.quantidade,d.importado_em,'soma'
 FROM fabrica_racao.diario_fabrica_consumo_mp_atual d
 UNION ALL
 SELECT d.empresa_codigo,d.unidade_codigo,d.planta_codigo,d.turno,d.data_referencia,
 'calculado:balanca:movimento_racao','transporte','Movimento de Ração (Saída − Retorno/Devolução)','Ton',
 sum(CASE WHEN indicador_codigo IN ('devolucoes','sobra_de_racao') THEN -valor ELSE valor END)::numeric(24,8),
 max(importado_em),'soma'
 FROM fabrica_racao.diario_fabrica_indicadores_atuais d
 WHERE secao='balanca' AND indicador_codigo IN ('tranferencias_filiais','remessa_p_integracao','devolucoes','sobra_de_racao')
 GROUP BY d.empresa_codigo,d.unidade_codigo,d.planta_codigo,d.turno,d.data_referencia;

CREATE OR REPLACE FUNCTION fabrica_racao.diario_fabrica_consulta_bi(
 p_anos integer[],p_meses integer[],p_dias integer[],p_unidades text[],
 p_agrupamento text,p_padrao boolean,p_grupos text[],p_linhas text[]
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER AS $df$
DECLARE result jsonb;
BEGIN
 -- Mantém resposta e cálculo existentes da tela, sem ampliar sua carga inicial.
 IF p_grupos IS NULL AND p_linhas IS NULL THEN
  RETURN fabrica_racao.diario_fabrica_painel_bi(p_anos,p_meses,p_dias,p_unidades,p_agrupamento,p_padrao);
 END IF;
 WITH janela AS (
  SELECT max(periodo_fim) ultima FROM fabrica_racao.diario_fabrica_cargas
  WHERE empresa_codigo='1' AND unidade_codigo='53' AND planta_codigo='3' AND turno='Todos'
 ), base AS MATERIALIZED (
  SELECT s.* FROM fabrica_racao.diario_fabrica_series_bi s CROSS JOIN janela j
  WHERE empresa_codigo='1' AND unidade_codigo='53' AND planta_codigo='3' AND turno='Todos'
  AND (p_grupos IS NULL OR 'todos'=ANY(p_grupos) OR grupo=ANY(p_grupos))
  AND (p_linhas IS NULL OR id=ANY(p_linhas))
  -- Limites diretos de data permitem aproveitar índices nas fontes diárias.
  AND (p_anos IS NULL OR (data_referencia>=make_date((SELECT min(y) FROM unnest(p_anos)y),1,1)
    AND data_referencia<make_date((SELECT max(y)+1 FROM unnest(p_anos)y),1,1)))
  AND (p_anos IS NULL OR extract(year FROM data_referencia)::int=ANY(p_anos))
  AND (cardinality(p_anos)<>1 OR cardinality(p_meses)<>1 OR p_anos IS NULL OR p_meses IS NULL
   OR (data_referencia>=make_date(p_anos[1],p_meses[1],1)
    AND data_referencia<make_date(p_anos[1],p_meses[1],1)+interval '1 month'))
  AND (p_meses IS NULL OR extract(month FROM data_referencia)::int=ANY(p_meses))
  AND (p_dias IS NULL OR extract(day FROM data_referencia)::int=ANY(p_dias))
  AND (p_unidades IS NULL OR unidade_codigo=ANY(p_unidades))
  AND (NOT p_padrao OR (data_referencia>=date_trunc('month',j.ultima)::date AND data_referencia<date_trunc('month',j.ultima)::date+interval '1 month'))
 ), periodos AS (
  SELECT DISTINCT date_trunc(CASE p_agrupamento WHEN 'semana' THEN 'week' WHEN 'mes' THEN 'month' ELSE 'day' END,data_referencia)::date periodo FROM base
 ), agrupado AS (
  SELECT id,date_trunc(CASE p_agrupamento WHEN 'semana' THEN 'week' WHEN 'mes' THEN 'month' ELSE 'day' END,data_referencia)::date periodo,
   CASE WHEN min(regra_agregacao)='soma' OR p_agrupamento='dia' THEN sum(valor) END valor
  FROM base GROUP BY 1,2
 ), linhas AS (
  SELECT id,grupo,max(descricao) descricao,max(unidade) unidade,min(regra_agregacao) regra,
   avg(valor) media_diaria,count(valor) dias_com_valor,
   CASE WHEN min(regra_agregacao)='soma' THEN sum(valor) END total
  FROM base GROUP BY id,grupo
 ) SELECT jsonb_build_object('contrato','diario-fabrica-series-v1','agrupamento',p_agrupamento,
  'ultima_importacao',(SELECT max(importado_em) FROM base),
  'periodos',coalesce((SELECT jsonb_agg(periodo ORDER BY periodo) FROM periodos),'[]'::jsonb),
  'linhas',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'grupo',l.grupo,'descricao',l.descricao,'unidade',l.unidade,
   'regra_agregacao',l.regra,'media_diaria',l.media_diaria,'dias_com_valor',l.dias_com_valor,'total',l.total,
   'valores',coalesce((SELECT jsonb_object_agg(a.periodo::text,a.valor) FROM agrupado a WHERE a.id=l.id),'{}'::jsonb)) ORDER BY l.grupo,l.id) FROM linhas l),'[]'::jsonb),
  'avisos',jsonb_build_array('Séries com regra pendente não possuem total ou consolidação semanal/mensal. Média diária é descritiva; não representa razão ponderada. Totais gerais e detalhamentos não devem ser somados entre si. Saldos não são movimentos diários.')
 ) INTO result;
 RETURN result;
END;
$df$;
COMMIT;
