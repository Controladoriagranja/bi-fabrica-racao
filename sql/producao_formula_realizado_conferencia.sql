-- Somente leitura. Executar após instalar as views, com a conexão do backend.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT * FROM fabrica_racao.producao_formula_contexto_bi;

-- No recorte do teste de novembro/2026: 6.839 ordens e 81.650 linhas de ingredientes.
-- Não somar quantidade_ordens das cargas: as duas importações são revisões.
WITH base AS (
 SELECT * FROM fabrica_racao.producao_formula_ordens
 WHERE ltrim(empresa_codigo,'0')='1' AND ltrim(unidade_codigo,'0')='53'
 AND data_producao BETWEEN DATE '2026-11-01' AND DATE '2026-11-30'
), tela AS (
 SELECT * FROM fabrica_racao.producao_formula_realizado_bi
 WHERE data_producao BETWEEN DATE '2026-11-01' AND DATE '2026-11-30'
)
SELECT (SELECT count(*) FROM base) AS ordens_banco,
       (SELECT count(*) FROM tela) AS ordens_tela,
       (SELECT count(*) FROM fabrica_racao.producao_formula_ingredientes i JOIN base o ON o.id=i.ordem_id) AS ingredientes_banco,
       (SELECT sum(jsonb_array_length(ingredientes)) FROM tela) AS ingredientes_tela,
       (SELECT sum(peso_bruto) FROM base)-(SELECT sum(peso_bruto) FROM tela) AS diferenca_peso_bruto,
       (SELECT sum(peso_liquido) FROM base)-(SELECT sum(peso_liquido) FROM tela) AS diferenca_peso_liquido;

-- Uso por ingrediente sem somar novamente os pesos das ordens.
SELECT i.codigo_item,i.ingrediente,sum(i.quantidade_formula) AS formula_origem,
       sum(i.quantidade_calculo) AS calculo_origem,sum(i.uso_kg) AS realizado_kg,
       sum(i.diferenca_kg) AS diferenca_kg_origem
FROM fabrica_racao.producao_formula_ingredientes i
JOIN fabrica_racao.producao_formula_ordens o ON o.id=i.ordem_id
WHERE ltrim(o.empresa_codigo,'0')='1' AND ltrim(o.unidade_codigo,'0')='53'
AND o.data_producao BETWEEN DATE '2026-11-01' AND DATE '2026-11-30'
GROUP BY i.codigo_item,i.ingrediente ORDER BY realizado_kg DESC;
COMMIT;
