"""Prepara SQL de carga manual wfr050r1, sem conectar ao servidor."""
import argparse
import hashlib
import json
from datetime import datetime,date,timedelta,timezone
from decimal import Decimal
from pathlib import Path
import openpyxl

def dec(value):
    if value is None:return None
    if isinstance(value,bool) or not isinstance(value,(int,float)):raise ValueError('Peso não numérico')
    d=Decimal(str(value))
    if not d.is_finite() or abs(d)>=Decimal('1e16') or d!=d.quantize(Decimal('.00000001')):raise ValueError('Precisão inválida')
    return d

def dt(value):
    return value.date() if isinstance(value,datetime) else datetime.fromisoformat(str(value)).date()

def lit(value):
    if value is None:return 'NULL'
    if isinstance(value,(Decimal,int)):return str(value)
    if isinstance(value,(date,datetime)):value=value.isoformat()
    return "'"+str(value).replace("'","''")+"'"

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('arquivo',type=Path);p.add_argument('--empresa',required=True);p.add_argument('--unidade',required=True);p.add_argument('--saida',type=Path,required=True);a=p.parse_args()
    s=openpyxl.load_workbook(a.arquivo,data_only=True).active
    raw=openpyxl.load_workbook(a.arquivo,data_only=False).active
    if any(c.data_type in ('f','e') for row in raw for c in row):raise ValueError('Fórmulas/erros na origem; revisar antes')
    if s['B2'].value!='Agrosys - wfr050r1' or s['D6'].value!='Todos':raise ValueError('Programa ou escopo de produtos inesperado')
    inicio,fim=dt(s['A6'].value),dt(s['B6'].value)
    if inicio>fim:raise ValueError('Período invertido')
    captured=datetime.strptime(s['B1'].value,'%d/%m/%Y - %H:%M').replace(tzinfo=timezone(timedelta(hours=-3)))
    movements=[];audit=[];totals={};products={};last={};errors=[];gaps=[];product=None
    for i,row in enumerate(s.values,1):
        row=list(row);audit.append(row)
        if isinstance(row[0],int) and row[2] is None and row[1]:product=str(row[0]);products[product]=row[1].strip();continue
        if isinstance(row[0],int) and row[2] is not None:
            if str(row[0])!=product:raise ValueError('Código fora do bloco do produto')
            day=dt(row[2]);before,movement,after=map(dec,row[3:6])
            if not inicio<=day<=fim or None in (before,movement,after):raise ValueError('Período ou saldos inválidos')
            if before+movement!=after:errors.append({'linha':i,'diferenca':str(before+movement-after)})
            if product in last:
                newer=last[product]
                if day>newer[0]:raise ValueError('Datas fora da ordem descendente do relatório')
                if after!=newer[1]:gaps.append({'produto':product,'linha_mais_antiga':i,'diferenca':str(after-newer[1])})
            last[product]=(day,before)
            text=lambda v:None if v is None else str(v)
            movements.append((i,product,products[product],str(row[1]),day,before,movement,after,dec(row[6]),text(row[7]),text(row[8]),text(row[9]),text(row[10]),dt(row[11]) if row[11] else None,text(row[12])))
        elif row[0]=='Total':totals[product]={'saldo_anterior_somado':row[3],'movimento':row[4],'saldo_atual_somado':row[5]}
    if not movements or len(totals)!=len(products):raise ValueError('Arquivo incompleto')
    for code in products:
        total=sum((r[6] for r in movements if r[1]==code),Decimal(0))
        if total!=Decimal(str(totals[code]['movimento'])):raise ValueError('Movimentos não conferem com o total da origem')
    if errors or gaps:raise ValueError('Falha na equação de saldos ou na continuidade: '+json.dumps({'equacao':errors[:8],'continuidade':gaps[:8]}))
    report={'arquivo':a.arquivo.name,'sha256':hashlib.sha256(a.arquivo.read_bytes()).hexdigest(),'origem':'estoque_online','empresa':a.empresa,'unidade':a.unidade,'escopo_empresa_unidade':'informado explicitamente, não consta no XLSX','armazem':str(s['E6'].value),'inicio':str(inicio),'fim':str(fim),'extraido_em':captured.isoformat(),'movimentos':len(movements),'produtos':products,'totais_origem':totals,'equacao_saldos_erros':len(errors),'continuidade_erros':len(gaps),'unidade_peso':None}
    meta=json.dumps(report,ensure_ascii=False,default=str);archive=json.dumps(audit,ensure_ascii=False,default=str)
    sql=['BEGIN;',"SET LOCAL standard_conforming_strings=on;","SET LOCAL statement_timeout='120s';",(Path(__file__).resolve().parents[1]/'sql/estoque_racao.sql').read_text(encoding='utf-8'),"SELECT pg_advisory_xact_lock(hashtextextended('estoque_racao:"+a.empresa+':'+a.unidade+":'+"+lit(str(s['E6'].value))+",0));"]
    # Escopo passado explicitamente; nenhuma credencial ou configuração de conexão.
    sql[-1]='SELECT pg_advisory_xact_lock(hashtextextended('+lit('estoque_racao:'+a.empresa+':'+a.unidade+':'+str(s['E6'].value))+',0));'
    cols='empresa_codigo,unidade_codigo,armazem_codigo,periodo_inicio,periodo_fim,extraido_em,arquivo_origem,sha256_origem,versao_tratamento,conferencia,dados_origem'
    vals=[a.empresa,a.unidade,str(s['E6'].value),inicio,fim,captured,a.arquivo.name,report['sha256'],'wfr050r1-v1',meta,archive]
    sql.append('INSERT INTO fabrica_racao.estoque_racao_cargas ('+cols+') VALUES ('+','.join(map(lit,vals))+') ON CONFLICT DO NOTHING;')
    sql.append('CREATE TEMP TABLE estoque_carga ON COMMIT DROP AS SELECT id FROM fabrica_racao.estoque_racao_cargas WHERE '+ ' AND '.join(k+'='+lit(v) for k,v in [('empresa_codigo',a.empresa),('unidade_codigo',a.unidade),('armazem_codigo',str(s['E6'].value)),('sha256_origem',report['sha256']),('versao_tratamento','wfr050r1-v1')])+';')
    columns=['linha_origem','produto_codigo','produto_descricao','transacao','data_movimento','saldo_anterior','peso_movimento','saldo_atual','volumes','usuario_origem','cliente','nota_fiscal','ordem_producao','data_sistema','hora_sistema']
    types=['integer','text','text','text','date','numeric','numeric','numeric','numeric','text','text','text','text','date','time']
    for start in range(0,len(movements),200):
        values=',\n'.join('('+','.join(lit(v)+'::'+t for v,t in zip(r,types))+')' for r in movements[start:start+200])
        sql.append('INSERT INTO fabrica_racao.estoque_racao_movimentos (carga_id,'+','.join(columns)+') SELECT c.id,v.* FROM estoque_carga c CROSS JOIN (VALUES '+values+') v('+','.join(columns)+') ON CONFLICT DO NOTHING;')
    sql.append("DO $check$ BEGIN IF (SELECT count(*) FROM fabrica_racao.estoque_racao_movimentos WHERE carga_id=(SELECT id FROM estoque_carga))<>"+str(len(movements))+" THEN RAISE EXCEPTION 'Contagem da carga divergente'; END IF; END $check$;")
    sql.append('COMMIT;')
    a.saida.mkdir(parents=True,exist_ok=True);(a.saida/'01_importar_estoque_racao.sql').write_text('\n'.join(sql),encoding='utf-8');(a.saida/'CONFERENCIA.json').write_text(meta,encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k not in ('totais_origem','produtos')},ensure_ascii=False))

if __name__=='__main__':main()
