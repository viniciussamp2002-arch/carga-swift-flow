- [x] Atualização recebimento 19/11: menu único de visualização; PDFs individuais/consolidados de ocorrências e anexos versionados; recibos assinados; central com filtros, totais e exportações.
  - Validado como administrador: alternância individual/agrupada, emissão individual/consolidada, foto e PDF anexados, substituição preservando versões, leitura após recarga, consulta e download na central, exportações PDF/Excel, novembro/dezembro, cancelamento e reimpressão sem duplicação; 42 testes passaram, PDF longo de 12 páginas sem corte final. Motorista não lê nem envia anexos administrativos. Corrigida ambiguidade de variável UF que impedia cadastro de NF.
  - Carga exclusiva VALIDACAO-ASSINADOS-191126 e NF/produto de teste com peso/valor zero mantidos para rastreabilidade; recibo de teste cancelado, anexos marcados sem assinatura real. Documentos originais preservados; recibos existentes somam R$300,00. Sem publicação.
- [ ] Validação externa recebimento 19/11: fotografia por câmera e impressão física — depende de aparelho/impressora; seleção de imagem/PDF, impressão em PDF e apresentação móvel já conferidas no navegador.
- [x] Piracanjuba: linhas por CT-e/NFS-e, título do envio e baixa dos documentos selecionados; 27 testes passaram e tela conferida com respostas simuladas, sem pagamentos reais. A conta de conferência real tem perfil de motorista, portanto a operação com dados reais não foi exercitada.
- [x] Etapa 1 Transmerida: visual do print, início com cartões, menu recolhível, páginas dos módulos
- [x] Notas estilo Excel: edição na célula, colunas (ocultar/arrastar/largura), visualização salva, busca geral, totais, importar planilha, adicionar à carga
- [x] Cargas de entrada + confirmação de chegada → depósito
- [x] Clientes com agendamento obrigatório (CNPJ) + aba Agendamentos integrada
- [x] Atualização login/cadastros/financeiro: CPF seguro, solicitações pendentes, aprovação e perfis de acesso
  - Solicitação VALIDACAO CPF 141126 persistida pendente, sem autorização operacional. Contas antigas de motorista habilitam CPF pela ação de recuperação em Usuários, após validar CPF e vínculo.
- [x] Atualização login/cadastros/financeiro: documentos complementares e fila offline compartilhada
  - Classificação, triagem, vínculos e pedido de nova foto implementados; fila aguarda confirmação de transação local e registro remoto. Não validado com câmera física nem nova classificação de foto real.
- [x] Atualização login/cadastros/financeiro: menu superior e cadastros
  - Menu, fornecedor, ativação de motorista e vínculo veículo–motorista–carga de entrada disponíveis; telas administrativas verificadas.
- [x] Atualização login/cadastros/financeiro: tabelas versionadas, distâncias, simulação e memória por NF
  - Regras configuráveis sem ativar exemplos; contrato explícito quando houver ambiguidade, destino efetivo e peso operacional separados dos dados fiscais.
- [x] Atualização login/cadastros/financeiro: automação, conferência financeira e Excel
  - Aprovação alimenta financeiro; fechamento exige canhoto aprovado e cálculos completos; fechamento bloqueia recálculo. Exportação Excel verificada.
- [ ] Validação externa: câmera e reabertura offline em Android/iPhone reais — depende de aparelho e acesso de motorista.
- [ ] Validação externa: contrato real, distância e tributos aplicáveis — depende de parâmetros comerciais confirmados.
  - 54 testes passaram; seis simulações reais conferiram faixa R$240, percentual R$30, adicional R$270, tonelada R$297,50, tributo por dentro R$125 e distância pendente. Cadastro de CPF persistido pendente; telas, parâmetros e Excel verificados. Aprovação completa de foto nova e faturamento não exercitados; sem publicação.
- [x] Revisão Cargas de Entrada: itens XML, ocorrências por produto e fotos múltiplas, destaque das linhas
- [x] Revisão Cargas de Entrada: remover acesso redundante de checklist; recibo multimodal, Pix configurável, NFs completas e PDF
- [x] Revisão Cargas de Entrada: 50 testes de cálculo e preservação; conta administrativa verificou 15 NFs, expansão, ausência do Checklist, recibo misto R$370 e PDF A4 com Pix, NFs e assinaturas; tela de 625px sem excesso horizontal.
- [ ] Validação de ocorrência por produto e fotos reais — depende dos XMLs originais: as 15 NFs existentes não possuíam produtos armazenados. Recuperação segura disponível; nenhum produto fiscal ou cobrança fictícia foi inserido. Emissão de nova versão e impressão física não exercitadas nesta revisão.
- [ ] Estoque (saldos por fornecedor)
- [ ] Montagem de cargas: adicionar à carga pela tabela, sequência, romaneio A4, conferência, saída
- [ ] Agendamentos com histórico
- [ ] Entregas e ocorrências (comprovantes, replanejamento)
- [ ] Financeiro: tabelas de cobrança por cliente com memória de cálculo
- [ ] Relatórios e revisão geral
- [x] Atualização do módulo Cargas de Entrada (agrupamento + ocorrências de recebimento)
- [x] Atualização consolidada 03–08: integridade e proteção contra XMLs duplicados
- [x] Atualização consolidada 03–08: importação individual/agrupada sem fusão fiscal
- [x] Atualização consolidada 03–08: ocorrências permanentes e rastreáveis em todos os módulos
  - Validado: 14 testes; criação, observação, resolução, recarga, filtro, carga agrupada, saída, entregas e consulta geral como administrador; tela de celular conferida.
  - Registro de validação VALIDACAO-OC-131126 mantido, com peso/valor zero e histórico permanente; quatro ocorrências preexistentes preservadas. Anexos e propagação em agendamento específico ainda não exercitados nesta etapa.
