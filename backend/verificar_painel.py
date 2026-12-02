"""Diagnóstico local da API instalada; credenciais apenas em memória/stdin."""
import argparse
import base64
from getpass import getpass
import json
from time import perf_counter
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, build_opener, ProxyHandler

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:8010')
parser.add_argument('--inicio')
parser.add_argument('--fim')
args = parser.parse_args()
parsed = urlparse(args.url)
if parsed.scheme not in ('http', 'https') or parsed.username or parsed.password:
    raise SystemExit('Informe somente a URL da API, sem credenciais.')
user = input('Usuário de leitura da API [granjabiadmin]: ').strip() or 'granjabiadmin'
password = getpass('Senha (não será gravada): ')
authorization = base64.b64encode((user+':'+password).encode()).decode()
body = {k:v for k,v in [('inicio',args.inicio),('fim',args.fim)] if v}
request = Request(args.url.rstrip('/')+'/api/portal/fabrica_racao/dados/producao_formula_realizado_bi',
                  data=json.dumps(body).encode(), method='POST',
                  headers={'Authorization':'Basic '+authorization,'Content-Type':'application/json','Accept':'application/json'})
start = perf_counter()
try:
    with build_opener(ProxyHandler({})).open(request, timeout=30) as response:
        raw = response.read()
        data = json.loads(raw)
        if data.get('contract') != 'producao-formula-painel-v2':
            raise ValueError('Contrato inesperado.')
        result = data['summary']['eficiencia_mistura']
        print('OK. Resposta agregada, sem baixar ingredientes individuais.')
        print('Período:',data['context']['relatorio_inicio'],'a',data['context']['relatorio_fim'])
        print('Ordens:',result['totalOrders'],'Aprovadas:',result['approvedOrders'],'Reprovadas:',result['rejectedOrders'])
        print('Eficiência:',result['value'],'% | Meta: 100%')
        print('Tempo total:',round(perf_counter()-start,2),'s | Tamanho:',len(raw),'bytes')
        print('Servidor:',response.headers.get('Server-Timing','não informado'))
except HTTPError as error:
    print('Falha HTTP:',error.code)
    print({401:'Verifique o usuário e a senha de leitura.',403:'Verifique os acessos existentes, sem conceder escrita.',404:'A rota otimizada ainda não está instalada.',405:'A rota otimizada ainda não está instalada.',503:'Confira a instalação das funções SQL.'}.get(error.code,'Confira o log da API no mesmo horário.'))
    raise SystemExit(1)
except (URLError, TimeoutError, OSError, ValueError, KeyError):
    raise SystemExit('Não foi possível validar a API. Confira serviço, conexão e instalação, sem publicar o frontend ainda.')
