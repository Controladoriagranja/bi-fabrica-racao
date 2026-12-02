"""Testes HTTP locais. Dependências de teste fora do frontend; sem rede/banco real."""
import ast
from contextlib import contextmanager
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

if len(sys.argv) < 2:
    raise SystemExit('Informe a pasta das dependências FastAPI/httpx de teste.')
sys.path.insert(0, sys.argv.pop(1))
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('painel', ROOT/'backend/producao_formula_painel.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.problem = None
        outer = self
        class Connection:
            def execute(self, query, params):
                outer.calls.append((query, params))
                if outer.problem:
                    raise outer.problem
                return self
            def fetchone(self):
                return {'painel': {'contract': 'test', 'ok': True}}
        @contextmanager
        def banco():
            yield Connection()
        app = FastAPI()
        @app.middleware('http')
        async def existing_auth(request: Request, call_next):
            if request.headers.get('authorization') != 'Basic test':
                return JSONResponse({'detail': 'Unauthorized'}, status_code=401)
            return await call_next(request)
        app.include_router(module.criar_router_producao_formula(banco))
        self.client = TestClient(app)
        self.url = '/api/portal/fabrica_racao/dados/producao_formula_realizado_bi'

    def post(self, body):
        return self.client.post(self.url, json=body, headers={'Authorization': 'Basic test'})

    def test_read_query_and_auth(self):
        self.assertEqual(self.client.post(self.url, json={}).status_code, 401)
        result = self.post({})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.headers['cache-control'], 'no-store')
        self.assertIn('pf_sql;dur=', result.headers['server-timing'])
        self.assertTrue(self.calls[0][0].startswith('SELECT '))
        self.assertEqual(self.calls[0][1], (None, None, None, None, None, None))

    def test_values_are_parameters_and_zeros_preserved(self):
        self.assertEqual(self.post({'inicio': '2026-11-01', 'fim': '2026-11-30', 'ordem_producao': ['0001', "x');DROP TABLE x;--", '0001'], 'faixa': 'alert'}).status_code, 200)
        query, params = self.calls[0]
        self.assertNotIn('DROP TABLE', query)
        self.assertEqual(params[4], ['0001', "x');DROP TABLE x;--"])

    def test_invalid_filters(self):
        for body in [{'inicio':'2026-11-01'}, {'inicio':'2026-12-01','fim':'2026-11-01'}, {'inicio':'2026-02-30','fim':'2026-11-30'}, {'faixa':'bad'}, {'ordem_producao':'0001'}, {'ordem_producao':[1]}, {'ordem_producao':False}, {'sql':'SELECT 1'}]:
            with self.subTest(body=body):
                self.assertEqual(self.post(body).status_code, 422)
        self.assertFalse(self.calls)

    def test_missing_sql(self):
        class Missing(Exception):
            sqlstate = '42883'
        self.problem = Missing()
        self.assertEqual(self.post({}).status_code, 503)

    def test_summary_reuses_read_connection_and_only_summary_sql(self):
        self.url += '?resumo=1'
        self.assertEqual(self.post({}).status_code, 422)
        result = self.post({'inicio':'2026-11-01','fim':'2026-11-30'})
        self.assertEqual(result.status_code, 200)
        self.assertIn('pf_resumo_sql;', result.headers['server-timing'])
        query, params = self.calls[-1]
        self.assertIn('producao_formula_resumo_bi', query)
        self.assertNotIn('producao_formula_painel_bi', query)
        self.assertEqual(params[-1], None)
        self.assertEqual(self.post({'inicio':'2026-11-01','fim':'2026-11-30','faixa':'alert'}).status_code, 422)
        self.url += '&agrupamento=semana'
        self.assertEqual(self.post({'inicio':'2026-11-01','fim':'2026-11-30'}).status_code, 200)
        self.assertEqual(self.calls[-1][1][-1], 'semana')
        self.url = self.url.replace('agrupamento=semana', 'agrupamento=invalid')
        self.assertEqual(self.post({'inicio':'2026-11-01','fim':'2026-11-30'}).status_code, 422)


class InstallerTests(unittest.TestCase):
    def test_zip9_installation_idempotent_and_preview_readonly(self):
        reference = Path(r'C:\Users\vchaves\Downloads\api_zootecnico(9).zip')
        if not reference.exists():
            self.skipTest('ZIP 9 não disponível nesta máquina.')
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with zipfile.ZipFile(reference) as archive:
                source = archive.read('api_zootecnico/servico_zootecnico.py')
            entry = root/'servico_zootecnico.py'
            entry.write_bytes(source)
            installer = ROOT/'backend/instalar_painel.py'
            subprocess.run([sys.executable, str(installer), str(root)], check=True, capture_output=True)
            self.assertEqual(entry.read_bytes(), source)
            subprocess.run([sys.executable, str(installer), str(root), '--apply'], check=True, capture_output=True)
            first = entry.read_text(encoding='utf-8')
            tree = ast.parse(first)
            expr = next(n.value for n in ast.walk(tree) if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'mutation' for t in n.targets))
            from types import SimpleNamespace
            for method, route, expected in [('GET','/api/x',False),('POST','/api/portal/fabrica_racao/dados/producao_formula_realizado_bi',False),('POST','/api/qualquer-outra-rota',True),('DELETE','/api/portal/fabrica_racao/dados/producao_formula_realizado_bi',True)]:
                request = SimpleNamespace(method=method, url=SimpleNamespace(path=route))
                self.assertEqual(eval(compile(ast.Expression(expr), '<test>', 'eval'), {'request':request}), expected)
            self.assertIn('REPEATABLE READ READ ONLY', first)
            self.assertIn('scoped_connection(conn)', first)
            self.assertTrue((root/'producao_formula_painel.py').exists())
            subprocess.run([sys.executable, str(installer), str(root), '--apply'], check=True, capture_output=True)
            self.assertEqual(entry.read_text(encoding='utf-8'), first)


unittest.main()
