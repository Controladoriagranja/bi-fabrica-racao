-- Executar fora de transação, com responsável pelo banco. Índice sem bloquear escrita.
-- Não altera dados nem permissões. Avaliar os índices já existentes antes de executar.
CREATE INDEX CONCURRENTLY IF NOT EXISTS producao_formula_ordens_bi_periodo
ON fabrica_racao.producao_formula_ordens
((ltrim(empresa_codigo,'0')),(ltrim(unidade_codigo,'0')),data_producao DESC,id);
-- A chave única (ordem_id,posicao_item) original já atende o vínculo dos ingredientes.
