"""Consulta agregada e somente leitura. Reutiliza banco() e autenticação da aplicação."""
from datetime import date
from time import perf_counter
from typing import Literal
from fastapi import APIRouter, Body, HTTPException
from fastapi.responses import JSONResponse


def validar_filtros(body):
    if not isinstance(body, dict) or set(body) - {'inicio', 'fim', 'produto_produzido', 'codigo_formula_ordem', 'ordem_producao', 'faixa'}:
        raise HTTPException(422, 'Filtros incompatíveis.')
    dates = []
    for key in ('inicio', 'fim'):
        value = body.get(key)
        try:
            parsed = date.fromisoformat(value) if value is not None else None
            if parsed and parsed.isoformat() != value:
                raise ValueError()
        except (TypeError, ValueError):
            raise HTTPException(422, 'Período inválido.')
        dates.append(parsed)
    if bool(dates[0]) != bool(dates[1]) or dates[0] and dates[0] > dates[1]:
        raise HTTPException(422, 'Período inválido.')
    lists = []
    for key in ('produto_produzido', 'codigo_formula_ordem', 'ordem_producao'):
        values = [] if body.get(key) is None else body[key]
        if not isinstance(values, list) or len(values) > 100000 or any(not isinstance(v, str) or not v or len(v) > 200 for v in values):
            raise HTTPException(422, 'Seleção inválida.')
        lists.append(list(dict.fromkeys(values)) or None)
    band = body.get('faixa')
    if band not in (None, 'within', 'acceptable', 'outside', 'alert'):
        raise HTTPException(422, 'Faixa inválida.')
    return (*dates, *lists, band)


def criar_router_producao_formula(banco):
    router = APIRouter(prefix='/api/portal/fabrica_racao/dados', tags=['Eficiência de Mistura'])

    @router.post('/producao_formula_realizado_bi')
    def painel(body: dict = Body(...), resumo: bool = False,
               agrupamento: Literal['dia', 'semana', 'mes'] | None = None):
        params = validar_filtros(body)
        if resumo and (params[0] is None or params[1] is None or params[5] is not None):
            raise HTTPException(422, 'O resumo exige início e fim explícitos, sem faixa de ingredientes.')
        if agrupamento is not None and not resumo:
            raise HTTPException(422, 'Agrupamento é exclusivo do resumo.')
        start = perf_counter()
        try:
            with banco() as conn:
                if resumo:
                    result = conn.execute(
                        'SELECT fabrica_racao.producao_formula_resumo_bi(%s::date,%s::date,%s::text[],%s::text[],%s::text[],%s::text) AS painel',
                        (*params[:5], agrupamento),
                    ).fetchone()['painel']
                else:
                    result = conn.execute(
                        'SELECT fabrica_racao.producao_formula_painel_bi(%s::date,%s::date,%s::text[],%s::text[],%s::text[],%s::text) AS painel',
                        params,
                    ).fetchone()['painel']
        except Exception as error:
            if getattr(error, 'sqlstate', None) in ('42883', '42P01'):
                raise HTTPException(503, 'Instale o SQL do resumo de Eficiência de Mistura.' if resumo else 'Instale o SQL do painel agregado de Eficiência de Mistura.') from None
            raise
        return JSONResponse(result, headers={
            'Cache-Control': 'no-store',
            'Server-Timing': f'{"pf_resumo_sql" if resumo else "pf_sql"};dur={(perf_counter()-start)*1000:.1f}',
        })

    return router
