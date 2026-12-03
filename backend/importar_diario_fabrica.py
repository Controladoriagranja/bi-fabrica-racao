"""Importação manual de XLSX wfr800r. Não acessa Agrosys nem agenda robôs.

Sem --aplicar, valida e gera SQL completo para o responsável pelo banco.
Com --aplicar, usa exclusivamente as variáveis PG* já configuradas no backend.
"""
import argparse
import hashlib
import json
import os
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import openpyxl

ORIGEM = 'diario_da_fabrica'
VERSAO = 'wfr800r-v1'
SCHEMA = 'fabrica_racao'
TABLES = {
    'indicadores_diarios': ('data_referencia', 'secao', 'indicador_codigo', 'descricao_origem', 'unidade_origem', 'valor', 'celula_origem'),
    'producao_produtos_diaria': ('data_referencia', 'produto_codigo', 'produto_descricao', 'descricao_origem', 'unidade_origem', 'quantidade', 'celula_origem'),
    'consumo_mp_diario': ('data_referencia', 'item_codigo', 'item_descricao', 'grupo_origem', 'unidade_origem', 'quantidade', 'celula_origem'),
    'posicoes_mp': ('item_codigo', 'item_descricao', 'grupo_origem', 'unidade_origem', 'disponivel', 'em_compra', 'alcance_estoque_dias', 'alcance_estoque_compra_dias', 'data_posicao', 'linha_origem'),
    'resumos_origem': ('tipo_serie', 'secao', 'serie_codigo', 'descricao_origem', 'unidade_origem', 'media_origem', 'total_origem', 'celula_media', 'celula_total'),
}
SECTIONS = {
    'dados producao': 'producao', 'indicadores': 'indicadores',
    'transportes racao': 'transporte', 'movimento balanca': 'balanca',
    'producao produto': 'produtos',
}


def key(value):
    text = unicodedata.normalize('NFKD', str(value or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '_', text).strip('_')


def number(value, coordinate):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f'{coordinate}: número tipado esperado, encontrado {value!r}')
    result = Decimal(str(value))
    if not result.is_finite() or abs(result) >= Decimal('1e16') or result != result.quantize(Decimal('.00000001')):
        raise ValueError(f'{coordinate}: número fora da precisão numeric(24,8)')
    return result


