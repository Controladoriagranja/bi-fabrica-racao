"""Valida o tratamento contra o XLSX original; não conecta ao banco real."""
import importlib.util
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path
import openpyxl

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('diario',root/'backend'/'importar_diario_fabrica.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
path=Path(sys.argv[1])
meta,data=module.parse(path)
sheet=openpyxl.load_workbook(path,data_only=True).active
assert meta['origem']=='diario_da_fabrica'
assert (meta['empresa_codigo'],meta['unidade_codigo'],meta['planta_codigo'])==('1','53','3')
assert meta['periodo_inicio']==date(2026,11,1) and meta['periodo_fim']==date(2026,11,30)
assert {k:len(v) for k,v in data.items()}=={'indicadores_diarios':1020,'producao_produtos_diaria':150,'consumo_mp_diario':1260,'posicoes_mp':42,'resumos_origem':81}
for name,value_index in [('indicadores_diarios',5),('producao_produtos_diaria',5),('consumo_mp_diario',5)]:
    for row in data[name]:
        cell=sheet[row[-1]]
        expected=None if cell.value is None else Decimal(str(cell.value))
        assert row[value_index]==expected,(name,cell.coordinate)
        assert date(2026,11,1)<=row[0]<=date(2026,11,30)
assert all(row[5] is None for row in data['indicadores_diarios'] if row[1]=='indicadores')
assert sum(row[5] is not None for row in data['consumo_mp_diario'])==725
assert sum((row[5] for row in data['indicadores_diarios'] if row[1:3]==('producao','producao') and row[5] is not None),Decimal(0))==Decimal('20804.10')
total=next(r[6] for r in data['resumos_origem'] if r[0:3]==('indicador','producao','producao'))
assert total==Decimal('20804.12')
assert all(row[8] is None for row in data['posicoes_mp'])
assert next(row[4] for row in data['posicoes_mp'] if row[0]=='118095')==0
assert any(row[4] is None for row in data['posicoes_mp'])
assert len(meta['conferencia']['divergencias_origem'])==8
assert module.literal("x'; DELETE FROM tabela; --")=="'x''; DELETE FROM tabela; --'"
assert module.typed_literal(None,'valor')=='NULL::numeric'
assert module.typed_literal(None,'data_posicao')=='NULL::date'
try:module.number('12,30','A1')
except ValueError:pass
else:raise AssertionError('Texto numérico não tipado foi aceito')
if len(sys.argv)>2:
    try:module.parse(Path(sys.argv[2]))
    except ValueError as error:assert 'identificação' in str(error)
    else:raise AssertionError('Relatório vazio/sem escopo aceito')
print('PASS: todos os valores diários conferidos célula a célula; NULL/zero, período, escopo, origem, estoque sem data inferida e oito divergências preservadas.')
