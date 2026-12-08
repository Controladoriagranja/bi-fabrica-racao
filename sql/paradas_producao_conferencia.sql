SELECT id,origem,empresa_codigo,unidade_codigo,periodo_inicio,periodo_fim,
 extraido_em,conferencia->>'ocorrencias' ocorrencias,conferencia->>'total_minutos' minutos
FROM fabrica_racao.paradas_producao_cargas ORDER BY id DESC;

-- Novembro/2026: 232 ocorrencias, 8901 minutos (148h21).
SELECT count(*) ocorrencias,sum(minutos) minutos
FROM fabrica_racao.paradas_producao_ocorrencias_atuais
WHERE empresa_codigo='1' AND unidade_codigo='53'
AND data_referencia BETWEEN DATE '2026-11-01' AND DATE '2026-11-30';

-- EXTERNA: 7 / 262. INTERNA: 174 / 5357. MANUTENCAO: 51 / 3282.
SELECT causa_original,count(*) ocorrencias,sum(minutos) minutos
FROM fabrica_racao.paradas_producao_ocorrencias_atuais
WHERE empresa_codigo='1' AND unidade_codigo='53'
AND data_referencia BETWEEN DATE '2026-11-01' AND DATE '2026-11-30'
GROUP BY causa_original ORDER BY minutos DESC;

SELECT data_referencia,ocorrencias,minutos
FROM fabrica_racao.paradas_producao_dias_atuais
WHERE empresa_codigo='1' AND unidade_codigo='53'
AND data_referencia BETWEEN DATE '2026-11-01' AND DATE '2026-11-30'
ORDER BY data_referencia;
