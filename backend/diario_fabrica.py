"""Primeiro bloco do Diário: leitura agregada usando conexão e autenticação existentes."""
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from typing import Literal
from time import perf_counter
import re


def series(value):
    if not value:return None
    parts=list(dict.fromkeys(value.split(',')))
    if len(parts)>200 or any(not re.fullmatch(r'[a-z0-9_:]{1,180}',v) for v in parts):
        raise HTTPException(422,'Seleção de séries inválida.')
    return parts


def integers(value,minimum,maximum):
    if not value:return None
    try:
        parts=value.split(',')
        if len(parts)>100:raise ValueError()
        result=sorted(set(int(v) for v in parts))
        if any(v<minimum or v>maximum for v in result):raise ValueError()
        return result
    except (ValueError,TypeError):raise HTTPException(422,'Seleção de calendário inválida.') from None


def criar_router_diario_fabrica(banco):
    router=APIRouter(tags=['Diário da Fábrica'])

    @router.get('/api/portal/fabrica_racao/diario')
    def diario(ano:str|None=None,mes:str|None=None,dia:str|None=None,unidade:str|None=None,
               grupo:str|None=None,agrupamento:Literal['dia','semana','mes']='dia',padrao:bool=False,
               linhas:str|None=None,estoque:bool=False,alcance:bool=False):
        years,months,days=integers(ano,2000,2200),integers(mes,1,12),integers(dia,1,31)
        groups,selected=series(grupo),series(linhas)
        if groups==['producao_produto'] and not selected:groups=None
        if unidade not in (None,'','53'):
            raise HTTPException(422,'Unidade fora do escopo do Diário.')
        if padrao and any((years,months,days,unidade)):
            raise HTTPException(422,'Padrão inicial não pode ser combinado com filtros explícitos.')
        if estoque and (groups is not None or selected is not None):
            raise HTTPException(422,'Consulta de estoque não pode ser combinada com seleção de séries.')
        if alcance and (estoque or groups is not None or selected is not None):
            raise HTTPException(422,'Consulta de alcance não pode ser combinada com estoque ou séries.')
        start=perf_counter()
        try:
            with banco() as conn:
                if alcance:
                    result=conn.execute('SELECT fabrica_racao.diario_fabrica_alcance_bi(%s::integer[],%s::integer[],%s::integer[],%s::text,%s::boolean) AS painel',
                        (years,months,days,agrupamento,padrao)).fetchone()['painel']
                elif estoque:
                    result=conn.execute('SELECT fabrica_racao.estoque_racao_painel_bi(%s::integer[],%s::integer[],%s::integer[],%s::text,%s::boolean) AS painel',
                        (years,months,days,agrupamento,padrao)).fetchone()['painel']
                elif groups is None and selected is None:
                    result=conn.execute('SELECT fabrica_racao.diario_fabrica_painel_bi(%s::integer[],%s::integer[],%s::integer[],%s::text[],%s::text,%s::boolean) AS painel',
                        (years,months,days,[unidade] if unidade else None,agrupamento,padrao)).fetchone()['painel']
                else:
                    result=conn.execute('SELECT fabrica_racao.diario_fabrica_consulta_bi(%s::integer[],%s::integer[],%s::integer[],%s::text[],%s::text,%s::boolean,%s::text[],%s::text[]) AS painel',
                        (years,months,days,[unidade] if unidade else None,agrupamento,padrao,groups,selected)).fetchone()['painel']
        except Exception as error:
            if getattr(error,'sqlstate',None) in ('42883','42P01'):
                raise HTTPException(503,'Instale diario_fabrica_alcance.sql.' if alcance else 'Instale estoque_racao_painel.sql.' if estoque else 'Instale os SQLs diario_fabrica_painel.sql e diario_fabrica_consulta.sql no banco bi_granja.') from None
            raise
        return JSONResponse(result,headers={'Cache-Control':'no-store','Server-Timing':f'diario_sql;dur={(perf_counter()-start)*1000:.1f}'})
    return router