- [x] Atualização consolidada 03–08: checklist e recibo de descarga em PDF
  - Validado: 25 testes de regras; checklist salvo/reaberto, fornecedores múltiplos, ocorrência específica incluída no PDF, versões e histórico, recibo A4 de uma página (8.500 kg × R$35/t = R$297,50), documento longo de cinco páginas sem cortes e recebimento parcial/definitivo com ciência das divergências.
  - Preservadas 49 notas, oito cargas e cinco ocorrências anteriores; carga exclusiva VALIDACAO-DOCUMENTOS-131126 e duas notas de peso/valor fiscal zero mantidas para rastreabilidade. Emissão não criou financeiro.
  - Impressão: PDF conferido e chamada de impressão verificada; impressora física não testada. PDFs regenerados de versões imutáveis salvas. Sem publicação; demais etapas não iniciadas.
- [x] Atualização consolidada 03–08: exclusão segura, cancelamento e arquivamento de cargas
  - Validado: 41 testes de regras; exclusão sem movimento, bloqueio com recebimento/documentos/ocorrência, cancelamento e arquivamento na interface, justificativa obrigatória, bloqueios contra exclusão direta de carga e NF documentada, filtros e histórico persistente; confirmação no celular.
  - Exclusão é não destrutiva: carga sai da operação e continua consultável em Excluídas, com todas as notas e histórico. Cancelamento/arquivamento não desfaz recebimento; entrada recebida arquivada mantém a NF no depósito e suas operações posteriores.
  - Preservados 51 registros fiscais, nove entradas, seis saídas, seis ocorrências, uma entrega e um financeiro anteriores. Fixtures VALIDACAO identificáveis mantidas com peso/valor zero e histórico; não apagadas. Checklist completo de teste continuou gerando prévia após cancelamento; visualização do PDF na impressora não retestada.
  - Sem publicação. Próxima melhoria: portal do motorista e aprovação de comprovantes.
- [x] Atualização consolidada 03–08: portal do motorista, fotos offline e aprovação de comprovantes
  - Feito: perfil motorista vinculado em Usuários, tela de celular com fila de fotos no aparelho, leitura automática, conferência/aprovação/rejeição em Entregas.
  - Não testado ponta a ponta com conta real de motorista nem em Android/iPhone; instalação como aplicativo (PWA) ainda não feita.
- [ ] Atualização consolidada 03–08: testes integrados e conferência da publicação

- [x] Revisão 02: Clientes com Agendamento em Cadastros, colunas simplificadas, lembretes (amanhã/vencido/aguardando), pendências até entrega aprovada, desfazer/refazer em Agendamentos
- [x] Corrigir visibilidade de fotos de todos os tipos em Entregas: quatro fotos reais abertas como administrador, classificação manual disponível, aprovação preserva vínculo ao motorista; 13 testes passaram. Nenhum envio foi alterado/aprovado e nada foi publicado.

## Atualização consolidada 21/11/2026
- [x] 01/07 Portal: fotos ampliadas por carga em andamento, acesso seguro e quatro situações visuais.
- [x] 02 Transportadora de origem na segunda coluna do depósito e filtros.
- [x] 03 Apelidos no cadastro/agendamentos; retirar observação da tabela.
- [x] 04 Dispensa persistente individual de notificações.
- [x] 05 Devoluções por produto, recebimento físico, pallets, etiquetas, prestação de contas e estoque com saídas/reservas seguras.
- [x] 06 Conferir e completar financeiro, distâncias, tabelas por fornecedor e simulação.
- [x] Verificar regras e fluxos administrativos/motorista; não publicar.

  - Executados: 44 testes locais e 5 testes no cálculo financeiro real (ad valorem, ICMS por dentro, limites das faixas, distância pendente, substituição/adicional por cidade e componente desativado).
  - Navegador: depósito com transportadora, 26 produtos de XML existente carregados, devolução de teste por produto com falta sem estoque, recebimento 5 UN, pallets 3+2, retirada 2 UN, saldo 3 UN após recarga, reserva/liberação e repetição de retirada idempotente; saída acima do saldo bloqueada. Etiqueta PDF conferida com apenas saldo 1 UN no pallet 01/02.
  - Fotos reais do motorista ampliadas a 150%; carga de teste finalizada bloqueia consulta de documento e função de foto, administração mantém o arquivo; motorista não consulta devoluções. Notificação dispensada permanece ausente após recarga. Telas sem erros de execução.
  - Registros de teste identificados VALIDACAO-211126-SEM-VALOR e carga 92126 preservados para rastreabilidade; não representam recebimento ou retirada real. Documentos e valores reais não alterados.
- [ ] Validação externa 21/11: câmera/impressora físicas e contratos comerciais reais — depende de aparelhos e parâmetros do escritório; nada publicado.

