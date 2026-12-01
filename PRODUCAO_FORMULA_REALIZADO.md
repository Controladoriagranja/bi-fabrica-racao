# Produção Fórmula X Realizado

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

## Metodologia atual — 01/12/2026

O helper central está em `assets/js/producao-formula-data.js`:

- `deviation`: prioriza `diferenca_percentual` original válido (pontos percentuais, sem multiplicar de novo). Na ausência desse valor, usa `(uso_kg − quantidade_calculo) / quantidade_calculo × 100` quando a base é válida.
- `classify`: usa ABS do desvio antes do arredondamento. Até 1%: dentro (`#00843D`); acima de 1 até 3%: aceitável (`#FFE600`); acima de 3 até 5%: fora (`#EA580C`); acima de 5%: alerta (`#DC2626`).
- `mixing`: para cada ordem, soma os desvios assinados dos ingredientes e calcula `100 + soma`. Não aplica ABS, ponderação por volume ou limitação de resultado.
- `summary`: média aritmética dos coeficientes completos das ordens distintas. A evolução diária aplica a mesma média diretamente às ordens do dia, sem média de médias.
- `occurrences` e `ingredients`: classificam cada posição de ingrediente de cada ordem antes de agrupar. Calculam contagens, percentuais, média assinada, média absoluta, máximo absoluto e ocorrências sem base.
- `ingredientTotals`: consolida as estatísticas por número de ocorrências, sem média simples das médias de ingredientes.

### Bases inválidas

Cálculo zero, ausente ou inválido, ou realizado inválido: ocorrência sem base, excluída das quatro faixas e dos denominadores percentuais. Um desvio original válido não transforma uma linha com cálculo zero em base válida. Desvio original ausente/inválido com realizado e cálculo válidos usa a alternativa calculada. Valores originais não são alterados na fonte.

Ordem sem ingredientes ou com alguma ocorrência sem base não possui coeficiente completo: é excluída da média e contabilizada separadamente. As ocorrências válidas dessa ordem ainda participam das classificações. Isso evita apresentar uma soma parcial como coeficiente completo. Não converter ausência em zero.

### Identidades, filtros e totais

`ordem_id` identifica cada ordem; `ordem_producao` é o número textual pesquisável, com zeros à esquerda preservados. Números repetidos não fundem ordens. Os filtros de data, produto, fórmula e número parcial/completo afetam toda a tela. No mobile, a pesquisa segue Aplicar filtros; limpar e Atualizar preservam o comportamento existente. A pesquisa inferior de ingrediente afeta apenas a tabela.

Pesos e contagem de ordens vêm da base de ordens, uma vez por id. Ingredientes são posições reais vinculadas por ordem_id; não são adicionadas linhas de totais. Fórmula, cálculo, realizado e diferença de origem permanecem independentes. O card de desvio em kg usa realizado menos cálculo; a coluna de diferença original preserva diferenca_kg.

### Interface

- Faixa principal compacta com coeficiente neutro, legenda permanente das quatro faixas de desvio de ingredientes e ƒx.
- Quatro cards de produção e quatro cards de ocorrências, com contagem, percentual e limites.
- Série diária em largura total, neutra e com referência em 100%.
- Desvio percentual por ingrediente: média absoluta, todos os ingredientes válidos, maior intensidade primeiro, referências em 1%, 3%, 5%, eixo sem teto artificial e rolagem interna.
- Distribuição por ingrediente: quatro segmentos proporcionais em 100%, ordenação por percentual de alertas e desempate por percentual fora, todos os ingredientes válidos e rolagem.
- Tabela de 14 colunas, ordenação crescente/decrescente em cada cabeçalho, nove atalhos de ordenação, pesquisa, médias, máximo, contagem/percentual das quatro faixas e ordens distintas. O rodapé não soma as ordens de ingredientes diferentes.
- Explicações no modal ƒx existente, com tabela de classificação, exemplos, fonte, agrupamentos, filtros e bases inválidas. A extensão opcional de `indicator-formulas.js` não altera relatórios que não fornecem classificationBands.
- Todos os gráficos e dois eixos fixos usam ECharts SVG. ResizeObserver realinha os eixos sem redefinir o zoom temporal. Nenhuma tabela operacional de ordens nem seção extra de origem foi reintroduzida.

### Desempenho

Mantidos lotes de no máximo três páginas concorrentes, contexto antes/depois, versão, reconciliação, cancelamento e verificação de sessão. Cada recorte calcula ingredientes e evolução uma vez; a pesquisa inferior reutiliza esse resultado. `ProducaoFormulaPerformance.read()` informa tempos sem dados sensíveis. Sem cache persistente de registros ou tokens.

### Validação da referência

Os snapshots locais da planilha tratada e da consulta PostgreSQL de 30/11/2026 foram comparados separadamente com o helper novo:

| Medida | Resultado |
| --- | ---: |
| Ordens | 6.839 |
| Ocorrências | 81.650 |
| Coeficiente médio | 107,83889311303% (107,84% exibido) |
| Dentro da faixa | 34.159 |
| Aceitável | 22.112 |
| Fora da faixa | 9.755 |
| Alerta | 15.624 |
| Sem base / ordens incompletas | 0 / 0 |

A soma das faixas é 81.650. A diferença mínima entre os dois snapshots é de precisão de ponto flutuante, sem divergência visual ou de classificação. Esses números são resultados de validação, nunca constantes da interface.

A view/tabela atual não fornece o Dif % total original de cada ordem. Não foi possível compará-lo com a soma dos desvios individuais. `diferenca_ordem` é um campo distinto, sem confirmação de unidade percentual; não foi utilizado como substituto. Nenhuma nova consulta ao servidor foi necessária nesta reestruturação, e os snapshots não comprovam dados de cargas posteriores.

### Testes

`node tests/producao-formula-data.cjs [caminho opcional do snapshot]`: exemplos de coeficientes, sinais, limites e valores imediatamente acima, compensação, pesos iguais por ordem, bases zero/nulas, alternativa ao campo original, pesquisa textual, contagens, totais, versão, sessão e concorrência limitada.

`node tests/producao-formula-ui.cjs <caminho do jsdom>`: desktop/mobile, filtros, ordem única/parcial, limpar, atualização preservada, oito cards, tabela, SVG configurado e todos os ƒx com faixas.

Chrome headless local com snapshot real: DOM SVG sem Canvas/imagens, rolagem e eixos fixos, zoom temporal preservado no resize, temas claro/escuro, desktop, tablet e mobile. Escalas equivalentes a 80%, 100%, 125%, 150% e 200% por viewport/DPR; não inclui interação manual com o menu de zoom nem autenticação pela Central publicada. Capturas e relatório ficam em `_tmp/formula-svg-qa`, fora do frontend.

Sem mudanças de SQL, API, permissões, credenciais, robôs ou agendador. Sem commit, push ou publicação automática.

A linha temporal usa suavização moderada (smooth 0,25 e smoothMonotone x), apenas na apresentação, preservando pontos e valores. O amarelo foi atualizado para #FFE600 por solicitação visual posterior, nos dois temas; limites e cálculos permanecem iguais.

Os quatro cards de ingredientes aceitam seleção combinada por clique (com teclado e aria-pressed), filtrando ocorrências dos dois gráficos inferiores e da tabela. As contagens dos cards e os coeficientes das ordens permanecem completos. Clique novamente, Mostrar todas ou Limpar filtros remove a seleção. Linhas de referência pontilhadas do gráfico de desvio foram removidas.
