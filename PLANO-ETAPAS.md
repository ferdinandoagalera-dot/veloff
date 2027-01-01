# Plano — Trajeto por etapas, paradas e tolerância de 30 s

Status: especificação para implementar (ainda não implementado).
Base: `app.js` atual (trajeto único, pausa automática após 10 s em `trackStillness`, botão `PARAR`).

## 1. Objetivo

Um trajeto é uma sessão longa (pode durar o dia inteiro). Ele é dividido em **etapas de movimento** e **paradas**, sem encerrar o trajeto a cada parada. Só o botão **ENCERRAR TRAJETO** encerra tudo (trajeto, gravação e filmagem/transmissão).

## 2. Início

1. Sem trajeto ativo, tocar no número abre a escolha:
   - **Informar destino** (voz ou teclado);
   - **SEM DESTINO**.
2. Escolheu destino ou SEM DESTINO: o trajeto é criado e começa a registrar imediatamente, sem outra tela.
3. Se o ajuste de vídeo automático para trajeto sem destino (`skipVideoAuto`) ou o modo de gravação do veículo mandar gravar, a filmagem/transmissão inicia junto.
4. O **✕** apenas cancela e fecha, sem criar trajeto e sem abrir a tela seguinte.

## 3. Conceitos e limites

- **Movimento confirmado:** velocidade passa de **4 km/h** (com histerese/confirmação para não disparar com ruído de GPS; sugestão: 2 leituras seguidas ou ~3 s).
- **Parada confirmada:** velocidade cai para ~**0 km/h** (sugestão: `< 1 km/h` por ~2 s).
- **Tolerância de parada:** **30 s** contados a partir do início da parada confirmada.
- **Etapa:** período de movimento. Pode conter micro-paradas de até 30 s.
- **Parada curta (micro-parada):** <= 30 s; registrada nas estatísticas, mas **não** fecha a etapa e **não** pede decisão.
- **Parada longa:** passou de 30 s; fecha a etapa anterior (com `endedAt` retroativo ao início da parada) e abre decisão.

## 4. Máquina de estados

Estados do trajeto:

- `idle`: sem trajeto.
- `awaitingMovement`: trajeto iniciado, ainda não andou (não conta tolerância de parada).
- `moving`: etapa aberta.
- `briefStop`: parado dentro dos 30 s; ainda pertence à etapa anterior; contador regressivo visível.
- `awaitingDecision`: passaram 30 s parado; etapa fechada; modal + voz pedem decisão.
- `paused`: pausado manualmente (pelo modal ou menu); nada é gravado até retomar.
- `finished`: encerrado por ENCERRAR TRAJETO.

Transições principais:

| Estado | Evento | Ação | Próximo estado |
|---|---|---|---|
| `idle` | Destino/SEM DESTINO | cria trajeto, inicia gravação/filmagem conforme ajuste | `awaitingMovement` |
| `awaitingMovement` | velocidade > 4 km/h | abre etapa 1 | `moving` |
| `moving` | parada confirmada | inicia tolerância 30 s, mostra contador regressivo | `briefStop` |
| `briefStop` | volta a andar antes de 30 s | fecha micro-parada, mantém a mesma etapa | `moving` |
| `briefStop` | 30 s esgotam | fecha etapa no início da parada; abre modal + voz | `awaitingDecision` |
| `awaitingDecision` | escolha **Nova etapa** | fecha parada; próxima movimentação abre nova etapa | `awaitingMovement` |
| `awaitingDecision` | volta a andar sem resposta | auto escolhe **Nova etapa** (segurança: não bloqueia quem dirige), fecha parada | `moving` (nova etapa) |
| `awaitingDecision` | escolha **Pausar** | fecha parada; pausa trajeto/gravação/filmagem | `paused` |
| `awaitingDecision` | escolha **Encerrar** | fecha parada, encerra trajeto e filmagem, gera resumo | `finished` |
| `paused` | Retomar | aguarda movimento; próxima movimentação abre nova etapa | `awaitingMovement` |
| qualquer ativo | **ENCERRAR TRAJETO** | fecha etapa/parada em aberto, encerra filmagem, salva e resume | `finished` |