## Atualização consolidada 25/11/2026
- [x] 01 Pedidos Rancheiro: importação (Excel/CSV/colar) com mapeamento e prévia, manual, lead time, filtros, totais, impressão, faturamento por XML direto ao Depósito
- [x] 02 Impressão de cargas de entrada selecionadas
- [x] 03 Filtros por coluna em Cargas de Entrada, Agendamentos e Pedidos Rancheiro (tabelas internas da carga não alteradas)
- [x] 04 Estoque genérico fora do menu
- [x] 05 Nova devolução manual sem gerar estoque
- [x] 06 Ações → Adicionar à rota de entrega; cargas em montagem visíveis em Entregas
- [ ] Teste pela tela com XML real do Rancheiro e planilha real — depende dos arquivos do escritório

## Ajustes 26/11/2026
- [x] Transporte no Depósito: número manual da carga de entrada ao lado de Transportadora, filtro com contagem e uso na impressão/Excel; conferido na conta do escritório com transporte 1 retornando 4 notas. 4 testes de contagem passaram; build OK; sem publicação.
- [x] Contagem de notas em cada opção do filtro de coluna no Depósito (Fornecedor, Cidade, Transportadora, Status, Agendamento, Motorista): nome + número entre parênteses, sem a palavra "notas"
  - Validado como escritório: Fornecedor com 12 opções somando 92 (ITAMBE 15, Laticinios Bela Vista 57); ao filtrar Itambé a tabela mostra 15 e o filtro de Cidade passa a listar Todos (15) com TERESINA 8, PICOS 3, PARNAIBA 2, PEDRO II 2; "Limpar" devolve 92. 8 testes de contagem/filtro passaram, typecheck limpo, build OK. Nada publicado.

## Ajustes 28/11/2026
- [x] Cargas de saída: editar motorista, veículo, data e observações em cargas ativas; remover notas individualmente durante montagem.
- [x] Excluir/desfazer carga em montagem devolvendo notas ao Depósito, sem apagar recebimento, agendamento ou histórico; bloquear cargas em rota/finalizadas e movimentações reais, inclusive reversão de status para contornar a trava.
- [x] Carga #15 excluída da operação pela tela administrativa; NFs 20786, 250406 e 249692 voltaram como disponíveis e sem carga, com recebimento, agendamentos e financeiro preservados. Histórico e carga tombstone mantidos.
- [x] Depósito: coluna Carga com número da viagem, filtro em cascata, ordenação, Excel e impressão.
  - Validado como escritório: 20 testes passaram; edição da carga em rota #14 abriu com JOSIMAR e RSR2J71, exclusão em rota desabilitada, janela de remoção individual com motivo, edição e remoção temporárias no banco revertidas sem persistir testes. Bloqueios de reversão e retirada direta em rota confirmados. Build OK e navegação sem erros. Nada publicado.
- [x] Ordem das colunas no Depósito: Transporte logo após Recebimento e Carga ao lado de Status; preferência salva no navegador migra sozinha.

## Atualização 28/11/2026 — montar carga pelo menu Ações
- [x] Depósito: menu Ações ganha "Montar carga" (criar carga nova ou adicionar a uma carga em separação/carregamento, com contagem de notas na opção) e "Retirar da carga" (devolve notas selecionadas ao Depósito com motivo).
  - Validado como administrador com NF 13184: adicionada à Carga #17 (carga_id e status separacao confirmados no banco), depois retirada (carga_id nulo e status disponivel confirmados); menu bloqueia as duas ações quando a seleção não permite. 25 testes de load-lifecycle passaram, build OK. Nada publicado.

## Implementação consolidada 28/11/2026 (documento completo)
- [x] 01 Impressão de várias cargas de entrada com colunas de largura fixa e igual
- [x] 02/11 Montagem: conferente, placa, sequência, modos individual/cliente/personalizado, valores de descarga, registro pós-viagem, mapa digitalizado, Colocar em Rota explícito, financeiro interno
- [x] 03 Cards por fornecedor + Todas as cargas
- [x] 05/12 Cadastro "Clientes" com apelido independente de "Necessita de agendamento?"; apelidos no Depósito, Entrada, Agendamentos, Montagem, Entregas, Notas Entregues, Ocorrências e Portal do Motorista
- [x] 06 Agrupamento por cliente em linha única no Depósito
- [x] 07/13.4 Painel universal da NF e da carga + CT-e/NFS-e único (consulta e Financeiro)
- [x] 08 Agendamentos: colunas novas, caixas Solicitado/Agendado/Entrada, observação, protocolo PDF/JPG, separação por data
- [x] 09 Devoluções: classificações novas, dividir lote, etiquetas por pallet, Dar Baixa (5 modalidades) com comprovante numerado e anexo assinado, abas Estoque/Saídas/Comprovantes
- [x] 13 Financeiro: regra simplificada no fornecedor, Cadastros › Cidades com Excel, cards por fornecedor, três etapas, pagamento parcial/estorno, relatórios Excel/PDF
- [ ] Conferência das telas novas pela conta do escritório — a conta disponível para teste automático é de motorista; testes de regra (173) e compilação passaram
- [ ] Cadastrar regras de frete reais por fornecedor e importar a planilha de cidades — depende dos dados do escritório

