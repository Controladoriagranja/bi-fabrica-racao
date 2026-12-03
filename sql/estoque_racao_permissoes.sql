-- Executar com o responsável pelo banco, se PGUSER da API for granjabiadmin.
-- Somente leitura; não concede INSERT, UPDATE, DELETE ou CREATE.
BEGIN;
GRANT USAGE ON SCHEMA fabrica_racao TO granjabiadmin;
GRANT SELECT ON fabrica_racao.estoque_racao_cargas,
 fabrica_racao.estoque_racao_movimentos,fabrica_racao.estoque_racao_dias_atuais TO granjabiadmin;
GRANT EXECUTE ON FUNCTION fabrica_racao.estoque_racao_painel_bi(integer[],integer[],integer[],text,boolean) TO granjabiadmin;
COMMIT;