Regras importantes:

- A etapa e a parada **não se sobrepõem**: a etapa fecha no instante em que a parada começou; a parada começa nesse mesmo instante.
- Micro-paradas ficam dentro da etapa, mas o tempo parado é contabilizado em `stoppedMs`.
- Ao iniciar o trajeto e ficar parado por muito tempo antes de andar, **não** dispara o modal dos 30 s (só vale depois que a primeira etapa de movimento começa). Recomendado; ver decisões abertas.
- O modal de decisão não aparece com o app em segundo plano; aparece ao voltar, se o carro continuar parado. Se o carro já estiver andando, aplica nova etapa automaticamente sem modal.
- Alcançar o destino não encerra o trajeto; só **ENCERRAR TRAJETO** encerra.

## 5. Contador e modal de decisão

- Durante `briefStop`: contador regressivo de **30 s → 0** visível na tela (regressivo, não apenas "parado há X s").
- Ao zerar: modal com três ações:
  1. **Nova etapa**
  2. **Pausar**
  3. **Encerrar trajeto**
- Voz acionada uma vez ao abrir o modal (ex.: “Você parou há 30 segundos. Nova etapa, pausar ou encerrar trajeto.”).
- Enquanto o modal estiver aberto e o carro parado, o tempo de parada continua contando.
- Se o carro voltar a andar (>4 km/h) com o modal aberto, auto seleciona **Nova etapa**, fecha o modal e segue sem interação.
- O contador deve usar timestamp absoluto (`deadline = stopStartedAt + 30000`), nunca só `setTimeout` (Android/Chrome congela timers em segundo plano).

## 6. Filmagem / transmissão

- A filmagem segue a mesma máquina de estados:
  - micro-parada <= 30 s: continua na mesma etapa;
  - 30 s esgotados: pausa a transmissão (desabilita tracks, mantendo ou não a conexão — ver decisão aberta) enquanto aguarda decisão;
  - **Nova etapa**: transmissão volta quando o carro voltar a andar;
  - **Pausar**: transmissão pausada;
  - **Encerrar** ou **ENCERRAR TRAJETO**: encerra a transmissão.
- Cada início/fim de etapa gera evento no trajeto para permitir segmentar replay/filmagem depois.

## 7. Dados a gravar

No trajeto (`trip`):

- `status`: `active` | `paused` | `finished`
- `stageSeq`, `stages[]`:
  - `id`, `startedAt`, `endedAt`, `durationMs`, `movingMs`, `distanceM`
  - `startLat`, `startLon`, `endLat`, `endLon`, `maxSpeedKmh`
  - `stopIds` (micro-paradas e paradas)
- `stops[]`:
  - `id`, `startedAt`, `endedAt`, `durationMs`, `lat`, `lon`
  - `kind`: `micro` | `long`
  - `stageBefore`, `stageAfter`
  - `resolution`: `moved` | `new_stage` | `paused` | `finished`
  - `promptedAt` (quando completou 30 s)
- `gaps[]` (períodos sem dados, ex.: app em segundo plano):
  - `from`, `to`, `durationMs`, `reason`: `background` | `no_gps`
  - `lastLat/Lon`, `resumeLat/Lon`, `displacementM`
- Tempos:
  - `elapsedMs` (tempo total desde o início, exceto pausa? definir: total de parede)
  - `movingMs` (só movimento real)
  - `stoppedMs` (todas as paradas, inclusive micro)
  - `pausedMs` (pausa manual)
  - `gapMs` (sem dados)
  - `distanceM`
- Eventos: `trip_started`, `stage_started`, `stage_finished`, `stop_started`, `stop_ended`, `stop_tolerance_expired`, `decision_prompted`, `stage_new`, `trip_paused`, `trip_resumed`, `gap_detected`, `trip_finished`.

Reaproveitar `stops[]` e o resumo existentes, corrigindo a semântica e removendo a pausa automática de 10 s.

