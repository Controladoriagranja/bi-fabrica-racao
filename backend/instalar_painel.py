"""Instalação reversível na API existente; não altera conexão, credenciais ou robôs."""
import argparse
import ast
import difflib
import shutil
from datetime import datetime
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('pasta_api', type=Path)
parser.add_argument('--apply', action='store_true', help='Gravar após revisar a simulação.')
args = parser.parse_args()
root = args.pasta_api.resolve()
entry = root / 'servico_zootecnico.py'
if not entry.is_file():
    raise SystemExit('Não encontrei servico_zootecnico.py na pasta indicada. Nada alterado.')
original = entry.read_text(encoding='utf-8-sig')
tree = ast.parse(original)
names = {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)}
if not {'app', 'banco'} <= names:
    raise SystemExit('A API não possui app e banco() reconhecidos. Nada alterado.')
marker = '# Painel agregado de Eficiência de Mistura (somente leitura)'
addition = marker + '\nfrom producao_formula_painel import criar_router_producao_formula\napp.include_router(criar_router_producao_formula(banco))\n'
if marker in original:
    updated = original
else:
    main = next((node for node in tree.body if isinstance(node, ast.If) and '__name__' in ast.unparse(node.test)), None)
    lines = original.splitlines(keepends=True)
    at = main.lineno - 1 if main else len(lines)
    updated = ''.join(lines[:at]) + '\n' + addition + '\n' + ''.join(lines[at:])
# ZIP 9 classifica todo POST como escrita. Este único POST executa apenas SELECT.
# Preserva a autorização Basic/Portal e todas as restrições das rotas de escrita.
old_mutation = "mutation = request.method not in {'GET','HEAD','OPTIONS'}"
has_mutation = any(isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == 'mutation' for target in node.targets) for node in ast.walk(tree))
already_readonly = "request.url.path == '/api/portal/fabrica_racao/dados/producao_formula_realizado_bi'" in original
if has_mutation and old_mutation not in original and not already_readonly:
    raise SystemExit('Classificação de métodos diferente do ZIP 9. Revise a integração manualmente; nada alterado.')
if old_mutation in updated:
    updated = updated.replace(old_mutation,
        "mutation = (request.method not in {'GET','HEAD','OPTIONS'} and not "
        "(request.method == 'POST' and request.url.path == "
        "'/api/portal/fabrica_racao/dados/producao_formula_realizado_bi'))", 1)
ast.parse(updated)
print(''.join(difflib.unified_diff(original.splitlines(True), updated.splitlines(True), fromfile=str(entry), tofile='proposto')))
if not args.apply:
    print('SIMULAÇÃO. Revise o diff. Para aplicar, repita com --apply. SQL e índice são aplicados separadamente no PostgreSQL.')
else:
    backup = root / ('backup-painel-' + datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
    backup.mkdir()
    shutil.copy2(entry, backup / entry.name)
    target = root / 'producao_formula_painel.py'
    if target.exists():
        shutil.copy2(target, backup / target.name)
    shutil.copy2(Path(__file__).with_name('producao_formula_painel.py'), target)
    entry.write_text(updated, encoding='utf-8')
    print('Arquivos aplicados. Backup:', backup)
    print('Não reiniciei serviços. Reinicie a API pelo procedimento habitual após aplicar o SQL.')