## Alteração 14 — consulta interna de fretes
- [x] Revisar cálculo previsto desde o XML, situação pendente e permissões existentes sem antecipar cobrança
- [x] Painel da NF: seção expansível Informações de Frete, memória de cálculo e CT-e/NFS-e preservados
- [x] Painel da carga de saída: resumo por fornecedor, entregues/não entregues, pendentes, despesas e resultado previsto
- [x] Relatório Financeiro Interno A4 da carga, independente do mapa operacional
- [x] Depósito: Ações → Consultar Frete para seleção de notas, com resumo e impressão
- [x] Cargas de Entrada: consultar frete de cargas selecionadas e notas pertencentes, sem colunas permanentes
- [x] Validar totais sem duplicidade, segurança, ausência de valores para motorista/mapa, testes e fluxos principais
  - Cálculo automático no INSERT da NF e bloqueio de recálculo faturado confirmados no banco; consulta usa somente o cálculo atual e não cria cobrança. As 279 NFs estavam sem tabela ativa e aparecem como Cálculo Pendente, sem converter pendência em zero.
  - Escritório validou no navegador: duas NFs no Depósito, NF 1273329 com produtos/CT-e e memória pendente, Carga #19 por fornecedor/despesas/resultado, relatórios internos, carga de entrada completa e uma NF selecionada. Sem erros de execução ou alterações operacionais.
  - Motorista real manteve Carga #17 no portal e não visualizou finanças; SELECT direto em cargas, financeiro e calculos_frete retornou zero registros. Nova função portal_cargas projeta somente id/número/status das próprias cargas abertas.
  - 180 testes passaram, incluindo deduplicação por NF, fornecedor/CNPJ, entregue como parcela do total, remoção de NF, pendência e despesas sem duplicar descarga. Impressora física e contratos reais não testados; sem publicação.

## Faixas inteiras de frete
- [x] Ajustar inclusão dos limites, início automático +1 e validação nas telas e no cálculo, preservando versões antigas
- [x] Testar limites 0/80/81/150 e intervalos inválidos — 21 testes locais e 4 testes no cálculo real passaram
- [ ] Conferir o formulário autenticado do escritório — sessão disponível foi direcionada ao portal do motorista, sem acesso a Fornecedores

## Recalcular notas pendentes pela regra de frete
- [x] Ação no banco que recalcula só as notas sem valor do fornecedor, preservando fretes calculados/cobrados
- [x] Botão "Recalcular notas pendentes" na Regra de Cálculo do Frete, com resultado na tela
- [x] Botão conferido na tela do escritório (visível e habilitado na Fugini); o recálculo real das 33 notas fica para o usuário clicar

## Inclusão de notas após recebimento — 30/11/2026
- [x] Botão Adicionar notas por XML na carga recebida ativa, com importação individual/agrupada existente.
- [x] Recebimento complementar confirma somente notas pendentes, preserva identidade original e mantém bloqueios de cargas inativas.
- [x] Conferidos como escritório: botão na carga recebida 53930043, seleção de XML, rejeição da NF 250405 já cadastrada, tela móvel, repetição idempotente sem alteração de dados/histórico e bloqueio de nota externa; 34 testes passaram e compilação sem erros. Nenhuma nota real foi adicionada ou recebida; sem publicação.
- [ ] Receber uma NF nova real pelo botão — depende de XML ainda não cadastrado e confirmação física do escritório.
- [x] Substituir setinhas e posição manual por arraste na sequência de carregamento; histórico e resumo financeiro em janelas pop-up.

## Valor fixo por grupo de cidades — 30/11/2026
- [x] Regra de frete do fornecedor: "Possui valor fixo por grupo de cidades?" com janela pop-up para montar grupos (nome, valor fixo por nota e cidades), sem repetir cidade entre grupos; demais cidades seguem o método padrão.

## Ajustes Depósito — 02/12/2026
- [x] Transportadora com reticências e nome completo ao apontar; colunas com largura fixa.
- [x] Ocorrência destacada apenas no número da NF, inclusive nos grupos, abrindo a consulta compartilhada sem botão duplicado nem cor na linha inteira.

## Sequências padrão e telas mais limpas — 02/12/2026
- [x] Depósito: ordem inicial disponível → em planejamento → separação → em rota; nota reservada em planejamento mostra "Em planejamento".
- [x] Cargas de Entrada: ordem inicial pela data de carregamento, mais recentes primeiro (confirmado pelo dono).
- [x] Cargas Montadas: filtros por coluna, ordem separação/carregamento → em rota → finalizada, clique na linha abre, um único menu Ações.
- [x] Agendamentos: coluna Carga com link direto para a carga.
- [x] Entregas em Rota: uma linha por carga que expande as notas, menu Ações por nota, sem coluna Status e sem Entregas concluídas (reversão de aprovação movida para Notas Entregues).

## Nomes de fornecedores — 02/12/2026
- [x] Usar nome fantasia em telas, consultas, filtros e impressões, sem mudar dados fiscais; razão social quando vazio. Conferidos cadastro, NF 2563604, consulta, busca, impressão, entrada e mapa de saída; sem publicação.

## Taxa fixa única — 04/12/2026
- [x] Aplicar adicional de cidades uma vez por agrupamento, com imposto e memória por nota.
- [x] Atualizar ao agrupar/desagrupar, preservando valores manuais e bloqueando grupos com fretes fechados/cobrados.
- [x] 45 testes locais e teste transacional real (agrupar/desagrupar/manual) passaram; consulta de carga real conferida como escritório nos dois modos, total R$22.909,30; nove grupos abertos da Itambé corrigidos com histórico. Sem publicação.

## Baixa de notas — 05/12/2026
- [x] Tornar motorista, veículo e canhoto opcionais na baixa do escritório; manter data, autoria, vínculos e bloqueios.
- [x] Validar baixa sem anexos e sem recursos: 60 testes locais e teste transacional com leitura de entrega/financeiro/histórico e bloqueios de data, duplicidade e acesso; alterações reais desfeitas. Janela autenticada e envio sem campos conferidos com interceptação para não baixar uma nota real; gravação persistente pela tela não executada.