## 8. App em segundo plano / telefone / WhatsApp

### O que dá e o que não dá para saber

- PWA/browser no Android **não garante GPS nem timers em segundo plano**. Ao sair para WhatsApp, ligação ou tela bloqueada, pode haver lacuna de posições e o `setTimeout` pode não disparar.
- Logo, não é possível afirmar com certeza o que aconteceu durante a lacuna. A solução é registrar o **último estado conhecido**, reconciliar ao voltar e marcar o período como **lacuna** quando não houver dados.
- Para rastreamento contínuo garantido em segundo plano seria necessário app nativo/serviço em primeiro plano; fora do escopo do PWA atual.

### Ao sair (`visibilitychange` hidden / `pagehide` / `blur`)

1. Gravar imediatamente no armazenamento local um snapshot:
   - `hiddenAt`, último fix (lat/lon/velocidade/precisão), estado da máquina, `stopStartedAt`, local da parada, se havia modal aberto.
2. Não encerrar nem pausar o trajeto.
3. Continuar aceitando fixes se o navegador entregar; fixes com intervalo anormal entram como lacuna.

### Ao voltar (`visibilitychange` visible / `focus` / `pageshow` / reabrir o app)

1. Recalcular tudo por timestamp absoluto (`Date.now()`).
2. Esperar um fix novo (ou timeout curto, ex.: 5 s) e comparar com o snapshot: tempo decorrido, deslocamento (haversine) e velocidade atual.
3. Decidir:

| Situação ao voltar | Interpretação | Ação |
|---|---|---|
| Estava em `moving`, voltou andando (>4 km/h) ou deslocou além do limiar | Carro seguiu andando; rota do período é desconhecida | Mantém a etapa, registra `gap` com `reason: background`; não inventa distância; `gapMs` separado |
| Estava em `moving`, voltou parado no mesmo ponto | Provavelmente parou pouco depois de sair | Fecha etapa no último fix conhecido; abre parada; se já passou de 30 s, mostra modal (sem voz enquanto não visível) |
| Estava em `moving`, voltou parado em outro ponto | Andou e parou durante a lacuna | Fecha etapa no `hiddenAt`; registra lacuna; parada começa na volta (marcar como aproximada); se >30 s, modal |
| Estava em `briefStop`, voltou antes de 30 s e andando | Movimento dentro da tolerância | Mesma etapa; fecha micro-parada |
| Estava em `briefStop`, voltou depois de 30 s e andando | Tolerância venceu durante o segundo plano | Auto **Nova etapa**; fecha etapa/parada com lacuna; sem modal |
| Estava em `briefStop`, voltou depois de 30 s e parado | Continuou parado | Mantém parada aberta; abre modal + voz ao ficar visível |
| Estava em `awaitingDecision` | Modal pendente | Reapresenta o modal; voz só uma vez e só com a tela visível |
| Estava em `paused` | Pausa manual | Continua pausado até o usuário retomar |
| App fechado/morto e reaberto | Restaurar trajeto do banco local | Aplicar as mesmas regras acima |

4. Telefone/overlay que não dispara `visibilitychange`: usar também `blur`/`focus` e `document.hasFocus()`. Se o app nunca perdeu foco, a lógica normal de parada já cobre.

## 9. Simulações

1. **Semáforo de 20 s:** anda 5 min → para 20 s → volta a andar.
   - Resultado: etapa 1 continua; micro-parada de 20 s registrada em `stops`; `stoppedMs += 20 s`; nenhum modal.
2. **Semáforo de 45 s com movimento antes de responder:** para 45 s → modal/voz aos 30 s → aos 42 s carro anda.
   - Resultado: etapa 1 fecha no início da parada; parada fecha aos 42 s; auto **Nova etapa**; etapa 2 começa aos 42 s; modal fecha; sem toque do usuário.
3. **Escolha “Nova etapa” parado:** para 40 s → usuário toca Nova etapa.
   - Resultado: estado `awaitingMovement`; a parada continua aberta e o tempo parado segue contando até o carro andar; etapa 2 só abre com >4 km/h, quando a parada fecha com `resolution: 'new_stage'`.
