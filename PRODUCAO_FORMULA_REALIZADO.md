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

## Regras dos dados

- **Uma linha por ordem.** Pesos bruto/líquido e batches são somados uma vez por `ordem_id`.
- Os ingredientes são agregados em JSON por ordem, preservando cada `posicao_item`, código e sequência. Somente o consumo e os valores dos ingredientes são somados nesse conjunto. Não somar pesos de uma ordem expandida por ingredientes.
- `quantidade_formula`, `quantidade_calculo`, `uso_kg`, `diferenca_kg`, `diferenca_ordem` e percentuais de origem permanecem independentes. Não multiplicar novamente por batches nem substituir a diferença da origem por `uso − cálculo`.
- Os rótulos de fórmula/cálculo identificam **valores da origem**; não foi inferida conversão de unidade desses dois campos. Uso e diferença de ingrediente usam kg, conforme seus campos.
- **28,38 significa 28,38%.** A interface acrescenta o símbolo, sem multiplicar por 100. Percentuais de linhas diferentes não são somados nem promediados. Quebra e quebra real permanecem independentes na fonte; a interface anal?tica n?o exibe o detalhe operacional das ordens.
- Cards e gráficos respeitam data de produção, produto e fórmula. A pesquisa de ingrediente afeta somente a tabela inferior, conforme indicado na tela.
- O detalhe da ordem mantém os ingredientes repetidos em posições diferentes. O resumo agrupa por código e descrição, contando as linhas e as ordens distintas.
- A data de atualização vem de `producao_formula_cargas.criado_em`, sem mostrar a hora atual como se fosse importação. A view de contexto conta os dados atuais; não soma contagens das duas importações de teste.
- O contexto é consultado antes e depois das páginas. Contagens, pesos e quantidades são reconciliados; mudança de versão, página incompleta, duplicidade ou troca de sessão interrompe a carga. Não existe fallback para dados sintéticos ou para o arquivo local.
- Sem dados, os valores indisponíveis aparecem como `—`; zero informado permanece zero. Os números são arredondados apenas para exibição.

## Conferência local realizada

A referência tratada de novembro em `Bi-Matrizes/outputs/formula-realizado-20261130/` foi usada fora do frontend publicado. Ela conferiu:

| Medida | Referência do arquivo |
| --- | ---: |
| Ordens | 6.839 |
| Linhas de ingredientes | 81.650 |
| Datas das ordens | 02/11/2026 a 30/11/2026 |
| Período do relatório | 01/11/2026 a 30/11/2026 |
| Peso bruto | 22.968.266,000 kg |
| Peso líquido | 22.778.146,850 kg |
| Uso dos ingredientes | 22.778.146,860 kg |
| Diferença entre uso e líquido | 0,010 kg |
| Diferença dos ingredientes, campo de origem | -173.778,870 kg |

Esses valores são do **arquivo local**, não de uma consulta ao PostgreSQL de produção. As diferenças foram preservadas. O preview de conferência usa um servidor temporário externo ao repositório; a página publicada só consulta a API.

## Testes

```powershell
node tests/producao-formula-data.cjs
node --check assets/js/producao-formula.js
```

`tests/producao-formula-sql.mjs` executa o DDL original e as duas views em um PostgreSQL isolado via PGlite. Recebe como argumento o caminho de um módulo PGlite instalado para testes, fora do frontend. Confere duas cargas sem duplicação, unidade isolada, repetição de ingrediente, totais independentes e percentuais originais. Não usa a conexão do servidor.

Também foram exercitados múltiplas páginas, resultado vazio, mudança de importação durante a leitura, contagens divergentes, troca de sessão e o modelo completo da referência local. A conferência visual no Chrome não pôde ser concluída: a autorização de acesso ao aplicativo expirou.

`tests/producao-formula-ui.cjs` usa jsdom de teste, informado por caminho como argumento, sem navegador ou rede. Exercita inicialização desktop/mobile, filtros, Aplicar, datas, limpar, cards, gráficos, paginação, detalhe da ordem, escala dos percentuais, escape de texto e falha de permissão da API. Esses testes DOM passaram, mas não substituem a conferência visual.

Nenhum robô ou agendador foi executado ou alterado. Nenhum commit, push ou publicação foi feito nesta tarefa.


## Coeficiente de Mistura (%)

O indicador principal usa `ProducaoFormulaData.mixing(realizado, calculo)`:

- Total do recorte: `SUM(uso_kg) / SUM(quantidade_calculo) * 100`.
- Ingrediente agrupado: mesma razão entre as somas desse ingrediente.
- Ocorr?ncia de ingrediente na base: `uso_kg / quantidade_calculo * 100`.
- Dia: razão entre as somas dos ingredientes das ordens desse dia.
- Verde: de 95 a 105, inclusive. Vermelho: fora desse intervalo. Comparar sem arredondar; exibir com duas casas decimais.
- Cálculo zero, ausente ou inválido: indisponível, sem classificação. Realizado zero com cálculo não zero é 0,00% e fica vermelho.
- A razão global inclui os valores de todas as linhas do recorte, inclusive realizado de linhas cujo cálculo seja zero; não descartar silenciosamente essas linhas do numerador.