## Ocorrências — edição de produtos
- [x] Editar produto, quantidade, tipo e descrição; remover produto ou excluir ocorrência com justificativa e histórico preservado.
- [x] Validar permissões, produto fiscal e leitura das alterações pela tela: 24 testes locais e teste transacional com troca/remoção/exclusão e rollback passaram; quantidade editada, lida após recarga e restaurada pela tela do escritório. Histórico de validação mantido; nenhuma ocorrência real excluída. Acesso temporário revogado; compilação OK; sem publicação.

## Atualização 07/12/2026 — Portal mobile, Dashboard financeiro, otimização visual
- [x] 29 Portal Mobile do Escritório: canhoto com baixa, devolução/recusa pendente de tratamento, recibo de descarga, histórico e fila sem conexão.
- [x] Recibos de Descarga no Cliente (a "Alteração 22" não existia no projeto): base criada, tela de consulta e situação da cobrança.
- [x] 30 Dashboard Financeiro: indicadores, filtros, resumo por fornecedor, gráficos, pendências, resultado por carga, PDF/Excel.
- [x] 27 Visual: tabelas, totais, cabeçalhos e botões de linha padronizados no estilo compartilhado; ações de estoque de devolução em menu.
- [ ] Validação externa: câmera real em Android/iPhone e leitura automática de documentos reais — depende de aparelho e documentos.
- [ ] Cadastro de recibo de descarga pelo computador e prazo de pagamento por fornecedor (para marcar cobranças vencidas) — aguardam definição do usuário.
- [ ] Revisão visual tela a tela (menus "Ações" nas demais tabelas) — feito só o padrão compartilhado; telas individuais não foram redesenhadas.

- [x] Filtros no cabeçalho: Estoque de Devoluções, Notas de Devolução e Notas Entregues, seguindo FilterTh/FilterPopover; seleção em cascata, ordenação e limpeza. 16 testes passaram e compilação OK; sem alteração de registros ou publicação.
- [ ] Conferência dos filtros nas três abas com registros reais — bloqueada porque a sessão disponível abre somente o portal do motorista, sem acesso às abas do escritório.

- [x] Leitor de Code 128 no Portal do Escritório; chave digitada ou lida com validação. Foto sintética lida na tela e chave preenchida; permissão negada tratada.
- [x] MeuDANFE: conexão segura, XML/PDF por chave e importação pelo fluxo existente no depósito, carga de entrada e portal; consulta compartilhada abre DANFE. Busca de nova NF-e separada e confirmada, nunca automática.
- [x] Validar leitura e permissões: 13 testes passaram; tela mobile e desktop com conta operacional de teste, consulta real retorna ausência de documento no MeuDANFE; sem busca paga ou alteração de notas reais.
- [ ] Conferir download de XML/PDF e importação completa com documento disponível na conta MeuDANFE; as 8 notas existentes consultadas não estavam na conta. Câmera física depende de aparelho.
- [x] Reforçar leitor ao vivo: foco contínuo quando disponível, Code 128 nativo com alternativa, leitura profunda e enquadramento sem corte; validação em vídeo de teste.
- [x] Substituir leitor ao vivo por foto direta (`capture="environment"`): leitura local da imagem inteira, alternativa de orientação/escala, chave validada e nova tentativa; conferido no Portal do Escritório com conta operacional de teste, fotos normal/girada e ilegível, sem erros e sem alterar notas. 8 testes passaram; permissão temporária removida.
- [ ] Confirmar abertura da câmera nativa e leitura de DANFE real no celular físico — depende do aparelho/navegador do usuário; a seleção da foto e o preenchimento foram conferidos no navegador de teste. Sem publicação.
- [x] Financeiro Piracanjuba (09/12): linhas agrupadas, trava de entrega do grupo, filtros por coluna, CT-e/carga/DFF e copiar para a planilha deles; DFF digitado na linha.
- [x] Piracanjuba: cópia na ordem carga, notas, valor do frete, DFF, CT-e, chave de acesso do CT-e (guardar a chave do CT-e na importação do XML).
- [ ] Piracanjuba: conferir com o dono se o XML do CT-e precisa ser anexado/baixado pelo sistema e se "carga" é o número do transporte da carga de entrada.
- [x] Retorno de nota em carga em rota (09/12): botão Retorno na carga, registro em carga_retornos, nota volta disponível, carga finaliza. Testado no banco com a carga 25 (desfeito); o retorno real da NF 249784 fica para o usuário clicar.
- [x] Excluir notas selecionadas junto do agrupamento manual do mapa: confirmação com motivo reutiliza a retirada segura da carga, preservando registros fiscais. Seleção, motivo obrigatório, retorno visual simulado e bloqueio em rota conferidos na tela; 46 testes passaram. Nenhuma nota real foi excluída; sem publicação.
- [x] Corrigir local do botão: Excluir notas selecionadas junto de Agrupar notas nas Cargas de Entrada, usando a exclusão existente de notas não recebidas e sem vínculos. Conferidos botão, seleção de duas NFs, confirmação e bloqueio de NF recebida na tela; 12 testes passaram, revisão sem achados e compilação OK. Nenhuma exclusão real confirmada; sem publicação.

## Padronização numérica 10/12
- [x] Padronizar pesos e reais com duas casas decimais nas telas e impressões, preservando cálculos.
- [x] Conferir testes e apresentação do padrão: 345 testes passaram; Agendamentos, impressão por dia e Depósito conferidos com conta temporária, sem alterar notas.

