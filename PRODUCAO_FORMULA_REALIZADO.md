# Eficiência de Mistura

## Regra vigente em 01/12/2026

Eficiência = ordens aprovadas / ordens totais × 100. Meta: 100%.

Cada ordem_id é avaliada uma única vez: se qualquer ingrediente válido tiver ABS(Dif %) ≥ 3%, a ordem é reprovada. O limite inclui exatamente +3% e −3%, sem arredondamento intermediário. Não somar desvios, ponderar por peso ou anular erros de sinais opostos. Uma ordem com vários erros continua sendo apenas uma ordem reprovada.

Todos os ingredientes com base válida e desvios menores que 3%: ordem aprovada. Ordem vazia ou com base inválida, sem erro conhecido: sem base, não aprovada, mantida no denominador e contabilizada separadamente. Um erro conhecido reprova a ordem mesmo se outro ingrediente estiver sem base. Sem ordens: eficiência indisponível.

O helper `orderEfficiency` classifica cada ordem; `summary` calcula a proporção geral; `evolution` aplica a mesma proporção às ordens de cada dia. Não fazer média simples dos percentuais diários. Os filtros superiores, incluindo seleção múltipla de ordens, afetam o indicador inteiro. Os cards de faixas filtram apenas ingredientes nos gráficos e na tabela, preservando ordens completas para a eficiência.

Exemplo de aceite: 500 ordens totais, 492 reprovadas, 8 aprovadas → 1,60%. Uma única ordem aprovada → 100%; uma reprovada → 0%.

As quatro faixas de cores dos ingredientes permanecem: ≤1%, >1% até 3%, >3% até 5%, >5%. Exatamente 3% continua amarelo, mas reprova a ordem na eficiência; são critérios diferentes, explicados no ƒx.

Referência local da consulta PostgreSQL de novembro: 6.839 ordens, 81.650 ocorrências, 174 aprovadas, 6.665 reprovadas, zero sem base → **2,5442316128% (2,54% na tela)**. Esses valores não estão fixos no frontend. A referência é um snapshot local, sem nova consulta ao servidor nesta alteração.

Nome atualizado na página, aba, menu, indicador, evolução e ƒx. Meta de 100% visível na faixa principal e no gráfico temporal com eixo de 0% a 100%. SVG, tooltips, seleção exclusiva de faixas, tabela, filtros e agregações de ingredientes preservados.

Testes: limites ±3% e valores imediatamente abaixo; múltiplos erros por ordem; compensação de sinais; bases nulas/zero; ausência de ordens; exemplo 500/492; agrupamento diário com quantidades diferentes; snapshot real; DOM desktop/mobile, multisseleção e pesquisa; Chrome local com SVG e duas ordens reprovadas selecionadas → 0%. Mantidos os testes de paginação, versão, totais, sessão e concorrência limitada.

Sem alterações no SQL, API, dados originais, permissões, robôs ou agendador. Sem publicação automática.

Tela: `producao-formula-realizado.html`. Empresa **1**, unidade **53**.

## Integração preparada

A tela reutiliza `config.js`, `api.js`, a sessão da Central, o Worker e as permissões existentes do módulo `fabrica_racao`. Não contém conexão PostgreSQL, usuário, senha nem token persistido. O ZIP de referência `api_zootecnico(7).zip` foi lido sem extrair configurações ou sobrescrever a API instalada.

O serviço efetivo do ZIP é `servico_zootecnico.py`: registra `criar_router_portal(banco)`, e a factory `banco()` utiliza as variáveis do backend, sessão de leitura e transação `REPEATABLE READ READ ONLY`. `app.py` é outro ponto de entrada; não substituir o serviço por ele.

O `portal_router.py` já descobre tabelas/views do schema e pagina até 500 linhas. Quando não existe chave primária, reconhece `_carga_id` e `_ordem` para ordenar as views. A integração usa exatamente esse contrato:

- `/api/portal/fabrica_racao/dados/producao_formula_contexto_bi?pagina=1&tamanho=500`
- `/api/portal/fabrica_racao/dados/producao_formula_realizado_bi?pagina=1&tamanho=500`

Não é necessário adicionar uma conexão, alterar autenticação, criar permissões no Worker ou substituir arquivos Python da API para essas rotas. As views precisam existir e estar disponíveis ao papel de leitura já configurado no backend.

## Instalação no banco

1. O responsável pelo PostgreSQL deve revisar e aplicar **`sql/producao_formula_realizado_bi.sql`** em `bi_granja`, usando o procedimento habitual de implantação. O script cria somente duas views; não altera dados, cargas, robôs, agendas ou permissões.
2. Conferir que o papel de consulta da API tem o acesso necessário às views, segundo a política existente. Não mudar proprietários, remover acessos ou publicar credenciais para resolver isso.
3. Rodar **`sql/producao_formula_realizado_conferencia.sql`** com a conexão de leitura do backend. A consulta executa em transação somente leitura e compara cardinalidade e pesos das ordens com a view.
4. Abrir a página pela Central, na origem já autorizada pelo Worker, e conferir os filtros e a fonte. A publicação do frontend deve seguir o processo existente; não foi realizada nesta tarefa.

**Conferência ao vivo em 30/11/2026, após instalação pelo usuário:** as duas views foram consultadas com sucesso em transação `REPEATABLE READ READ ONLY`. O usuário tem SELECT, sem INSERT, UPDATE ou DELETE nas três tabelas e duas views, e não é superusuário nem pode criar papéis/bancos. Foram conferidas 6.839 ordens e 81.650 ingredientes, sem divergência nos pesos entre tabelas e view, e zero ingredientes órfãos. Peso bruto: 22.968.266,000 kg; líquido: 22.778.146,850 kg; uso: 22.778.146,860 kg. A consulta da primeira página de 500 ordens levou aproximadamente 0,582 s nesta conferência direta. O carregador da tela também reconciliou esses dados reais em 14 páginas e duas consultas de contexto, com transporte HTTP simulado. Ainda falta validar o acesso autenticado pela Central/Worker e a tela publicada; a consulta direta não comprova essa etapa. Nenhuma permissão ou dado foi alterado pelo agente.
