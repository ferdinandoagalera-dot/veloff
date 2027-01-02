# Registro da sessão — Trajeto por etapas (sem códigos)

## 1. Contexto e pedido

O trabalho foi feito no projeto VELOFF, em `/workspace/projects/veloff`, branch `main`, com o objetivo de evoluir o registro de trajeto para um modelo por etapas e paradas, com tolerância de 30 segundos, contador regressivo, modal e aviso por voz, pausa e encerramento, além de reconciliação quando o celular volta do segundo plano.

Foi pedido que a validação fosse feita apenas no servidor local, sem deploy, e que ao final tudo fosse commitado e enviado ao repositório remoto.

## 2. Correções e ajustes anteriores às etapas

Antes da implementação principal, foram ajustados pontos de experiência e funcionamento:

- O modal de voz para informar o destino passou a abrir quando o microfone realmente inicia, e não antes.
- Foi corrigido o encadeamento entre falar e escutar o destino.
- O botão de fechar do modal de destino passou a apenas cancelar, sem abrir outra folha por engano.
- A opção SEM DESTINO foi movida para o modal de voz do destino e, ao ser tocada, inicia o trajeto automaticamente.
- O botão de encerramento passou a se chamar ENCERRAR TRAJETO.
- O service worker foi ajustado para tentar a rede primeiro, com tempo limite curto, usando o cache como reserva quando o servidor local demora ou o celular está em segundo plano.
- O cache foi versionado até chegar à versão final desta entrega, `veloff-v76`.

## 3. Plano do modelo por etapas

O comportamento consolidado ficou assim:

- Movimento é reconhecido acima de 4 km/h, com confirmação por histerese para evitar ruído de GPS.
- Parada é reconhecida abaixo de 1 km/h, também com confirmação para evitar oscilações.
- Ao iniciar o trajeto, o veículo pode ficar parado sem disparar o contador de 30 segundos; a primeira etapa só nasce quando o carro começa a andar.
- Paradas de até 30 segundos são micro-paradas: pertencem à mesma etapa e não abrem modal.
- Ao completar 30 segundos parado, a etapa anterior é encerrada retroativamente no instante em que a parada começou e abre-se a tela de decisão com as opções Nova etapa, Pausar e Encerrar.
- Se o carro voltar a andar antes de o motorista responder, o sistema entende automaticamente que é uma nova etapa, fecha o modal, retoma a filmagem/transmissão e continua o registro.
- Se o motorista escolher Nova etapa enquanto ainda está parado, o sistema aguarda o carro voltar a andar para abrir a nova etapa; a parada continua aberta e o tempo parado continua sendo contabilizado até o movimento.
- Se escolher Pausar, a pausa é manual e o tempo pausado é contabilizado separadamente; ao retomar, a próxima movimentação abre uma nova etapa.
- Se escolher Encerrar, a parada e o trajeto são finalizados, a transmissão é encerrada e o resumo é mostrado.
- O início do trajeto pelo modal de destino ou pela opção SEM DESTINO já começa a gravar automaticamente, respeitando a configuração de vídeo.
- O vídeo/transmissão acompanha o controle: fica pausado enquanto há decisão aberta e volta ao iniciar a etapa ou ao retomar.

## 4. Simulações realizadas

Foram simulados 15 cenários principais, todos aprovados nos testes automatizados:

1. Semáforo de 20 segundos: a parada curta é registrada, mas a mesma etapa continua e nenhum modal aparece.
2. Parada de 45 segundos com movimento antes da resposta: o modal aparece uma única vez aos 30 segundos; quando o carro anda, o sistema fecha a parada, escolhe automaticamente Nova etapa e abre a etapa seguinte.
3. Escolha manual de Nova etapa enquanto parado: o estado passa a aguardar movimento, não pede decisão novamente e a etapa só começa quando o carro volta a andar.
4. Escolha de Pausar e retomada após duas horas: o tempo pausado é preservado e, ao andar novamente, uma nova etapa é aberta.
5. Escolha de Encerrar durante a decisão: a parada e o trajeto são fechados corretamente.
6. Quatro minutos fora do app com o carro andando: a etapa continua, a lacuna é registrada e a distância da lacuna não é inventada.
7. Saída para o WhatsApp parado: ao voltar andando após 30 segundos, ocorre Nova etapa automática; ao voltar parado, abre-se a decisão.
8. Carro andou durante o período em segundo plano e voltou parado no mesmo ponto: a etapa é encerrada no momento em que o app perdeu visibilidade, a parada é aberta nesse mesmo instante e a decisão aparece na volta.
9. Início sem destino e cinco minutos parado: nenhuma etapa ou decisão é criada antes do primeiro movimento.
10. Três micro-paradas na mesma etapa: todas ficam registradas como curtas, sem abrir nova etapa.
11. Pausa manual durante movimento: a etapa é fechada e, ao retomar e andar, outra etapa começa.
12. Encerramento manual durante movimento: a etapa é fechada e o trajeto para.
13. Trajeto salvo e restaurado: etapas, paradas e estado são mantidos e o contador continua corretamente.
14. Movimento durante segundo plano dentro da tolerância de 30 segundos: a mesma etapa é mantida e a micro-parada é encerrada como retomada.
15. Atualização do último ponto conhecido em segundo plano: a reconciliação usa esse ponto para detectar a lacuna.