## Piracanjuba 15/12
- [x] Financeiro Piracanjuba/Piracanjuba-13: abrir ordenado por carga decrescente, sem Descarga/Diária, Teresina separada das demais, cópia recusa mistura e Teresina copia no modelo da planilha de capitais (NFS).
- [ ] Conferir na tela a separação de Teresina e a cópia nos dois modelos — a sessão de teste não abriu por causa da manutenção do Lovable Cloud em 15/12; regras cobertas por teste e compilação OK.

## Piracanjuba-13 — pagamentos por documento 16/12
- [x] Registrar título do envio e preservar os valores/documentos cobrados.
- [x] Listar envios por CT-e/NFS-e e baixar apenas os documentos selecionados.
- [x] Verificar seleção, pagamento individual, estorno e preservação das demais cobranças — navegador com respostas simuladas, 389 testes passaram; sem pagamentos reais registrados.

- [x] Fornecedores / Cadastro / Frete: percentual do valor da NF por faixa de quilometragem; 33 testes locais e teste real de cálculo passaram, tela e salvamento conferidos com respostas simuladas, sem alterar contratos reais.

## Paquetá — exportação e boletos 17/12
- [x] Exportar as notas selecionadas em Excel com peso, valor das NFs e fretes totalizados; retirar CT-e/NFS-e, Descarga e Diária.
- [x] Exigir título, boleto e vencimento no envio e mostrar esses dados nas cobranças agrupadas.
- [x] Conferir download, envio e apresentação sem alterar cobranças reais: duas NFs marcadas antes/depois da busca permaneceram no Excel, totais e fórmulas sem erros, campos obrigatórios e grupo com boleto/vencimento. Revisão automática corrigiu a seleção oculta por filtros; 401 testes passaram e compilação OK. Envio à API foi simulado, sem criar cobrança real.

## Planilha de chaves — 18/12
- [x] Modelo Excel com chaves em texto, validação e busca em lote na janela existente.
- [x] Importação individual/agrupada em Notas e Cargas de Entrada. 409 testes passaram; download, perda de dígitos, chaves repetidas, falhas isoladas, dois modos no Depósito e portal móvel conferidos com respostas simuladas, sem inserir notas reais. Revisão corrigiu a oferta de agrupamento no portal (individual).

## Lopes — 18/12
- [x] Somar serviços ao frete exibido e enviado, preservando cobranças anteriores; recibos compartilhados divididos sem duplicar.
- [x] Folha detalhada com dados da Transmerida, escolha de colunas e totais. Tela, edição de serviços, seleção escondida por busca, impressão e envio conferidos com respostas simuladas, sem cobranças reais; 412 testes passaram. Impressora física não testada.

## Lopes — boleto no envio 18/12
- [x] Número e vencimento obrigatórios na confirmação; dados preservados na cobrança enviada, sem alterar valores ou cobranças anteriores. 19 testes passaram e confirmação conferida no navegador com respostas simuladas, sem criar cobranças reais.

## Financeiro por fornecedor — linhas e filtros 18/12
- [x] Alternar linhas/cartões e filtrar fornecedores pelas etapas existentes, mantendo valores e acesso.
- [x] Conferir filtros, alternância, recarga, seleção por coluna, abertura do fornecedor e tela móvel com dados simulados; 11 testes passaram, sem criar cobranças reais.

## NORSAL — financeiro 18/12
- [x] Manter CT-e/NFS-e e colocar Frete total após Descarga e Diária, com frete original separado.
- [x] Somar descarga e diária ao total sem alterar frete ou base do imposto; envio específico com serviços por nota. 11 testes passaram; tela e envio conferidos com respostas simuladas, sem criar cobranças reais.

## Recibos de descarga — cadastro manual 18/12
- [x] Cadastrar na aba (nota, produtos, anexo, valor) e após a baixa; valor refletido na Descarga do Financeiro. Cadastro na aba conferido no navegador com respostas simuladas (sem criar recibos reais); o passo do recibo após a baixa compilou, mas não foi exercitado no navegador.

## Recibos de descarga — fotos pendentes 18/12
- [x] Celular envia só a foto; computador atribui nota e valor ou descarta. Regras testadas no banco com tudo desfeito (foto não cria valor, exige nota, só vira um recibo); telas do celular e do computador conferidas com respostas simuladas. Descarte e câmera real do celular não exercitados.

## Controle de Frota e RH/Administrativo — 20/12
- [x] Controle de Frota: avisos, painel por veículo, documentos com arquivo, pneus com histórico de movimentações, manutenções e compras com totais.
- [x] RH/Administrativo (só administradores, confirmado pelo dono): documentos da empresa, funcionários com salário, CNH, ASO, férias, documentos e histórico de salário.
- [x] Avisos em 45, 30 e 15 dias e vencido, na primeira aba e no cabeçalho. 20 testes de regras; regras de pneus, salário e acesso testadas no banco com tudo desfeito; telas conferidas com dados simulados (computador e celular), sem gravar registros reais. Abertura de arquivo anexado, exclusão, renovação e edição não exercitadas no navegador.

## Baixa rápida, recusa e refatura — 19/12
- [x] Luzinha nas cargas em rota (Cargas Montadas, Entregas em Rota e Baixa de Canhotos).
- [x] Tela Baixa de Canhotos no computador: número, conferência, canhoto arrastado/colado opcional e próxima nota.
- [x] Cliente recusou (computador e celular), Aguardando refatura e refatura em uma ou várias notas com histórico nas duas pontas; lista em Notas de Devolução.
- [x] Assistente de IA para montagem de cargas — pedido em 19/12 e feito abaixo.

