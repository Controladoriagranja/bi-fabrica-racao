# Eficiência de Mistura

## Consulta otimizada — 02/12/2026

Instalação antes de publicar o frontend: [passo a passo em texto](backend/LEIA-ME-INSTALACAO.txt).

- `sql/producao_formula_indices_bi.sql`: índice por empresa/unidade/período, criado CONCURRENTLY fora de transação.
- `sql/producao_formula_painel_bi.sql`: duas funções SELECT, SECURITY INVOKER. Cálculos e agrupamentos na origem, em um snapshot consistente; pesos da ordem não se multiplicam pelos ingredientes.
- `backend/producao_formula_painel.py`: POST de consulta no caminho existente, com filtros parametrizados e a mesma factory `banco()` somente leitura. Reutiliza autenticação e escopo existentes.
- `backend/instalar_painel.py`: simulação/diff, backup e integração pontual com `servico_zootecnico.py`, conferida no ZIP 9. Nenhum arquivo de credenciais é substituído.
- `assets/js/producao-formula-panel.js`: uma resposta agregada, validação de totais, timeout de 25 segundos, isolamento de sessão e cache somente em memória por até 15 segundos; Atualizar limpa esse cache. Respostas de consultas substituídas não alimentam o cache novo.

A abertura usa até 30 dias, terminando na última data disponível no banco, sem depender do relógio do navegador. Limpar filtros retorna a esse recorte. Datas mais antigas consultam o histórico sob demanda, sem baixar o restante ao fundo. O seletor de ordens preserva a lista completa para busca e seleção, mas cria no máximo 200 opções visíveis por vez quando há mais de 500 ordens, evitando milhares de elementos no DOM. Selecionar tudo continua abrangendo todas as opções do contexto.

O POST desta rota executa exclusivamente SELECT. No ZIP 9, ele é classificado explicitamente como leitura para funcionar também no modo de visualização como usuário; todas as outras restrições de escrita permanecem. Basic, Bearer do Worker/Central, `scoped_connection`, transação READ ONLY e usuário `granjabiadmin` somente leitura são preservados. Não há novas credenciais ou permissões de escrita.

A tela não retorna ao download completo silenciosamente se a API otimizada estiver ausente: informa que a atualização do serviço é necessária. O SQL/índice/API ainda precisam ser instalados no servidor; os testes locais não representam uma instalação ou publicação em produção.

Validações locais:

| Cenário | Resultado |
| --- | --- |
| Novembro real, snapshot de referência | 6.839 ordens, 81.650 ocorrências, 174 aprovadas, 2,54% |
| Tamanho bruto versus agregado | 25.349.768 versus aproximadamente 293.000 bytes (98,8% menor) |
| Consulta de novembro no PGlite/WASM local | aproximadamente 0,9 s |
| Carga sintética de 55.875 ordens / 670.500 ingredientes | recorte inicial de 5.010 ordens em 0,46 s; histórico completo agregado em 4,66 s |
| Resposta do histórico sintético | aproximadamente 2,25 MB, uma consulta |
| Browser com resposta agregada da referência | uma requisição inicial; 201 linhas no seletor (200 ordens + Selecionar tudo); SVG sem Canvas/imagens; desktop/mobile/escuro sem overflow |

Esses tempos são locais, sem rede de produção. Verificar TTFB e Server-Timing após instalar na máquina do Anderson.

Testes: `producao-formula-panel-sql.mjs` (PostgreSQL/PGlite, paridade com JS, histórico, faixas, bases inválidas e papel somente leitura); `producao-formula-panel.cjs` (contrato/cache/sessão); `producao-formula-ui.cjs` (filtros/cards/tabela/desktop/mobile); `producao-formula-api.py` (HTTP, validação, parâmetros e instalador idempotente no ZIP 9); `api-consultas-post.cjs` (GETs preservados e POST autenticado). Sem alterações nos dados, robôs ou agendador, sem commit/push/publicação automática.

## Regra vigente em 01/12/2026

Eficiência = ordens aprovadas / ordens totais × 100. Meta: 100%.

Cada ordem_id é avaliada uma única vez: se qualquer ingrediente válido tiver ABS(Dif %) ≥ 3%, a ordem é reprovada. O limite inclui exatamente +3% e −3%, sem arredondamento intermediário. Não somar desvios, ponderar por peso ou anular erros de sinais opostos. Uma ordem com vários erros continua sendo apenas uma ordem reprovada.

Todos os ingredientes com base válida e desvios menores que 3%: ordem aprovada. Ordem vazia ou com base inválida, sem erro conhecido: sem base, não aprovada, mantida no denominador e contabilizada separadamente. Um erro conhecido reprova a ordem mesmo se outro ingrediente estiver sem base. Sem ordens: eficiência indisponível.

A função SQL agregada classifica as ordens e calcula a proporção geral e de cada dia. Os helpers JavaScript `orderEfficiency`, `summary` e `evolution` permanecem como modelo de conferência. Não fazer média simples dos percentuais diários. Os filtros superiores, incluindo seleção múltipla de ordens, afetam o indicador inteiro. Os cards de faixas filtram apenas ingredientes nos gráficos e na tabela, preservando ordens completas para a eficiência.

Exemplo de aceite: 500 ordens totais, 492 reprovadas, 8 aprovadas → 1,60%. Uma única ordem aprovada → 100%; uma reprovada → 0%.

As quatro faixas de cores dos ingredientes permanecem: ≤1%, >1% até 3%, >3% até 5%, >5%. Exatamente 3% continua amarelo, mas reprova a ordem na eficiência; são critérios diferentes, explicados no ƒx.

Referência local da consulta PostgreSQL de novembro: 6.839 ordens, 81.650 ocorrências, 174 aprovadas, 6.665 reprovadas, zero sem base → **2,5442316128% (2,54% na tela)**. Esses valores não estão fixos no frontend. A referência é um snapshot local, sem nova consulta ao servidor nesta alteração.

Nome atualizado na página, aba, menu, indicador, evolução e ƒx. Meta de 100% visível na faixa principal e no gráfico temporal com eixo de 0% a 100%. SVG, tooltips, seleção exclusiva de faixas, tabela, filtros e agregações de ingredientes preservados.

Testes: limites ±3% e valores imediatamente abaixo; múltiplos erros por ordem; compensação de sinais; bases nulas/zero; ausência de ordens; exemplo 500/492; agrupamento diário com quantidades diferentes; snapshot real; DOM desktop/mobile, multisseleção e pesquisa; Chrome local com SVG e duas ordens reprovadas selecionadas → 0%. Mantidos os testes de paginação, versão, totais, sessão e concorrência limitada.