Além disso, foi validada a persistência de etapas, paradas e lacunas no banco SQLite por meio da API, com leitura de volta confirmando os dados gravados.

## 5. Falhas de raciocínio encontradas e mitigações

- Pedir decisão a cada semáforo longo poderia gerar modais e falas demais. Mitigação: só abrir modal com a tela visível; se o carro andar, resolver automaticamente como nova etapa, sem bloquear a tela em movimento.
- O GPS em segundo plano não é confiável no Android/Horus. Mitigação: registrar lacunas, reconciliar por horário e deslocamento e nunca inventar distância ou rota do período sem dados.
- Timers podem ser congelados em segundo plano. Mitigação: usar horários absolutos e recalcular ao voltar, na chegada de GPS e a cada atualização visível.
- Ruído de GPS poderia criar etapas e paradas falsas. Mitigação: faixas de velocidade com histerese, confirmação por tempo e descarte de leituras ruins.
- Havia risco de contar o mesmo tempo como movimento e parada. Mitigação: separar claramente movimento, parado, pausado e lacuna, com fechamento retroativo da etapa no início da parada.
- A lógica antiga de pausa automática por imobilidade conflitava com o novo modelo. Mitigação: substituir a lógica antiga pela máquina de estados de etapas.
- Se o usuário ficasse parado sem responder, o modal não deveria disparar voz em segundo plano. Mitigação: ao ocultar o app, não falar nem insistir; ao voltar, avaliar o estado e mostrar a decisão apenas se ainda estiver parado.
- Pausa manual somada a carro andando: a pausa só termina quando o usuário tocar em Retomar; depois disso, a primeira movimentação acima do limite abre uma nova etapa.
- O vídeo pausado durante a decisão poderia deixar o espectador sem imagem. Decisão adotada: pausar enquanto o modal está aberto e retomar ao iniciar a etapa, mantendo a conexão.

## 6. Decisões consolidadas

- O contador de 30 segundos não começa antes da primeira etapa.
- Paradas de até 30 segundos mantêm a mesma etapa.
- A etapa anterior é encerrada retroativamente no início da parada quando a tolerância estoura.
- Movimento antes da resposta equivale automaticamente a Nova etapa.
- Depois de escolher Nova etapa parado, a parada só fecha quando o carro volta a andar.
- Tempo em segundo plano é tratado como lacuna separada, não como movimento ou parada.
- Pausa é manual; após retomar, é necessário movimento para abrir a etapa seguinte.
- A resposta ao modal é feita pelos botões, com aviso falado; não foi implementado reconhecimento de voz para escolher a opção.
- Em caso de dúvida sobre deslocamento em segundo plano, o sistema evita inventar trajeto e prioriza o último ponto conhecido.

## 7. O que foi implementado

- Nova máquina de estados de etapas, paradas e lacunas, isolada em `js/stages.js`.
- Integração no aplicativo em `app.js`, incluindo início, pausa, retomada, encerramento, tela principal, folha do trajeto, resumo, restauração do trajeto ativo e reconciliação ao voltar do segundo plano.
- Novos elementos de interface em `index.html`: contador regressivo e modal de decisão com os três botões.
- Estilos correspondentes em `styles.css`.
- Persistência ampliada no servidor e no banco SQLite para guardar etapas, paradas, lacunas, estado das etapas, tempo pausado e tempo de lacuna.
- Service worker atualizado para a versão `veloff-v76` e inclusão do novo módulo no pré-cache.
- Testes automatizados para os cenários de etapas e para a persistência no servidor.
- Documento de plano e decisões em `PLANO-ETAPAS.md`.

## 8. Validação e publicação

- Foram executados 25 testes automatizados, todos passando.
- O servidor local foi reiniciado na porta 8787 e as páginas e os arquivos principais responderam com sucesso.
- A migração do banco local para guardar os novos dados foi aplicada na inicialização.
- Tudo foi commitado no branch `main` com o identificador `b36b73f`.
- O commit foi enviado ao repositório remoto com sucesso.
- Não foi feito deploy em produção.
- Os arquivos de captura de memória `server.heapsnapshot` e `tui.heapsnapshot` não foram incluídos no commit.

