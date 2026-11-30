-- Executar no backend/PostgreSQL bi_granja com a rotina de implantação existente.
-- Não executa robôs, não altera as tabelas importadas e não muda permissões.
-- Duas views de leitura, descobertas pela API /api/portal/fabrica_racao/dados/{view}.
BEGIN;

CREATE OR REPLACE VIEW fabrica_racao.producao_formula_contexto_bi AS
WITH ordens AS (
  SELECT count(*)::bigint AS ordens, min(data_producao) AS inicio,
         max(data_producao) AS fim, max(atualizado_em) AS atualizado_em,
         sum(peso_bruto) AS peso_bruto, sum(peso_liquido) AS peso_liquido,
         sum(batches) AS batches
  FROM fabrica_racao.producao_formula_ordens
  WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
), itens AS (
  SELECT count(*)::bigint AS ingredientes, sum(i.quantidade_formula) AS quantidade_formula,
         sum(i.quantidade_calculo) AS quantidade_calculo, sum(i.uso_kg) AS uso_kg,
         sum(i.diferenca_kg) AS diferenca_kg
  FROM fabrica_racao.producao_formula_ingredientes i
  JOIN fabrica_racao.producao_formula_ordens o ON o.id=i.ordem_id
  WHERE ltrim(o.empresa_codigo,'0')='1' AND ltrim(o.unidade_codigo,'0')='53'
), carga AS (
  SELECT id, criado_em, periodo_inicio, periodo_fim
  FROM fabrica_racao.producao_formula_cargas
  WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
  ORDER BY criado_em DESC,id DESC LIMIT 1
)
SELECT 'producao-formula-v1'::text AS contrato, '1'::text AS empresa_codigo,
       '53'::text AS unidade_codigo, o.*, i.*,
       c.id::text AS ultima_carga_id, c.criado_em AS importado_em,
       c.periodo_inicio AS relatorio_inicio, c.periodo_fim AS relatorio_fim,
       md5(concat_ws('|',o.ordens,o.inicio,o.fim,o.atualizado_em,
           o.peso_bruto,o.peso_liquido,o.batches,i.ingredientes,
           i.quantidade_formula,i.quantidade_calculo,i.uso_kg,i.diferenca_kg,
           c.id,c.criado_em)) AS versao_dados
FROM ordens o CROSS JOIN itens i LEFT JOIN carga c ON true;

CREATE OR REPLACE VIEW fabrica_racao.producao_formula_realizado_bi AS
SELECT o.id AS _ordem, o.carga_id AS _carga_id, o.id::text AS ordem_id,
       o.empresa_codigo,o.unidade_codigo,o.data_producao,o.ordem_producao,
       o.codigo_formula_ordem,o.sequencia_ordem,o.produto_produzido,
       o.batches,o.peso_bruto,o.peso_liquido,o.percentual_quebra,
       o.percentual_quebra_real,o.diferenca_ordem,o.atualizado_em,
       coalesce(it.ingredientes,'[]'::jsonb) AS ingredientes
FROM fabrica_racao.producao_formula_ordens o
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object(
    'id',i.id::text,'posicao_item',i.posicao_item,
    'codigo_formula_item',i.codigo_formula_item,'sequencia_item',i.sequencia_item,
    'codigo_item',i.codigo_item,'ingrediente',i.ingrediente,
    'quantidade_formula',i.quantidade_formula,'quantidade_calculo',i.quantidade_calculo,
    'uso_kg',i.uso_kg,'percentual_uso',i.percentual_uso,
    'diferenca_kg',i.diferenca_kg,'diferenca_percentual',i.diferenca_percentual
  ) ORDER BY i.posicao_item,i.id) AS ingredientes
  FROM fabrica_racao.producao_formula_ingredientes i WHERE i.ordem_id=o.id
) it ON true
WHERE ltrim(o.empresa_codigo,'0')='1' AND ltrim(o.unidade_codigo,'0')='53';

COMMENT ON VIEW fabrica_racao.producao_formula_realizado_bi IS
  'BI: uma linha por ordem, ingredientes aninhados sem multiplicar os pesos; percentuais em pontos percentuais da origem.';
COMMIT;
