-- Se PGUSER da API for granjabiadmin, executar com o responsável pelo banco.
BEGIN;
GRANT USAGE ON SCHEMA fabrica_racao TO granjabiadmin;
GRANT SELECT ON fabrica_racao.diario_fabrica_cargas,fabrica_racao.diario_fabrica_posicoes_mp,
 fabrica_racao.diario_fabrica_series_bi,fabrica_racao.diario_fabrica_consumo_mp_atual,
 fabrica_racao.diario_fabrica_consumo_mp_diario TO granjabiadmin;
GRANT EXECUTE ON FUNCTION fabrica_racao.diario_fabrica_alcance_bi(integer[],integer[],integer[],text,boolean) TO granjabiadmin;
COMMIT;
