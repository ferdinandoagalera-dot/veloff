# HANDOFF — VELOFF (retomar daqui)

Atualizado em 30/12/2026, após deploy da versão 65 (commit `3dcd63c`, branch `main`, já no GitHub).

## Estado no ar
- Produção: `https://tanobau.com.br/veloff/`, versão 65, `veloff.service` ativo.
- Service worker: cache `veloff-v43` (subir a versão a cada mudança de app/CSS/JS).
- Admin de produção: senha continua `123456`. Não alterar sem pedido.
- Admin tela preta: corrigido (faltava `</style>` em `admin.html`). Já no ar.

## Feito e publicado nesta sessão
- Cenários de fundo em tela cheia: galeria em carrossel (aba Cenários, folha "Aa"), setas, opção "Sem cenário" e "Aleatório".
- "Aleatório": troca a cada 5 km de trajeto; recomeça ao iniciar trajeto novo.
- Fundo do cenário só é carregado em tela cheia (libera memória ao sair).
- Cenários convertidos para WebP: cenario1 a cenario9 em `site/assets/gif/`, thumbs em `thumbs/`. `scenarios.json` é gerado.
- `gen-scenarios.ps1`: converte GIFs novos em `site/assets/gif/`, gera thumb, move o GIF original para `media-origem/` e grava `scenarios.json`. Chamado pelo `deploy.ps1`.
- Botão "⌂ Início" na barra de funções (leva para `site/`).
- Banner AdSense 728x90 fixo embaixo: aparece em tela cheia e nos modais/parâmetros, não na tela principal. A barra de funções e as folhas sobem 90 px (`--ad-h`) para não ficar por baixo.
- Script do AdSense na landing (`site/index.html`) e na página ao vivo (`live.html`). Não há bloco `<ins>` na landing ainda.
- Aviso de GPS ligado/desligado: só por voz (sem banner).
- Volta do destino: calcula a rota de volta e mostra no trajeto ("Volta X km · ~Y min").
- Placa grande acima do velocímetro em tela cheia (formato de placa brasileira).
- Imagem `site/assets/veloff-banner.jpg` redimensionada (960 px) e exibida no topo da folha SOBRE.
- Transmissão pela câmera: troca frontal/traseira a cada 5 min sem reconectar (`flipBroadcastCamera`, timer em `startCamFlipTimer`). O botão de virar a câmera também troca durante a transmissão.

## Removido / descartado
- Arrastar o velocímetro (drag e botão "Mover"): não funcionou, removido. Fica para outra hora.

## Pendências (ordem sugerida)
1. Testar no celular real:
   - troca de câmera durante transmissão (o vídeo não pode congelar no OpenVibe);
   - banner AdSense não cobre a barra de funções nem os botões das folhas;
   - cenário aleatório troca aos 5 km;
   - placa e volta do destino aparecem em tela cheia.
2. Decidir se a landing ganha um bloco `<ins>` do AdSense (ou se basta a opção de anúncios automáticos no painel do AdSense).
3. Fase 2: trocar "trajeto" por "destino" nos textos (app, toasts, admin). Em lote, com revisão.
4. Fase 3: padrão de gravação do aparelho em Ajustes (variável de sistema). Perguntar se a transmissão automática deve parar sozinha ao parar manualmente (hoje volta após 1 minuto).
5. Fase 4: nome do trajeto nas gravações e partes numeradas a cada parada ou pausa.
6. Fase 5: tela de galeria no app usando `GET /api/device/recordings`.
7. Fase 6: envio posterior dos vídeos quando houver internet. Destino ainda não decidido (OpenVibe ou YouTube).
8. Fonte e contraste mais vivos para dirigir (pedido, ainda não feito).
9. Opcional: "Redefinir posição" e opção de ligar/desligar a placa em tela cheia (só se for pedido).

## Pontos de atenção
- `media-origem/` (GIFs originais) fica FORA do git de propósito. Por isso o `build.json` mostra `uncommitted: true`. Os GIFs cenario4 a cenario9 estão lá como originais.
- Commit `4f6a51b` levou GIFs originais para o histórico (~11 MB). Se quiser limpar, usar `git rm --cached` + `.gitignore`. Não feito (exige confirmação).
- Token OpenVibe foi exposto no chat antes. Usuário não confirmou troca. Recomendar trocar.
- Edge headless não abre janela menor que ~492 px.
- Para testar localmente: servidor Node simples em `C:\Users\...\AppData\Local\Temp\opencode\srv\serve.js` (porta 8800). Ele pode não existir mais; recriar se preciso.
- Ver o que está em `fazer.md` para o plano por fase.

## Comandos úteis
- Gerar cenários novos: `powershell -File .\gen-scenarios.ps1`
- Publicar: `git add -A -- . ":(exclude)media-origem"; git commit; git push; powershell -File .\deploy.ps1`
- Publicar pelo Linux: `git push; npm run deploy:linux` (chave em `~/.ssh/veloff_deploy`; `./deploy.sh --dry-run` só monta o pacote)
- Checar versão: `curl https://tanobau.com.br/veloff/build.json`
- Checar script de anúncio: `rg -c adsbygoogle.js site/index.html live.html index.html`