4. **Escolha “Pausar”:** para 1 min → escolhe Pausar; volta 2 h depois e retoma.
   - Resultado: etapa 1 fecha no início da parada; pausa registrada; `pausedMs` conta o período pausado; ao retomar, próxima movimentação abre etapa 2; filmagem pausada e retomada.
5. **Escolha “Encerrar”:** para 1 min → escolhe Encerrar.
   - Resultado: etapa e parada fecham; transmissão encerrada; trajeto `finished`; resumo mostra etapas, paradas, tempos e distância.
6. **WhatsApp 4 min com carro andando:** em movimento, sai do app 4 min; volta ainda em movimento.
   - Resultado: etapa continua; `gap` de 4 min registrado; sem modal; distância/rota da lacuna marcadas como não medidas (subestimadas).
7. **Ligação de 2 min enquanto dirigia:** atende, volta ao app ainda andando.
   - Resultado: igual ao caso 6 (se o app perdeu foco/visibilidade); se o app continuou recebendo GPS, o trajeto segue normal.
8. **WhatsApp parado por 2 min:** para, sai para WhatsApp, volta ainda parado.
   - Resultado: nenhum modal/voz em segundo plano; ao voltar, detecta parado há >30 s e mostra modal + voz.
9. **Inicia SEM DESTINO e fica 5 min parado antes de sair:** 
   - Resultado: estado `awaitingMovement`; nenhum modal de 30 s; ao passar de 4 km/h abre etapa 1.
10. **Micro-paradas repetidas:** 3 paradas de 15 s em uma etapa.
    - Resultado: uma única etapa; 3 micro-paradas registradas; `stoppedMs` soma 45 s.
11. **Ruído de GPS parado:** velocidade oscila 0–2 km/h e posição varia 5–15 m.
    - Resultado: continua parado; não abre etapa; não reinicia contador.
12. **App morto no meio do trajeto:** usuário reabre 10 min depois.
    - Resultado: restaura trajeto ativo; aplica reconciliação; se parado, modal; se andando, continua/nova etapa conforme estado; lacuna registrada.

## 10. Falhas de raciocínio encontradas e mitigação

1. **Pedir decisão a cada semáforo >30 s pode gerar muitos modais e voz enquanto dirige.**
   - Mitigação: só mostrar modal/voz se o carro estiver parado e a tela visível; se voltar a andar, auto **Nova etapa**. Não bloquear a tela em movimento.
2. **GPS em segundo plano não é confiável.**
   - Mitigação: reconciliar por timestamp + último fix + fix novo; registrar `gaps`; nunca inventar rota/distância da lacuna; avisar no resumo que houve período sem dados.
3. **Timers são congelados em segundo plano.**
   - Mitigação: deadline absoluto e recálculo em `visibilitychange`/fix de GPS/a cada quadro visível.
4. **Ruído de GPS pode criar etapas/paradas falsas.**
   - Mitigação: histerese em `>4 km/h` e `<1 km/h`, filtro de precisão (`acc`), tempo mínimo de confirmação (~2–3 s).
5. **Contagem dupla de tempos.**
   - Mitigação: etapa fecha no início da parada (retroativo), parada fecha na retomada/decisão; `movingMs`, `stoppedMs`, `pausedMs`, `gapMs` separados e sem sobreposição.
6. **Pausa automática atual (10 s) conflita com o novo modelo.**
   - Mitigação: remover `trackStillness`/auto-pause atual e substituir pela máquina de estados.
7. **Usuário fica parado e não responde ao modal.**
   - Mitigação recomendada: modal permanece enquanto parado e visível; se ficar em segundo plano, não toca voz; se andar, auto nova etapa.
8. **Pausado + app em segundo plano + carro anda.**
   - Mitigação: pausa é manual e só sai com Retomar; ao retomar com o carro já andando, abrir nova etapa imediatamente no primeiro fix >4 km/h.