Não usar peso bruto, peso líquido, quantidade_formula, diferenca_kg ou média de percentuais como denominador. Os percentuais de origem permanecem independentes e não recebem uma segunda multiplicação por 100.

O card principal, seu modal compartilhado de fórmulas, os badges das tabelas, a evolução diária e o gráfico por ingrediente reutilizam o mesmo helper. Os filtros de data, produto e fórmula valem para todos esses componentes. Atualizar preserva o recorte selecionado. As pesquisas locais das tabelas continuam sem alterar o indicador global; o rodapé da tabela informa o total exibido e calcula sua razão a partir das somas exibidas.

O botão **ƒx**, no padrão compartilhado de fórmulas do projeto, mostra os valores atuais, a última importação e uma seção expansível com a view, tabelas, campos e helper. Na referência real consultada em 30/11/2026, cálculo = 22.951.925,730 kg; realizado = 22.778.146,860 kg; coeficiente = **99,24%**. Entre os ingredientes agrupados, 34 estão dentro e 1 fora do intervalo.

Essa mudança reaproveita a carga já existente, sem alterar SQL, API, permissões, robôs ou agendamentos. A validação de DOM desktop/mobile e os testes numéricos passaram; inspeção visual no navegador permanece pendente. Nenhuma publicação automática.

## Visão analítica de aderência

A interface remove a tabela, pesquisa e detalhe de ordens e o gráfico operacional de produção e uso. Mantém o coeficiente como KPI principal, com status e explicação no botão ƒx compartilhado. Cards auxiliares: líquido, bruto, batches, ingredientes dentro/fora da faixa e desvio realizado − cálculo.

Os gráficos aparecem nesta ordem:

1. Coeficiente ao longo do tempo, com alvo 100%, faixa 95–105% e pontos classificados.
2. Coeficiente acumulado por ingrediente, com o mesmo alvo e faixa.
3. Impacto por ingrediente: SUM(uso_kg) − SUM(quantidade_calculo), com os 12 maiores desvios absolutos e sinal preservado.

O temporal ocupa toda a largura superior. Abaixo ficam coeficiente à esquerda e impacto à direita; em telas menores, os cards ficam empilhados. O gráfico de frequência e sua explicação foram removidos da interface. O helper de dados permanece intacto.

Coeficiente por ingrediente exibe todas as bases válidas, por maior distância de 100%, com barras em área de rolagem interna e eixo horizontal SVG separado e fixo. Título e ƒx ficam fora da rolagem. A nota identifica os ingredientes sem base válida.

Todas as instâncias ECharts usam explicitamente renderer SVG, inclusive o eixo fixo e o controle temporal. ResizeObserver observa os contêineres; resize da janela recalcula os alinhamentos sem redefinir o zoom temporal.

Validação local no Chrome headless com o snapshot real: 35 ingredientes, três gráficos e eixo fixo em SVG, zero Canvas ou imagens nos contêineres. Conferidas escalas equivalentes ao zoom de 80%, 100%, 125%, 150% e 200% por viewport/DPR, mobile, tablet escuro e orientação horizontal; capturas e relatório em _tmp/formula-svg-qa fora do frontend. Isso não inclui interação manual com o menu de zoom do navegador nem acesso autenticado pela Central.

O impacto é um campo derivado separado. A tabela inferior mantém SUM(diferenca_kg) como “Diferença (kg, origem)”, sem substituição. Classificação usa valores sem arredondar; apresentação usa duas casas decimais.

## Diagnóstico de desempenho

A carga mantém contexto antes/depois, reconciliação, sessão, identificação e validação de todas as páginas. Após a primeira página, busca lotes de até três páginas em paralelo, mantendo a ordem original e aguardando todas as respostas do lote antes de avançar. Uma falha impede o uso de dados parciais.

Cada recorte calcula ingredientes e evolução uma vez e reutiliza nos cards, gráficos e tabela. A seleção dos filtros é lida uma vez por renderização. As opções geradas incluem somente os dois campos usados na tela, com um Intl.Collator reutilizado.

O console informa tempos da API, validação e renderização. `ProducaoFormulaPerformance.read()` retorna o último diagnóstico, incluindo duração de cada página, sem tokens, credenciais ou conteúdo dos registros. `readyMs` mede desde Atualizar/inicialização da carga até a montagem da interface; não inclui download dos scripts anterior à inicialização nem o próximo paint do navegador.

Benchmark local com snapshot de 6.839 ordens e 81.650 ingredientes e latência artificial de 80 ms por requisição: carga 1.712 → 1.127 ms; opções e agregações 579 → 92 ms. Não representa o tempo da API em produção. Testes cobrem limite de três requisições simultâneas, respostas fora de ordem, página inválida, totais, filtros e sessão. Sem mudanças de backend ou banco.

Data, produto e fórmula afetam todos os indicadores e gráficos. Atualizar preserva os filtros. A tabela permite pesquisa e ordenação por maior/menor coeficiente ou maior distância de 100%. O bloco de origem usa o modal ƒx existente.

Testes numéricos e DOM desktop/mobile passaram para frequência, compensação entre ocorrências, limites inclusivos, cálculo zero, filtros, atualização e modal compartilhado. A inspeção visual em navegador permanece pendente. Sem publicação ou alterações de backend.