## 9. Limites e pontos em aberto

- O Android e o ambiente Horus podem congelar o servidor local, os timers e a localização quando o aplicativo fica em segundo plano; por isso a reconciliação usa heurísticas e não garante rastreamento contínuo nesse período.
- Se o app for encerrado à força sem salvar um retrato de segundo plano, a lacuna pode não ser contabilizada separadamente, embora etapas, paradas e estado já salvos sejam restaurados.
- O modal de decisão de 30 s continua com botões e aviso falado; a escolha falada foi adicionada por meio de um menu por voz separado, aberto com a palavra MENU.
- O vídeo continua conectado durante a pausa, com os trilhos desabilitados, em vez de encerrar e reabrir a transmissão.
- O agrupamento estatístico de paradas muito próximas não foi implementado; cada parada é registrada separadamente.

## 10. Situação nova: trânsito parado, veículo lento e congestionamento

Esta situação não tinha sido tratada explicitamente no plano original. Foi simulada com a lógica atual e o resultado é parcial: alguns casos funcionam bem, mas há lacunas importantes para trânsito lento na faixa de 1 a 4 km/h.

### Casos simulados

1. Trânsito parado prolongado, como acidente ou congestionamento de vários minutos: funciona. O modal e o aviso por voz aparecem uma única vez aos 30 segundos parado; não ficam repetindo a cada ciclo. Quando o carro volta a andar acima de 4 km/h, o sistema escolhe automaticamente Nova etapa e retoma a filmagem. Em congestionamentos muito longos, o motorista pode optar por Pausar.
2. Parada-e-anda repetido, com ciclos de 20 segundos parado e alguns segundos andando: funciona. Cada parada curta fica registrada como micro-parada, a etapa continua a mesma e nenhum modal é aberto.
3. Já em movimento e passando a seguir um ônibus ou carro lento a 2 ou 3 km/h: funciona. O veículo continua sendo tratado como em movimento, a etapa permanece aberta e o tempo não é confundido com parada.
4. Viagem longa com acidente e longo período em segundo plano: a lacuna é registrada e, ao voltar, o sistema reconcilia o estado. Se o carro estiver andando, mantém ou abre etapa; se estiver parado, mostra a decisão. O tempo sem dados não é inventado como distância.
5. Iniciar o trajeto já atrás de um veículo lento a 2 ou 3 km/h: existe uma lacuna. Como a primeira etapa exige movimento acima de 4 km/h, o sistema permanece em espera e nenhuma etapa é aberta enquanto a velocidade ficar nessa faixa.
6. Parar por 20 a 29 segundos e depois voltar a se arrastar a 2 ou 3 km/h: existe uma lacuna. O sistema continua contando os 30 segundos como se estivesse parado e pode abrir a decisão mesmo com o carro já se deslocando lentamente.
7. Estar na decisão aberta e o trânsito começar a andar devagar, a 2 ou 3 km/h: existe uma lacuna. O modal não é fechado automaticamente e a nova etapa não começa até o carro passar de 4 km/h.
8. Escolher Nova etapa parado e depois seguir em trânsito lento a 2 ou 3 km/h: existe uma lacuna. O sistema continua aguardando movimento e só abre a nova etapa quando passar de 4 km/h.

### Conclusão

O modelo resolve bem o trânsito parado clássico, o congestionamento longo, o stop-and-go e o caso de já estar em movimento atrás de um veículo lento. Ele não foi pensado para reconhecer deslocamento lento na faixa intermediária entre 1 e 4 km/h como movimento válido. Essa faixa foi deixada como zona morta para evitar ruído de GPS, mas em cidade ela aparece com frequência atrás de ônibus, em filas e em congestionamentos que começam a fluir.

### Mitigação recomendada

Tratar deslocamento lento confirmado como movimento, sem baixar demais o critério e sem voltar a sofrer com ruído de GPS. A ideia é manter a detecção principal acima de 4 km/h e acrescentar uma confirmação de progresso lento, por exemplo velocidade sustentada acima de aproximadamente 2 km/h ou deslocamento real acumulado em alguns segundos, usando também a precisão do GPS. Essa confirmação serviria para:

- abrir a primeira etapa mesmo em trânsito lento;
- encerrar uma micro-parada quando o carro começa a se arrastar;
- fechar automaticamente o modal e iniciar Nova etapa quando o carro sai do congestionamento devagar;
- abrir a etapa após a escolha manual de Nova etapa durante fluxo lento.

Também é importante limitar o número de micro-paradas muito próximas ou agrupá-las apenas na exibição do resumo, para que um trajeto urbano com muitos semáforos não fique poluído com dezenas de registros curtos, sem alterar o registro bruto de tempo parado e movimento.

