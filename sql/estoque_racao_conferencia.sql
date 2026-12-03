SELECT id,origem,empresa_codigo,unidade_codigo,armazem_codigo,periodo_inicio,periodo_fim,
 extraido_em,conferencia->>'movimentos' movimentos,unidade_peso
FROM fabrica_racao.estoque_racao_cargas ORDER BY id DESC;

-- Esperado: inicial 117660.79, variação -87280.41, final 30380.38.
SELECT produto_codigo,produto_descricao,data_referencia,saldo_inicial,variacao,saldo_final
FROM fabrica_racao.estoque_racao_dias_atuais
WHERE empresa_codigo='1' AND unidade_codigo='53' AND armazem_codigo='153'
 AND data_referencia=DATE '2026-11-30' ORDER BY produto_codigo;

-- Esperado: nenhuma linha.
SELECT * FROM fabrica_racao.estoque_racao_dias_atuais
WHERE saldo_inicial+variacao<>saldo_final;
