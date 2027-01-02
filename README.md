# VELOFF

Velocímetro GPS offline (PWA) com trajetos em SQLite, link ao vivo, voz, câmera e transmissão direta via WHIP para o OpenVibe.Live.

## Rodar

Requer Node.js 24+.

```bash
npm start        # http://localhost:8787
npm run dev      # recarrega o servidor ao salvar
npm test         # testes do servidor
```

A câmera e a transmissão exigem contexto seguro (HTTPS ou localhost).

Acesso público (GitHub Pages, somente interface/PWA e transmissão): <https://ferdinandoagalera-dot.github.io/veloff/>. Recursos que dependem do servidor (SQLite, API, link `/live/<token>`) precisam rodar `npm start` localmente ou em um servidor com backend.

## Estrutura

- `index.html`, `styles.css`, `app.js`: interface principal, HUD do velocímetro, trajetos, câmera e transmissão.
- `js/`: utilitários, IndexedDB (`store.js`), API (`api.js`), voz/bipes (`audio.js`), hodômetro (`odometer.js`), fotos (`photos.js`) e comandos de voz offline (`voice-offline.js`).
- `vendor/vosk/`: motor de voz offline (vosk-browser 0.0.8 e modelo `vosk-model-small-pt-0.3`, Apache 2.0).
- `server/`: servidor HTTP, SQLite e geocodificação/rotas.
- `live.html`, `live.js`, `live.css`: página pública do trajeto ao vivo e replay.
- `sw.js`, `manifest.webmanifest`: PWA offline.
- `test/`: testes `node --test`.

## Comandos de voz e fotos

O reconhecimento roda no aparelho, sem internet, depois de baixar o pacote de voz (31 MB) uma vez. Enquanto o pacote não está pronto, o trajeto usa a voz do navegador, que precisa de internet. O microfone só fica aberto com o app visível. O download começa nas boas-vindas, com barra de progresso.

- **FOTO**: traseira e frontal, a qualquer momento, com ou sem trajeto.
- **ONDE ESTOU**: rua, bairro e cidade, falados e em letras grandes. Sem internet: última cidade e coordenadas.
- **MARCAR PONTO**: guarda o lugar na hora, pergunta o que é, aceita FOTO e termina com SALVAR ou CANCELAR. Sem resposta em 45 s, não salva.
- **FECHAR**: fecha qualquer janela. **CANCELAR**: desfaz a última ação, depois de perguntar.
- **PAUSAR**, **RETOMAR**, **TRANSMITIR**, **ENCERRAR** (pede confirmação). **RETOMAR TRAJETO** reabre um trajeto encerrado há menos de 2 horas.
- Os outros botões têm um nome que só vale na tela em que aparecem. A fala precisa ser só o comando: no meio de uma conversa ele é ignorado.

O microfone do rodapé fica verde quando o app está ouvindo e vermelho quando a voz está parada; tocar nele abre a tela VOZ.

Em Menu > VOZ ficam todas as palavras (`js/voice-words.js`; a ação de cada uma está em `VOICE_ACTIONS`, no `app.js`), o que cada comando faz e um treino que marca as palavras reconhecidas. No treino só FECHAR é executado.

As fotos ficam só no aparelho. Em Trajetos há duas galerias: a do trajeto (mapa com as fotos e os pontos marcados) e a de fotos (cada foto com o trajeto e o local).

## Mostrador

O velocímetro usa o máximo de tela disponível (`styles.css`: `.gauge-wrap` combina largura, altura da viewport e limite de `1040px`; os textos usam unidades de container `cqw`). O viewBox do SVG foi ajustado para aproveitar melhor a área do mostrador.

## Transmitir pelo OpenVibe.Live

A conta é criada em <https://openvibe.live/>; o VELOFF publica direto no endpoint WHIP da conta, sem backend.

1. Entre no OpenVibe e abra <https://openvibe.live/broadcast>.
2. Escolha/crie seu stream e selecione o método **WHIP**.
3. Copie o endereço `https://whip.openvibe.live/whip/<chave>` (a chave funciona como senha).
4. No VELOFF, toque em **📷** e depois em **TRANSMITIR ▶**.
5. Cole o endereço WHIP, escolha a fonte e toque em **INICIAR TRANSMISSÃO**:
   - **Câmera + velocímetro (HUD)**: compõe câmera e velocidade em 1280×720, indicado para celular.
   - **Câmera + microfone (sem HUD)**: câmera e áudio diretos.
   - **Tela / janela (mostra o VELOFF)**: compartilha a aba/janela do VELOFF (onde o navegador suportar).
6. Para encerrar, toque em **PARAR TRANSMISSÃO** (ou feche a janela da câmera).

O endereço é salvo apenas no `localStorage` do aparelho. Para YouTube/Twitch, cadastre os destinos no OpenVibe/OpenRe.Stream; o VELOFF continua enviando apenas para o OpenVibe.

O link público de dados do trajeto (`/live/<token>`) é independente dessa transmissão de vídeo.
