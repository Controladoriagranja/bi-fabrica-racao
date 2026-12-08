-- Executar como proprietario/administrador, apos importar a planilha.
-- O usuario da API continua exclusivamente de leitura.
GRANT USAGE ON SCHEMA fabrica_racao TO granjabiadmin;
GRANT SELECT ON fabrica_racao.paradas_producao_cargas,
 fabrica_racao.paradas_producao_ocorrencias,
 fabrica_racao.paradas_producao_cobertura_atual,
 fabrica_racao.paradas_producao_ocorrencias_atuais,
 fabrica_racao.paradas_producao_dias_atuais TO granjabiadmin;