9. **Vídeo/transmissão pausado pode deixar quadro congelado para quem assiste.**
   - Decidir se mantém conexão com tracks desabilitados (comportamento atual) ou encerra/reabre segmento. Registrar eventos de etapa para segmentar no replay.

## 11. Decisões abertas (com recomendação)

1. **Vídeo em parada longa:** pausar tracks durante a decisão e retomar no movimento (recomendado) ou continuar gravando?
2. **Trajeto iniciado e parado antes de qualquer movimento:** não disparar os 30 s até a primeira etapa (recomendado).
3. **Tempo em segundo plano:** contar como `gapMs` separado (recomendado) ou somar em movimento/parado?
4. **Confirmações:** movimento >4 km/h por 2 leituras/~3 s; parada <1 km/h por ~2 s (recomendado).
5. **Resposta por voz ao modal:** apenas voz de pergunta + botões (recomendado) ou também reconhecer “nova etapa / pausar / encerrar”?
6. **Sem resposta por muito tempo:** manter modal aberto (recomendado) ou auto-pausar depois de X minutos?
7. **Mesmo lugar:** registrar lat/lon por parada; agrupar paradas próximas (ex.: raio 30 m) só em estatística futura, sem fundir registros.

## 12. Pontos de código afetados na implementação

- `app.js`
  - substituir `trackStillness`, `openStop`, `closeStop`, `STOP_AFTER_MS`, `STOP_END_KMH` pela máquina de estados/etapas;
  - `startTrip`, `pauseTrip`, `resumeTrip`, `finishTrip`;
  - `updateModeUI`, `renderTripSheet`, `renderSummary`, `renderTripHUD`;
  - `onPosition`, `maybeAddTrackPoint`, cálculo de `distanceM`/`movingMs`;
  - persistência/restauração do trajeto ativo e reconciliação ao voltar;
  - filmagem: `startWhipBroadcast`, `stopWhipBroadcast`, `setTransmissionPaused`;
  - fluxo de início (destino/SEM DESTINO) e `startSkipDestTrip`.
- `index.html` / `styles.css`
  - contador regressivo;
  - modal de decisão (Nova etapa / Pausar / Encerrar);
  - botão `PARAR` → `ENCERRAR TRAJETO`;
  - estilos do contador/modal.
- `server/app.js` / `server/db.js`
  - aceitar/guardar os novos eventos e campos de etapas/paradas/lacunas;
  - validar e expor no replay/live o que for necessário.
- `sw.js`
  - subir a versão do cache.
- `test/server.test.js`
  - validar novos eventos/estruturas e encerramento.


## 13. Implementação e simulações (status)

- Implementado `js/stages.js` com máquina de estados, contador de tolerância, decisões, pausa/retomada, encerramento e reconciliação de segundo plano.
- Integrado em `app.js` (`startTrip`, `pauseTrip`, `resumeTrip`, `finishTrip`, `updateModeUI`, `renderTripSheet`, `renderSummary`, `stopsSectionHtml`, `onPosition`, `processStageTick`, `restoreActiveTrip`), `index.html` e `styles.css`.
- Início automático ao escolher destino no modal ou tocar em `SEM DESTINO`; `restoreActiveTrip` não força mais pausa.
- Persistência ampliada: `stages`, `stops`, `gaps`, `stageState`, `pausedMs`, `gapMs` via `segments_json` em `server/db.js` e sanitização em `server/app.js`.
- `sw.js` atualizado para cache `veloff-v76` e pré-cache de `js/stages.js`.
- Criados `test/stages.test.js` (15 cenários) e teste de persistência em `test/server.test.js`; suíte completa com 25 testes passando.
- Comportamento confirmado: modal/voz não abrem em segundo plano; ao voltar, reconciliação decide entre continuar etapa, auto Nova etapa ou abrir decisão; filmar/transmitir pausa no modal e retoma ao iniciar etapa.
- Ajuste em relação ao plano: caso “saiu andando e voltou parado no mesmo lugar” mantém etapa contínua enquanto em movimento e só abre parada/decide ao detectar o carro parado na volta (evita inventar deslocamento na lacuna).
