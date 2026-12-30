# VELOFF — Plano (fazer)

Status: `[x]` feito · `[~]` iniciado (parte feita) · `[ ]` pendente.
Nada aqui foi commitado nem publicado: commit, push e deploy só sob pedido.

## Fase 1 — base (feito)
- [x] Versão ao lado da logo; toque abre o histórico (data, hora, descrição) vindo do git (`gen-build-info.ps1` → `build.json` + `history.json`, chamado pelo `deploy.ps1`).
- [x] Botão SOBRE: o que é o sistema, desenvolvedor FERDINANDO GALERA, versão e link para o histórico.
- [x] Placa obrigatória: sem placa válida (`ABC1D23` ou `ABC1234`) o app não é usado. Os ajustes não aceitam apagar a placa.

## Fase 2 — "Destino" no lugar de "trajeto"
- [~] Modal "Para que serve o destino?" aberto pelo botão "O que é?" no campo Destino. Explica: só medir a velocidade, trajeto completo do dia, com destino, transmitir ao vivo.
- [ ] Trocar "trajeto" por "destino" nos textos em que o assunto é a rota/destino (tela, toasts, admin). Mudança grande de texto: fazer em lote com revisão.

## Fase 3 — Gravação por veículo e variável de sistema
- [x] Banco: coluna `vehicles.record_mode` (padrão `destino`), modos `desligada` · `destino` · `velocidade` · `sempre`.
- [x] Painel admin: campo "Gravação automática" no cadastro e coluna na lista.
- [x] Aparelho consulta `GET /api/device/config` (modo do veículo + variável `RECORD_START_KMH = 5`).
- [ ] Aparelho aplicar a regra: gravar ao passar de 5 km/h, ou sem passar pelo destino quando o modo for `sempre`. Falta ligar ao motor de gravação do `app.js`.
- [ ] Padrão do aparelho em **Ajustes** (variável de sistema que vale quando o veículo não define o modo).

## Fase 4 — Partes e nome do trajeto
- [~] Escopo definido: uma parada ou pausa fecha a parte atual; a próxima vira "Parte 2", "Parte 3"… com o nome do trajeto. Sem código ainda.
- [ ] Nome da gravação = nome do trajeto + número da parte.
- [ ] Gravação local com aviso se a placa não estiver cadastrada no painel.

## Fase 5 — Galeria no app
- [x] Endpoint do aparelho: `GET /api/device/recordings` (token do aparelho → placa → gravações). Mesma função usada pelo painel admin (`listRecordings`).
- [ ] Tela de galeria no app (lista, miniatura, assistir).

## Fase 6 — Envio depois, quando tiver internet
- [~] Decisão em aberto: destino do envio. Pesquisa até aqui:
  - **OpenVibe**: cada transmissão vira uma gravação (VOD); reconexão gera nova parte. Não encontrei limite de quantidade na documentação. A busca web estava indisponível para confirmar.
  - **YouTube**: exige login Google (OAuth) e cota da YouTube Data API. Upload consome cota alta, então o limite diário pode permitir poucos envios. Confirmar a cota atual antes de decidir.
- [ ] Fila de upload com retomada (IndexedDB/arquivo até o envio).
- [ ] Aviso de pouco espaço no aparelho.

## Pedido de fonte e contraste (para depois)
- [ ] Revisar tamanho da fonte e contraste em várias telas: texto pequeno e cor opaca dificultam a leitura. Objetivo: texto maior e cores vivas e brilhantes, para leitura rápida dirigindo.

## Filtro de velocidade (Kalman) — pedido concluído
- [x] `js/speedo-core.js`: núcleo puro (Kalman 2D em ENU, Doppler como medida de velocidade, pseudo-medição de velocidade zero, histerese parado/movendo, estado "incerto").
- [x] `bench/speedo-bench.mjs`: trajetos sintéticos (rodovia, cidade, parado, curvas, túnel, frenagem), comparação com a abordagem ingênua e com o Doppler bruto. Rodar: `node bench/speedo-bench.mjs`.
- [x] `demo/speedo-demo.html`: demo com Geolocation API real (abrir em `/demo/speedo-demo.html`, em HTTPS ou localhost).
- [ ] Integrar o núcleo ao `app.js` (hoje o app ainda usa o filtro antigo).
- [ ] Testar com trajetos GPX reais e com trechos sem Doppler (o harness não mede atraso sem Doppler).
