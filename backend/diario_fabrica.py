"""Primeiro bloco do Diário: leitura agregada usando conexão e autenticação existentes."""
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from typing import Literal
from time import perf_counter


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
               grupo:str|None=None,agrupamento:Literal['dia','semana','mes']='dia',padrao:bool=False):
        years,months,days=integers(ano,2000,2200),integers(mes,1,12),integers(dia,1,31)
        if unidade not in (None,'','53') or grupo not in (None,'','producao_produto'):
            raise HTTPException(422,'Grupo ou unidade fora do escopo do Diário.')
        if padrao and any((years,months,days,unidade)):
            raise HTTPException(422,'Padrão inicial não pode ser combinado com filtros explícitos.')
        start=perf_counter()
        try:
            with banco() as conn:
                result=conn.execute('SELECT fabrica_racao.diario_fabrica_painel_bi(%s::integer[],%s::integer[],%s::integer[],%s::text[],%s::text,%s::boolean) AS painel',
                    (years,months,days,[unidade] if unidade else None,agrupamento,padrao)).fetchone()['painel']
        except Exception as error:
            if getattr(error,'sqlstate',None) in ('42883','42P01'):
                raise HTTPException(503,'Instale o SQL diario_fabrica_painel.sql no banco bi_granja.') from None
            raise
        return JSONResponse(result,headers={'Cache-Control':'no-store','Server-Timing':f'diario_sql;dur={(perf_counter()-start)*1000:.1f}'})
    return router