## Assistente de montagem de cargas — 19/12
- [x] Aba Assistente de montagem: carros do dia com capacidade, orientações fixas e do dia, sugestão por carro com peso, ocupação, ordem das cidades e notas; mover cidade; criar planejamentos.
- [x] 9 testes de regras; sugestão real da IA com as 40 notas livres e 73 cargas do histórico (sem gravar nada); tela conferida com respostas simuladas no computador e no celular; motorista real recusado pelo servidor.
- [ ] Sugestão pedida pela tela com conta do escritório e criação real de planejamento — a conta de conferência é de motorista; depende do uso pelo escritório.

## Assistente de conversa — 20/12
- [x] Botão redondo no canto das telas do escritório, conversa por texto e áudio, avisos calculados pelo sistema, saudação e resumo do dia, lembretes e aprendizados.
- [x] Conferido com usuário de teste do escritório, dados reais e respostas reais da IA: saudação, resumo do dia, carros livres, consulta de nota, áudio transcrito, conversa guardada após recarregar, celular, aviso que abre a tela e limpeza da conversa. 13 testes de regras.
- [x] Nome escolhido pelo dono: Assistente.
- [ ] Lembrete e aprendizado criados pela conversa e consulta de salários como administrador — não exercitados no navegador para não deixar registros de teste.

## Alteração 31 — Nova identidade visual (20/12/2026)
- [x] Três temas (Clássico, Executive padrão, Executive Dark) com seletor no cabeçalho, troca imediata e preferência salva por pessoa.
- [x] Cores, tabelas, botões, campos, janelas, notificações, status dos Agendamentos e gráficos centralizados nos temas; impressões continuam em papel branco.
  - Conferido com conta de teste do escritório: troca sem recarregar mantendo o texto digitado, preferência seguindo a conta em navegador limpo, cores oficiais, impressão branca a partir do tema noturno, cabeçalho no celular; 478 testes passaram.
- [ ] Menus "Ações" tela a tela: feitos só os botões de canhoto e de imprimir planejamento (viraram ícones); demais telas mantêm os botões atuais.
- [x] Cores de linha por cliente em Agendamentos nos temas novos — cinza neutro, amarelo da identidade e azul discreto; clássico preservado.

## Mapa da rota da carga — 20/12/2026
- [x] Botão "Ver rota no mapa" dentro da carga: cidades numeradas na ordem de entrega (inversa ao carregamento), saindo de Teresina, verdes quando todas as notas da cidade têm baixa, próxima parada destacada e lista das notas por cidade. Mapa gratuito, sem Google Maps.
- [ ] Posição real do caminhão (plano futuro do dono) — depende de o celular do motorista enviar a localização; hoje o mapa só usa as baixas.

- [x] Correção 21/12: rota de baixo para cima, último carregado primeiro entregue; carga 86 conferida começando em Campo Maior, sem mudar o carregamento salvo.

## Atualização de foto do canhoto — 21/12/2026
- [x] Botão Atualizar foto na aba Canhotos, prévia e motivo; versões preservadas e consultas atualizadas sem refazer baixa ou financeiro.
- [x] Janela, prévia, salvar, cancelar e concorrência conferidos no computador e no celular com respostas simuladas; consulta sem botão; 6 testes passaram. Nenhum canhoto real da equipe foi substituído.

## Baixa pela aba lateral da nota — 21/12/2026
- [x] Botão "Dar baixa nesta nota" na aba lateral aberta pelo número da NF; foto arrastável, com girar e recortar (vale em todas as janelas de baixa).
- [x] Baixa liberada também para nota em carga que ainda não saiu (separação/carregamento) — resposta do dono em 21/12; conferida no banco com teste desfeito.
- Conferido no computador e no celular com respostas simuladas; nenhuma nota real recebeu baixa.

## Cobrança da Caruplast — 21/12/2026
- [x] Tela própria no financeiro pela carta de acordo (descarga por tonelada, paletes, palete de madeira, carreta/truck/toco somando).
- [x] Folha de impressão com notas, composição do valor e dados bancários; reimpressão na cobrança enviada.
- [x] Terceiro carro confirmado pelo dono: Toco (R$ 700,00).

## Fugini — fluxo automático
- [x] Recebidas sem baixa em Pendentes de envio; baixa confirmada cria cobrança automaticamente sem duplicidade.
- [x] Conferir cálculo pendente, demais fornecedores e pagamentos preservados: 504 testes passaram; 16 notas pendentes e 52 cobranças automáticas conferidas no navegador; zero duplicidades ou diferenças de valor. Nenhum pagamento realizado.

## Faixas com intervalos não cobertos
- [x] Liberar espaços entre faixas no cadastro e manter sobreposições bloqueadas.
- [x] Conferir salvamento simulado com 0–43 e 250–300, simulação real em cidade dentro do intervalo e bloqueio de sobreposição; contratos reais não alterados.

## Urbano–São Gabriel
- [x] Frete total no final, somando descarga e diária na tela e no envio.
- [x] Seis testes passaram; navegador conferiu colunas e soma 100 + 50 + 20 = 170 com envio simulado, sem cobrança real. Urbano–Formosa excluída pela identidade do fornecedor.

