"""Prepara carga manual de paradas wfr094r. Nao conecta ao banco nem executa robos."""
import argparse
import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path
import openpyxl


def literal(value):
    if value is None:
        return 'NULL'
    if isinstance(value, (int, Decimal)):
        return str(value)
    if isinstance(value, (date, time, datetime)):
        value = value.isoformat()
    return "'" + str(value).replace("'", "''") + "'"


def clock(value):
    if isinstance(value, timedelta):
        seconds = value.total_seconds()
        if seconds != int(seconds) or not 0 <= seconds < 86400:
            raise ValueError('Horario fora do intervalo diario')
        return time(int(seconds)//3600, int(seconds)//60 % 60, int(seconds) % 60)
    if isinstance(value, time):
        return value
    raise ValueError('Horario sem tipo reconhecido')


def minutes(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError('Tempo nao numerico')
    result = Decimal(str(value))
    if not result.is_finite() or not 0 <= result < Decimal('1e16') or result != result.quantize(Decimal('.00000001')):
        raise ValueError('Tempo invalido')
    return result


def read_report(path):
    book = openpyxl.load_workbook(path, data_only=False)
    if len(book.worksheets) != 1:
        raise ValueError('Quantidade de abas inesperada')
    sheet = book.active
    if sheet['A1'].value != 'Paradas de Produção' or sheet['B2'].value != 'Agrosys - wfr094r':
        raise ValueError('Relatorio/programa inesperado')
    if any(c.data_type in ('f', 'e') for row in sheet for c in row):
        raise ValueError('Formula ou erro encontrado; revisar a origem')
    scope = [re.fullmatch(r'(\d+)\s*-\s*(.+)', str(sheet[key].value)) for key in ('A6', 'B6')]
    if not all(scope):
        raise ValueError('Empresa/unidade nao identificadas')
    start, end = [sheet[key].value.date() for key in ('C6', 'D6')]
    if start > end:
        raise ValueError('Periodo invertido')
    captured = datetime.strptime(sheet['B1'].value, '%d/%m/%Y - %H:%M').replace(tzinfo=timezone(timedelta(hours=-3)))
    records, sums, source_sums, archive = [], defaultdict(Decimal), {}, []
    cause, next_cause, summary = None, False, None
    by_day = defaultdict(list)
    for index, cells in enumerate(sheet.values, 1):
        values = list(cells)
        archive.append(values)
        first = values[0]
        if first == 'Causa':
            next_cause = True
            continue
        if next_cause and first:
            cause, next_cause = str(first), False
            continue
        if first == 'Total p/ Causa':
            summary = 'causa'
            continue
        if first == 'Total p/ Celula':
            summary = 'celula'
            continue
        if summary:
            if first is not None:
                source_sums[(summary, str(first))] = minutes(values[1])
            continue
        if not isinstance(first, datetime):
            continue
        if cause is None or not start <= first.date() <= end:
            raise ValueError('Causa ou data fora do escopo')
        if not isinstance(values[2], str):
            raise ValueError('Descricao ausente')
        cell = re.fullmatch(r'(\d+)\s*-\s*(.+)', str(values[1]))
        if not cell:
            raise ValueError('Celula nao identificada')
        begin, finish, duration = clock(values[3]), clock(values[4]), minutes(values[5])
        seconds = lambda t: t.hour*3600+t.minute*60+t.second
        calculated = Decimal((seconds(finish)-seconds(begin)) % 86400)/60
        if calculated != duration:
            raise ValueError(f'Tempo diverge dos horarios na linha {index}; nao corrigido automaticamente')
        rec = (index, first.date(), cause, cell[1], cell[2], str(values[1]), values[2], begin, finish, duration, *values[6:9])
        records.append(rec)
        sums[('causa', cause)] += duration
        sums[('celula', str(values[1]))] += duration
        by_day[first.date()].append((seconds(begin), seconds(finish)+(86400 if finish < begin else 0), index))
    total = sum((r[9] for r in records), Decimal(0))
    if not records or source_sums.get(('causa', 'Total')) != total or source_sums.get(('celula', 'Total')) != total:
        raise ValueError('Arquivo incompleto ou totais gerais divergentes')
    for key, value in sums.items():
        if source_sums.get(key) != value:
            raise ValueError('Subtotal divergente: '+str(key))
    overlaps = []
    for day, spans in by_day.items():
        for i, a in enumerate(spans):
            for b in spans[i+1:]:
                if min(a[1], b[1]) > max(a[0], b[0]):
                    overlaps.append({'data':str(day), 'linhas':[a[2],b[2]]})
    report = {'arquivo':path.name, 'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
              'origem':'paradas_producao', 'programa':'wfr094r', 'empresa':scope[0][1], 'unidade':scope[1][1],
              'inicio':str(start), 'fim':str(end), 'extraido_em':captured.isoformat(),
              'ocorrencias':len(records), 'total_minutos':str(total), 'dias_com_ocorrencias':len(by_day),
              'contagem_por_causa':dict(Counter(r[2] for r in records)),
              'minutos_por_causa':{key[1]:str(value) for key,value in sums.items() if key[0]=='causa'},
              'sobreposicoes':overlaps, 'divergencias_tempos':0, 'totais_conferidos':True}
    return records, report, archive, start, end, captured


def prepare(path, output):
    records, report, archive, start, end, captured = read_report(path)
    scope = [('empresa_codigo',report['empresa']),('unidade_codigo',report['unidade']),('sha256_origem',report['sha256']),('versao_tratamento','wfr094r-v1')]
    schema = (Path(__file__).resolve().parents[1]/'sql/paradas_producao.sql').read_text(encoding='utf-8')
    sql = ['BEGIN;', 'SET LOCAL standard_conforming_strings=on;', "SET LOCAL statement_timeout='120s';", schema,
           'SELECT pg_advisory_xact_lock(hashtextextended('+literal('paradas_producao:'+report['empresa']+':'+report['unidade'])+',0));']
    columns = 'empresa_codigo,unidade_codigo,periodo_inicio,periodo_fim,extraido_em,arquivo_origem,sha256_origem,versao_tratamento,conferencia,dados_origem'
    values = [report['empresa'],report['unidade'],start,end,captured,path.name,report['sha256'],'wfr094r-v1',json.dumps(report,ensure_ascii=False),json.dumps(archive,ensure_ascii=False,default=str)]
    sql.append('INSERT INTO fabrica_racao.paradas_producao_cargas ('+columns+') VALUES ('+','.join(map(literal,values))+') ON CONFLICT DO NOTHING;')
    sql.append('CREATE TEMP TABLE paradas_carga ON COMMIT DROP AS SELECT id FROM fabrica_racao.paradas_producao_cargas WHERE '+' AND '.join(key+'='+literal(value) for key,value in scope)+';')
    cols = 'linha_origem,data_referencia,causa_original,celula_codigo,celula_descricao,celula_original,descricao_original,hora_inicial,hora_final,minutos,observacao,equipamento_original,usuario_origem'
    types = ['integer','date','text','text','text','text','text','time','time','numeric','text','text','text']
    for start_index in range(0,len(records),200):
        tuples = ',\n'.join('('+','.join(literal(value)+'::'+kind for value,kind in zip(rec,types))+')' for rec in records[start_index:start_index+200])
        sql.append('INSERT INTO fabrica_racao.paradas_producao_ocorrencias (carga_id,'+cols+') SELECT c.id,v.* FROM paradas_carga c CROSS JOIN (VALUES '+tuples+') v('+cols+') ON CONFLICT DO NOTHING;')
    sql.append("DO $check$ BEGIN IF (SELECT count(*) FROM fabrica_racao.paradas_producao_ocorrencias WHERE carga_id=(SELECT id FROM paradas_carga))<>"+str(len(records))+" OR (SELECT sum(minutos) FROM fabrica_racao.paradas_producao_ocorrencias WHERE carga_id=(SELECT id FROM paradas_carga))<>"+report['total_minutos']+" THEN RAISE EXCEPTION 'Carga divergente'; END IF; END $check$;")
    sql.append('COMMIT;')
    output.mkdir(parents=True,exist_ok=True)
    (output/'01_importar_paradas_producao.sql').write_text('\n'.join(sql),encoding='utf-8')
    (output/'CONFERENCIA.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('arquivo',type=Path)
    parser.add_argument('--saida',type=Path,required=True)
    args = parser.parse_args()
    print(json.dumps(prepare(args.arquivo,args.saida),ensure_ascii=False))
