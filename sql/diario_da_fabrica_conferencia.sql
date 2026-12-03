-- Somente leitura. Conferir após executar o arquivo completo da carga.
SELECT id, origem, empresa_codigo, unidade_codigo, planta_codigo, turno,
       periodo_inicio, periodo_fim, extraido_em, importado_em,
       conferencia -> 'contagens' AS contagens,
       conferencia -> 'divergencias_origem' AS divergencias
FROM fabrica_racao.diario_fabrica_cargas
WHERE empresa_codigo='1' AND unidade_codigo='53' AND planta_codigo='3'
ORDER BY extraido_em DESC, id DESC;

-- 20.804,10: soma dos valores diários impressos, sem ajustar para o total.
SELECT sum(valor) AS producao_soma_dias_ton,
       count(*) AS dias, count(valor) AS dias_com_valor
FROM fabrica_racao.diario_fabrica_indicadores_atuais
WHERE empresa_codigo='1' AND unidade_codigo='53' AND planta_codigo='3'
  AND turno='Todos' AND secao='producao' AND indicador_codigo='producao'
  AND data_referencia BETWEEN DATE '2026-11-01' AND DATE '2026-11-30';

-- 20.804,12: total informado no próprio relatório. Comparar, não somar aos dias.
SELECT c.id AS carga_id, r.media_origem, r.total_origem, r.celula_total
FROM fabrica_racao.diario_fabrica_resumos_origem r
JOIN fabrica_racao.diario_fabrica_cargas c ON c.id=r.carga_id
WHERE c.empresa_codigo='1' AND c.unidade_codigo='53' AND c.planta_codigo='3'
  AND c.turno='Todos' AND c.periodo_inicio=DATE '2026-11-01'
  AND c.periodo_fim=DATE '2026-11-30'
  AND r.tipo_serie='indicador' AND r.secao='producao' AND r.serie_codigo='producao'
ORDER BY c.extraido_em DESC, c.id DESC;

-- Sem data do saldo comprovada. Não interpretar como estoque de fechamento.
SELECT p.item_codigo, p.item_descricao, p.disponivel, p.em_compra,
       p.data_posicao, c.extraido_em, c.periodo_inicio, c.periodo_fim
FROM fabrica_racao.diario_fabrica_posicoes_mp p
JOIN fabrica_racao.diario_fabrica_cargas c ON c.id=p.carga_id
WHERE c.id=(SELECT id FROM fabrica_racao.diario_fabrica_cargas
 WHERE empresa_codigo='1' AND unidade_codigo='53' AND planta_codigo='3' AND turno='Todos'
 ORDER BY extraido_em DESC,id DESC LIMIT 1)
ORDER BY p.item_codigo;