### Mitigação implementada

A confirmação de movimento lento foi implementada em `js/stages.js` para cobrir a faixa de 1 a 4 km/h sem transformar ruído de GPS em etapa:

- A velocidade lenta é reconhecida a partir de 1,1 km/h, sustentada por pelo menos 5 segundos.
- Também é exigido deslocamento real mínimo de 4 metros (ou 25% da precisão do GPS, se maior), evitando abrir etapa com o veículo parado e apenas oscilando a leitura.
- Um candidato lento abandonado por mais de 15 segundos é reiniciado.
- Parada de até 30 segundos seguida de arrasto lento retoma a mesma etapa quando o início do arrasto ocorreu dentro da tolerância.
- Modal de decisão aberto e início de fluxo lento fecham o modal automaticamente, registram Nova etapa automática e iniciam o novo trecho.
- Início do trajeto já em fluxo lento abre a primeira etapa após a confirmação por deslocamento.
- Escolha manual de Nova etapa seguida de arrasto lento abre a etapa seguinte sem esperar passar de 4 km/h.
- O horário de início do trecho é o início do candidato lento, preservando o tempo real de deslocamento.

Foram adicionados os cenários 17 a 23 em `test/stages.test.js`. Status: mitigação implementada e validada pelos testes automatizados.

## 11. Relatório do trajeto com trechos e paradas interativas

O relatório de detalhe do trajeto foi ampliado para contemplar a organização pedida:

- A seção de paradas foi substituída por TRECHOS E PARADAS, mostrando cada trecho com horário de início e fim, duração, distância, velocidade máxima e quantidade de paradas.
- As paradas ficam aninhadas dentro do trecho ao qual pertencem, com numeração, tipo (curta ou longa), horário, duração e desfecho. Paradas sem trecho identificado aparecem em um grupo separado, sem duplicação.
- O resumo rápido passou a exibir a quantidade de trechos, e os detalhes também mostram totais de trechos e paradas.
- O mapa do relatório agora desenha marcadores numerados para cada parada com coordenadas: amarelos para paradas curtas e vermelhos para paradas longas.
- Ao tocar em uma parada na lista, o mapa voa até o ponto, abre o balão com detalhes e coordenadas e destaca o item selecionado.
- Ao tocar em um marcador no mapa, a lista destaca e rola até a parada correspondente.
- Ao tocar em um trecho, o mapa enquadra os pontos e paradas daquele trecho.
- Há um botão Trajeto todo no mapa para voltar ao enquadramento completo.
- A linha do tempo também passou a descrever os eventos de trechos, paradas, tolerância, decisões e lacunas.
- O cache do aplicativo foi atualizado para veloff-v77.


## 12. Menu de comandos por voz

Foi implementado um menu por voz para uso sem tirar as mãos do volante durante o trajeto:

- Com o trajeto ativo, o reconhecimento de voz em português fica ouvindo a palavra-gatilho MENU.
- Ao dizer MENU, aparece uma tela com as opções PARAR, PAUSAR (ou RETOMAR quando pausado), VÍDEO e PONTO.
- As opções podem ser escolhidas por voz ou por toque na tela, como alternativa.
- PARAR pede confirmação falada (confirmar ou cancelar) antes de encerrar o trajeto.
- PAUSAR pausa o trajeto; quando pausado, a opção vira RETOMAR e o comando retomar/continuar também funciona por voz.
- VÍDEO inicia ou encerra a transmissão pelo comando de voz, reaproveitando a busca do canal e o fluxo já existente.
- PONTO abre a escuta da descrição; a próxima fala é gravada como descrição do ponto manual (evento `mark` com o campo `note`) e aparece na linha do tempo do relatório.
- O menu fecha sozinho após um período sem resposta, ao ocultar o app, ao encerrar o trajeto ou pelo comando fechar/cancelar.
- O reconhecimento é interrompido enquanto o app fala para evitar que a própria voz dispare comandos; também é interrompido ao iniciar o vídeo para liberar o microfone e retomado depois.
- O estado do trajeto restaurado ao reabrir o app volta a ativar os comandos de voz.
- O menu por voz funciona como complemento ao modal de 30 s; o modal continua com seus botões e aviso falado.

Também foi corrigida a expectativa do teste do cenário 23 para refletir que o trecho começa no instante do candidato lento (T0), e não no instante da confirmação. A suíte completa passou com 33 testes. O service worker foi atualizado para `veloff-v78`.

Limite conhecido: o comportamento real do reconhecimento contínuo junto com o microfone da transmissão, em segundo plano e no Android/Horus, ainda precisa ser validado em dispositivo físico; o navegador pode encerrar ou negar o microfone conforme o aparelho.