## Cadastro manual na carga de entrada — 22/12/2026
- [x] Opção Manual no menu Importar/Adicionar notas, com dados fiscais, fornecedor, destinatário, valores e observações; nota fica vinculada à carga e aguardando chegada.
- [x] Validações e duplicidade por NF/série/fornecedor, incluindo zeros à esquerda; 60 testes passaram, computador e celular conferidos com gravação simulada e prova no banco totalmente desfeita. Nenhuma nota real foi adicionada.

## Urbano–Formosa — 22/12/2026
- [x] Frete total no final, somando descarga e diária; envio agrupado com boleto e vencimento obrigatórios.
- [x] 25 testes passaram; navegador conferiu cinco notas somando R$ 850,00, exigência dos dois campos, envio agrupado e boleto/vencimento em Enviadas com respostas simuladas. Nenhuma cobrança real criada; envio real não exercitado.

## Banzeiro-Cajuína — 23/12/2026
- [x] Frete persistente de R$ 2 por volume, campo no topo e preservação das cobranças enviadas.
- [x] Tabela sem CT-e/Diária/Descarga e impressão das notas selecionadas com bancos e totais.
- [x] 530 testes passaram; cálculo real da NF 1626 (350 volumes × R$ 2 = R$ 700) conferido; seleção, alteração de preço, envio e impressão com bancos conferidos no navegador com respostas simuladas, sem criar cobrança real. Impressora física e envio real não exercitados.

## Far Linhares — boleto no envio 23/12/2026
- [x] Número e vencimento obrigatórios por grupo selecionado, preservando frete e cobranças anteriores.
- [x] Conferidos os dois campos obrigatórios, envio único de duas notas e apresentação do boleto/vencimento em Enviadas, com respostas simuladas; 12 testes passaram, revisão sem achados. Nenhuma cobrança real criada.

## Edição de notas de entrada com senha — 23/12/2026
- [x] Edição dos campos da nota com senha verificada no servidor, autoria e versões preservadas.
- [x] 536 testes passaram (6 integrações já desativadas); edição, versões, histórico, autoria, conflito, duplicidade e bloqueio operacional conferidos no banco com transação desfeita. Formulário e envio conferidos no computador/celular com respostas simuladas; revisão sem achados e compilação OK. Nenhuma nota real alterada. Senha correta não exercitada pela tela contra o servidor real.

## Ordenação acumulada — 24/12/2026
- [x] Acumular ordenações por coluna, manter prioridades e mostrar a ordem nos cabeçalhos, incluindo Depósito e URLs de Entrada/Financeiro.
- [x] Conferidos Depósito, Rancheiro, Agendamentos e Carga de Entrada com dados simulados; 552 testes passaram e compilação OK. Nenhum registro real alterado.

## Itambé — financeiro 24/12
- [x] Notas do mesmo agrupamento salvo em uma linha, número de transporte, CT-e/NFS-e e retirada de Diária/Valor NF; seleção conserva os registros individuais e valores.
- [x] Conferido no computador e celular com respostas simuladas: grupo, transporte, documento, total, seleção, confirmação sem envio real e pesquisa. 31 testes passaram; compilação OK.

## Pesquisa de produtos — 29/12/2026
- [x] Consulta em Cargas de Entrada por código/nome, dados por nota e preços pelo XML original, sem alteração fiscal.
- [x] 14 testes passaram; busca por código/nome sem acentos, preço/total/NCM do XML, notas separadas, ausência de resultados/chave e apresentação no computador/celular conferidos com respostas simuladas. Consulta contra MeuDANFE real não exercitada.

## Doca no mapa de carregamento — 30/12/2026
- [x] Campo Doca no Registro do mapa preenchido, salvo junto dos demais dados e impresso em nova linha do quadro de identificação.
- [x] Preenchimento, salvamento, recarga, limpeza opcional e download conferidos no computador/celular com respostas simuladas; PDF renderizado sem cortes na linha Doca; 13 testes do mapa/agrupamento passaram e compilação OK. Nenhuma carga real alterada; impressora física não exercitada.

## Financeiro do Rancheiro por romaneio — 30/12/2026
- [x] Pendentes de envio com uma linha por romaneio, notas ao clicar, seleção só com todas as notas entregues, boleto e vencimento no envio, desconto de devolução visível.
- [x] 7 testes da regra passaram; lista, bloqueios, abertura das notas e envio com boleto conferidos no computador/celular com respostas simuladas. Envio real de cobrança não exercitado.

## Itambé: CT-e digitável e descarga por fora — 30/12/2026
- [x] Coluna CT-e / NFS-e virou campo de digitação por linha agrupada, mostrando o já atribuído; Descarga ficou só informativa (não soma no frete).
- [x] Aba "Descargas cobradas por fora": junta recibos, soma, gera mensagem com tabela, marca como faturada e enviada, recebida ou desfaz, usando a situação já existente do recibo.
- [x] Conferido no computador/celular com respostas simuladas; nenhum recibo real alterado. Texto da mensagem aguardando revisão do dono; envio real de e-mail não exercitado.

## Itambé: número da fatura na descarga por fora — 30/12/2026
- [x] Campo "Número da fatura" no diálogo de faturamento, obrigatório; número guardado no recibo, mostrado na lista de faturadas e enviadas e limpo ao desfazer.
- [x] Regra aplicada também na tela de Recibos de Descarga; banco recusa marcar como cobrado sem o número.
- [x] 7 testes do Itambé passaram; diálogo, coluna Fatura e desfazer conferidos no computador/celular com respostas simuladas. Nenhum recibo real alterado.