def day(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        match = re.match(r'^(\d{2}/\d{2}/\d{2})(?:_x000d_|\s|$)', value)
        if match:
            return datetime.strptime(match[1], '%d/%m/%y').date()
        try:
            return datetime.fromisoformat(value).date()
        except ValueError:
            pass
    return None


def code(value):
    if isinstance(value, int):
        return str(value)
    if isinstance(value, str) and value.strip():
        return value.strip()
    raise ValueError('Código obrigatório ausente ou inválido')


def raw_json(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    raise TypeError(type(value).__name__)


def dump(value):
    return json.dumps(value, ensure_ascii=False, default=raw_json, allow_nan=False)


def parse(path):
    """Lê células como dados; textos do arquivo nunca são executados."""
    book = openpyxl.load_workbook(path, data_only=False)
    if len(book.worksheets) != 1:
        raise ValueError('Esperada uma única aba do relatório wfr800r')
    sheet = book.active
    if key(sheet['A1'].value) != 'resumo_gerencial_da_fabrica_de_racao' or sheet['B2'].value != 'Agrosys - wfr800r':
        raise ValueError('Arquivo não é o Resumo Gerencial wfr800r esperado')
    if any(cell.data_type in ('f', 'e') for row in sheet for cell in row):
        raise ValueError('Há fórmula ou erro Excel; revisar a origem antes de importar')
    inicio, fim = day(sheet['A7'].value), day(sheet['B7'].value)
    if not inicio or not fim or inicio > fim or sheet['C7'].value != 'DIA':
        raise ValueError('Período ou consolidação diferente de DIA')
    rows = list(sheet.iter_rows())
    scope_row = next((row[0].row + 1 for row in rows if row[0].value == 'Planta' and row[2].value == 'Empresa' and row[4].value == 'Unidade'), None)
    if not scope_row:
        raise ValueError('Sem identificação explícita de empresa/unidade/planta; carga recusada')
    scope = [sheet.cell(scope_row, c).value for c in range(1, 7)]
    extraido = datetime.strptime(sheet['B1'].value, '%d/%m/%Y - %H:%M').replace(tzinfo=timezone(timedelta(hours=-3)))
    meta = dict(origem=ORIGEM, empresa_codigo=code(scope[2]), unidade_codigo=code(scope[4]), planta_codigo=code(scope[0]),
                empresa_descricao=scope[3], unidade_descricao=scope[5], planta_descricao=scope[1],
                turno=str(sheet['D7'].value), programa='wfr800r', periodo_inicio=inicio, periodo_fim=fim,
                extraido_em=extraido, arquivo_origem=Path(path).name,
                sha256_origem=hashlib.sha256(Path(path).read_bytes()).hexdigest(), versao_tratamento=VERSAO)
    if any(not meta[k] for k in ('empresa_descricao', 'unidade_descricao', 'planta_descricao')) or sheet['D7'].value is None:
        raise ValueError('Escopo incompleto')
    result = {name: [] for name in TABLES}
    audit, warnings = [], []
    section, dates, media_col, total_col, group = None, {}, None, None, None
    recognized = set()
    for row in rows:
        r = row[0].row
        audit.extend({'celula': c.coordinate, 'tipo': c.data_type, 'valor': c.value, 'formato': c.number_format} for c in row if c.value is not None)
        label = row[0].value
        normalized = key(label).replace('_', ' ')
        is_mp_header = label == 'Grupo' and sheet.cell(r, 2).value == 'Codigo' and sheet.cell(r, 3).value == 'Item'
        if normalized in SECTIONS or is_mp_header:
            section = 'consumo_mp' if is_mp_header else SECTIONS[normalized]
            recognized.add(section)
            dates = {c.column: day(c.value) for c in row if day(c.value)}
            expected = {inicio + timedelta(days=i) for i in range((fim-inicio).days+1)}
            if set(dates.values()) != expected or len(dates) != len(expected):
                raise ValueError(f'Linha {r}: datas ausentes, repetidas ou fora do período')
            media_col = next((c.column for c in row if key(c.value) in ('media_media', 'media')), None)
            total_col = next((c.column for c in row if key(c.value) in ('total', 'total_x000d_consumo')), None)
            if not media_col or not total_col:
                raise ValueError(f'Linha {r}: colunas de média/total não reconhecidas')
            if is_mp_header:
                mp_cols = {key(c.value): c.column for c in row if c.column not in dates and c.value is not None}
                for required in ['disponivel', 'em_compra', 'alcance_x000d_es_dia', 'alcance_x000d_es_co_dia']:
                    if required not in mp_cols:
                        raise ValueError(f'Coluna de posição não reconhecida: {required}')
            continue
        if not section or all(c.value is None for c in row):
            continue
        if label == 'CONSUMO DE MATERIA PRIMA':
            section = None
            continue
        if section == 'consumo_mp':
            if row[1].value is None:
                raise ValueError(f'Linha {r}: linha de matéria-prima sem código')
            group = str(label) if label is not None else group
            if not group or not row[2].value or not row[3].value:
                raise ValueError(f'Linha {r}: matéria-prima sem grupo, descrição ou unidade')
            item, description, unit = code(row[1].value), row[2].value, row[3].value
            for col, dt in dates.items():
                c = sheet.cell(r, col)
                result['consumo_mp_diario'].append((dt, item, description, group, unit, number(c.value,c.coordinate), c.coordinate))
            vals = []
            for name in ('disponivel','em_compra','alcance_x000d_es_dia','alcance_x000d_es_co_dia'):
                c = sheet.cell(r, mp_cols[name]); vals.append(number(c.value, c.coordinate))
            result['posicoes_mp'].append((item, description, group, unit, *vals, None, r))
            kind, serie, original_label = 'consumo_mp', item, description
        elif label is None:
            raise ValueError(f'Linha {r}: valores sem descrição')
        else:
            unit = row[1].value
            if section == 'produtos' and label != 'Total':
                match = re.fullmatch(r'(\d+)-(.+)', str(label))
                if not match:
                    raise ValueError(f'Linha {r}: código/descrição de produto não reconhecidos')
                serie, description = match.groups()
                for col, dt in dates.items():
                    c = sheet.cell(r, col)
                    result['producao_produtos_diaria'].append((dt, serie, description, label, unit, number(c.value,c.coordinate), c.coordinate))
                kind, original_label = 'produto', label
            else:
                serie = key(label)
                for col, dt in dates.items():
                    c = sheet.cell(r, col)
                    result['indicadores_diarios'].append((dt, section, serie, label, unit, number(c.value,c.coordinate), c.coordinate))
                kind, original_label = 'indicador', label
        cm, ct = sheet.cell(r, media_col), sheet.cell(r, total_col)
        avg, total = number(cm.value, cm.coordinate), number(ct.value, ct.coordinate)
        result['resumos_origem'].append((kind, section, serie, original_label, unit, avg, total, cm.coordinate, ct.coordinate))
        values = [number(sheet.cell(r,c).value,sheet.cell(r,c).coordinate) for c in dates]
        # Somente séries aditivas comprovadas. Taxas/médias não são somadas.
        additive = kind in ('produto','consumo_mp') or (section=='producao' and serie=='producao') or (section=='produtos' and serie=='total') or (section=='transporte' and serie in ('numero_viagens','distancia_ida_volta','toneladas_transportadas','frete_racao','valor_nf_remessas_transferencias_devolucoes_final_transi')) or section=='balanca'
        if additive and total is not None:
            calculated = sum((v for v in values if v is not None), Decimal(0))
            if calculated != total:
                warnings.append({'secao': section, 'serie': serie, 'soma_dias': str(calculated), 'total_origem': str(total), 'diferenca': str(calculated-total), 'celula_total': ct.coordinate})
    if recognized != {'producao','indicadores','transporte','balanca','produtos','consumo_mp'}:
        raise ValueError('Seções obrigatórias ausentes; arquivo vazio/incompleto recusado')
    for name, data in result.items():
        cols = TABLES[name]
        keys = {'indicadores_diarios': (0,1,2), 'producao_produtos_diaria': (0,1), 'consumo_mp_diario': (0,1), 'posicoes_mp': (0,), 'resumos_origem': (0,1,2)}[name]
        identities = [tuple(row[i] for i in keys) for row in data]
        if len(set(identities)) != len(identities):
            raise ValueError(f'{name}: chave repetida; carga recusada, sem descartar duplicatas')
        if any(len(row)!=len(cols) for row in data):
            raise ValueError('Estrutura de tratamento inconsistente')
    meta['conferencia'] = {'contagens': {name:len(data) for name,data in result.items()}, 'divergencias_origem':warnings,
                           'periodo': [inicio.isoformat(),fim.isoformat()], 'posicao_estoque_data_confirmada':False,
                           'regras': ['Vazio preservado como NULL','Unidades e percentuais da origem sem conversão','Plano/real não inferidos','Médias e totais separados dos dias']}
    meta['dados_origem'] = {'aba':sheet.title, 'celulas':audit}
    return meta, result


def literal(value):
    if value is None:
        return 'NULL'
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, int):
        return str(value)
    if isinstance(value, (dict,list)):
        value = dump(value)
    if isinstance(value,(date,datetime)):
        value = value.isoformat()
    return "'" + str(value).replace("'", "''") + "'"


def load_sql(meta):
    """SQL portátil para Adminer/psql, idempotente e sem dados secretos."""
    cols = tuple(meta)
    scope = ':'.join(meta[k] for k in ('empresa_codigo','unidade_codigo','planta_codigo','turno'))
    out = ["SET LOCAL standard_conforming_strings=on;", "SET LOCAL lock_timeout='15s';", "SET LOCAL statement_timeout='120s';",
           'SELECT pg_advisory_xact_lock(hashtextextended('+literal(ORIGEM+':'+scope)+',0));',
           f'INSERT INTO {SCHEMA}.diario_fabrica_cargas ({",".join(cols)}) VALUES ({",".join(literal(meta[c]) for c in cols)}) ON CONFLICT DO NOTHING;',
           'CREATE TEMP TABLE df_carga ON COMMIT DROP AS SELECT id FROM '+SCHEMA+'.diario_fabrica_cargas WHERE '+
           ' AND '.join(f'{c}={literal(meta[c])}' for c in ('origem','empresa_codigo','unidade_codigo','planta_codigo','turno','sha256_origem','versao_tratamento'))+';']
    return '\n'.join(out)


def typed_literal(value, col):
    if col in ('data_referencia','data_posicao'):
        return literal(value)+'::date'
    if col in ('valor','quantidade','disponivel','em_compra','alcance_estoque_dias','alcance_estoque_compra_dias','media_origem','total_origem'):
        return literal(value)+'::numeric'
    if col == 'linha_origem':
        return literal(value)+'::integer'
    return literal(value)+'::text'


def build_sql(meta, data):
    # Tipagem explícita em VALUES evita que colunas inteiramente vazias virem text.
    sql = load_sql(meta)
    for name, rows in data.items():
        cols=TABLES[name]
        for offset in range(0,len(rows),200):
            values=',\n'.join('('+','.join(typed_literal(v,c) for v,c in zip(row,cols))+')' for row in rows[offset:offset+200])
            sql+=f'\nINSERT INTO {SCHEMA}.diario_fabrica_{name} (carga_id,{",".join(cols)}) SELECT df_carga.id,v.* FROM df_carga CROSS JOIN (VALUES {values}) AS v({",".join(cols)}) ON CONFLICT DO NOTHING;'
    checks = ' OR '.join(f'(SELECT count(*) FROM {SCHEMA}.diario_fabrica_{name} WHERE carga_id=(SELECT id FROM df_carga))<>{len(rows)}' for name,rows in data.items())
    sql+="\nDO $df_check$ BEGIN IF "+checks+" THEN RAISE EXCEPTION 'Conferencia de contagens falhou; carga cancelada'; END IF; END $df_check$;"
    return sql


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('arquivo',type=Path)
    parser.add_argument('--saida',required=True,type=Path,help='Pasta local privada dos artefatos da carga, fora de arquivos publicados do site')
    parser.add_argument('--aplicar',action='store_true',help='Aplicar no banco usando PGHOST/PGDATABASE/PGUSER/PGPASSWORD existentes')
    args=parser.parse_args()
    meta,data=parse(args.arquivo)
    schema=(Path(__file__).resolve().parents[1]/'sql'/'diario_da_fabrica.sql').read_text(encoding='utf-8')
    sql='-- Carga gerada do XLSX validado. Não contém credenciais.\nBEGIN;\n'+schema+'\n'+build_sql(meta,data)+'\nCOMMIT;\n'
    args.saida.mkdir(parents=True,exist_ok=True)
    (args.saida/'01_importar_diario_da_fabrica.sql').write_text(sql,encoding='utf-8')
    report={k:v for k,v in meta.items() if k!='dados_origem'}
    (args.saida/'CONFERENCIA.json').write_text(dump(report)+'\n',encoding='utf-8')
    print(dump(report))
    if args.aplicar:
        import psycopg
        required=('PGHOST','PGDATABASE','PGUSER','PGPASSWORD')
        if not all(os.getenv(k) for k in required):
            raise SystemExit('SQL preparado. Aplicação não executada: falta configuração PG* do responsável pelo banco.')
        if os.getenv('PGDATABASE')!='bi_granja' or os.getenv('PGUSER','').lower()=='granjabiadmin':
            raise SystemExit('SQL preparado. Use bi_granja e um usuário de carga autorizado; granjabiadmin continua somente leitura.')
        with psycopg.connect(connect_timeout=5,application_name='Diario da Fabrica - importacao manual') as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT current_database(),current_user,current_setting('transaction_read_only')")
                database,user,readonly=cur.fetchone()
                if database!='bi_granja' or user.lower()=='granjabiadmin' or readonly=='on':
                    raise SystemExit('Conexão sem autorização de carga; não foram efetuadas alterações.')
                conn.commit()
                cur.execute(sql,prepare=False)
        print('Carga confirmada pelo PostgreSQL.')
    else:
        print('SQL gerado e validado localmente. Banco não alterado; aplicar o SQL com o responsável pelo banco.')


if __name__=='__main__':
    main()
