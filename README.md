# Luna — Assistente Virtual

Assistente virtual completa (em português) com conversa, conselhos, anotações, tarefas, lembretes, humor e horóscopo. Funciona offline e guarda todos os dados localmente no aparelho (localStorage) — nada é enviado para servidores.

## Recursos
- **Conversa**: chat com a Luna, que responde perguntas, dá orientações e entende comandos em linguagem natural.
- **Conselhos**: conselhos por 12 temas (amor, ansiedade, motivação, relacionamentos, família, estudos, trabalho, finanças, saúde, vida, autoestima e organização) + favoritos, cópia e compartilhamento.
- **Anotações**: fixar, tags (`#tag`), cores, busca, filtro por tag e por fixadas, editar, copiar e excluir.
- **Tarefas**: prioridade (alta/média/baixa), prazo, tags, busca, filtros (status, prioridade e tag), ordenação (recentes, prazo, prioridade) e limpeza das concluídas.
- **Lembretes**: vários lembretes com horário/data, ativação individual e aviso na tela (e notificação do navegador, se você permitir).
- **Meu humor**: registro do dia, mensagem de apoio, gráfico dos últimos 7 dias e histórico recente.
- **Horóscopo**: mensagem do dia por signo, cor/número/clima do dia e compatibilidade entre dois signos.
- **Música do dia e alto astral**: a Luna indica músicas alegres e de alto astral (MPB, soul, pagode, bossa nova, pop, forró...) e tem uma "música do dia" que muda todo dia.
- **Personalização**: nome, tom da assistente (amigável/direta/motivacional), tema claro/escuro, tamanho do texto, cor de destaque e voz (TTS).
- **Onboarding**: primeiro uso com nome e signo, editável depois em Configurações.
- **Tags personalizadas**: crie, renome e exclua tags; elas valem para notas e tarefas e alimentam os filtros e as sugestões.
- **Backup automático local**: pontos de restauração automáticos (até 5) que você pode criar na hora, restaurar ou excluir; a Luna também lembra de exportar uma cópia.
- **Notificações push (reais)**: os lembretes chegam no celular **mesmo com o app fechado**, via Web Push (VAPID). Ative em *Configurações > Notificações push*.
- **Seus dados**: exportar/importar backup em JSON, verificar atualizações e apagar tudo.
- **PWA**: instalável, funciona offline (service worker) e com avatar próprio em SVG.

## Comandos do chat
| Comando | Exemplo |
| --- | --- |
| Conselho | "me dê um conselho sobre amor" |
| Anotar | "anotar comprar leite #casa" |
| Tarefa | "tarefa pagar conta amanhã alta prioridade" |
| Lembrete | "lembrar amanhã às 8h de beber água" |
| Listar | "mostrar minhas tarefas" / "mostrar minhas anotações" |
| Tags | "minhas tags" / "criar tag trabalho" / "excluir tag trabalho" |
| Backup | "exportar backup" / "meus backups" |
| Concluir/remover | "concluir tarefa pagar" / "apagar tarefa pagar" |
| Salvar conselho | "salvar esse conselho" |
| Horóscopo | "horóscopo de áries" / "meu horóscopo" |
| Música | "indique uma música de alto astral" / "música do dia" |
| Seu nome / tom | "meu nome é Ana" / "tom direto" |
| Respiração | "fazer exercício de respiração" |
| Conversa | "limpar conversa" |
| Hora/data | "que horas são?" / "que dia é hoje?" |

Digite **"ajuda"** no chat para ver a lista atualizada.

## Como executar localmente
Dentro da pasta do projeto:

```bash
python3 -m http.server 8765
```

Depois abra no navegador: `http://localhost:8765`

> Abrir o `index.html` direto pelo `file://` funciona, mas o service worker (offline) e a instalação do app exigem um servidor HTTP.

## Como instalar no celular (sem APK)
1. Hospede a pasta em um servidor com **HTTPS** (ex.: GitHub Pages, Netlify, Vercel).
2. Abra o link no Chrome do Android.
3. Toque em **⋮ (menu)** > **"Adicionar à tela inicial"** / **"Instalar app"**.
4. A Luna será instalada como um app (PWA), com ícone e funcionamento offline.
5. Daqui em diante as atualizações chegam sozinhas: ao abrir o app aparece **"Nova versão disponível — toque aqui para atualizar"** e basta tocar no aviso.

## APK oficial (GitHub Releases)
O arquivo `luna-debug.apk` está anexado a cada release. Ele é uma casca simples (WebView) que carrega a PWA publicada, então:
- **Atualiza junto com a PWA**: não precisa baixar APK a cada versão nova.
- **Offline**: usa a cópia embutida no APK quando não há internet.
- Assinatura: chave de debug mantida em `~/.config/.android/luna-debug.keystore` (fora do repositório) — **todas** as versões do APK usam a mesma chave, então atualizam por cima sem conflito.

> **Sobre "conflito de pacote":** o Android só aceita substituir um app instalado quando o APK novo tem **a mesma chave de assinatura**. Se aparecer o erro *"não pode ser instalado, o pacote já existe com assinatura diferente"*, é porque o APK foi assinado com outra chave. A solução é gerar o APK com a chave original (abaixo). Se o app antigo for de uma assinatura diferente mesmo assim, é preciso desinstalar antes — exporte o backup em **Configurações > Exportar backup** e importe depois.

### Gerar o APK oficial
O projeto `luna-shell/` (nesta pasta) contém a casca WebView e o script de build:

```bash
cd luna-shell
./build-apk.sh 150 1.5.0   # versionCode, versionName
```

O script:
1. copia a PWA para `assets/` (fallback offline);
2. compila o Java + recursos com o Android SDK;
3. assina com `~/.config/.android/luna-debug.keystore` (a mesma chave do app já instalado);
4. gera `/home/terrinhavilson01/luna-debug.apk`.

Se a chave ainda não existir no seu ambiente, crie **uma vez** e nunca mais troque:
```bash
keytool -genkeypair -v -keystore ~/.config/.android/luna-debug.keystore \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass android -keypass android \
  -dname 'C=US, O=Android, CN=Android Debug'
```

## Como gerar um APK (Android)
Você também pode gerar um APK por outros caminhos:

### Opção A — PWABuilder (mais fácil, sem programar)
1. Hospede esta pasta em uma URL com HTTPS (ex.: GitHub Pages).
2. Acesse https://www.pwabuilder.com e cole a URL do app.
3. Clique em **Package for stores** > **Android** e gere o pacote/APK.
4. Assine e instale o APK no seu celular.

### Opção B — Bubblewrap (CLI, requer Node + Android SDK)
```bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest=https://SEU-DOMINIO/manifest.json
bubblewrap build
```

### Opção C — Capacitor (projeto Android completo)
Requer Node.js e Android Studio/SDK. Envolve embrulhar os arquivos web em um projeto Android nativo.

## Notificações push (Web Push / VAPID)

Os lembretes podem chegar no celular **mesmo com o app fechado**. Isso usa o padrão **Web Push (VAPID)**: o navegador cria uma *subscription* e o servidor envia a notificação diretamente para o aparelho — não passa pelo Google/Firebase.

### Como funciona
1. A PWA lê `push-config.json` (publicado no repositório) para saber o endereço do servidor e a chave pública VAPID.
2. Ao ativar o push em *Configurações > Notificações push*, a Luna registra a subscription no servidor e envia os lembretes criados.
3. O servidor agenda os lembretes (respeitando o fuso horário do aparelho) e dispara a notificação na hora — mesmo com o app fechado.
4. Quando o app está aberto e já avisou o lembrete, ele marca o disparo no servidor para não duplicar.

### Rodar o servidor de push
```bash
cd server
npm install
./run-push.sh
```

O script:
- sobe o servidor Node na porta `8787`;
- publica o endereço público via **Cloudflare Tunnel** (temporário `trycloudflare.com`);
- grava o endereço + a chave VAPID em `push-config.json` e publica no GitHub, para a PWA encontrar o servidor;
- reinicia o tunnel sozinho se ele cair.

Para rodar como serviço no boot (systemd):
```bash
sudo cp server/luna-push.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now luna-push.service
sudo systemctl status luna-push.service
```

> O endereço do tunnel muda a cada reinício. Por isso o `push-config.json` é atualizado e publicado automaticamente — a Luna recarrega a configuração e se reinscreve sozinha.

### Endpoints
| Método | Rota | Para quê |
| --- | --- | --- |
| GET | `/api/health` | status do servidor + chave VAPID pública |
| POST | `/api/subscribe` | registra a subscription do aparelho |
| POST | `/api/unsubscribe` | remove a subscription |
| POST | `/api/reminders` | envia a lista de lembretes + fuso horário |
| POST | `/api/self-test` | envia uma notificação de teste para o próprio aparelho |
| POST | `/api/mark-fired` | evita notificação duplicada quando o app já avisou |
| POST | `/api/notify` | envia push para todos (exige `x-luna-token`) |

### Testes do servidor
```bash
cd server && npm test
```
Cobre a conversão de horário/fuso e o fluxo ponta a ponta (subscribe → notificação criptografada chegando no endpoint, e lembrete agendado disparando na hora certa).

## Estrutura
- `index.html` — interface
- `style.css` — estilos
- `app.js` — lógica da assistente
- `manifest.json` — manifesto PWA
- `sw.js` — service worker (offline + push)
- `version.json` — versão publicada e notas de release
- `push-config.json` — endereço do servidor de push + chave VAPID pública
- `avatar-luna.svg` — avatar da Luna
- `icon-192.png` / `icon-512.png` — ícones do app
- `tests/luna.test.js` — testes automatizados da PWA (rodam no CI)
- `luna-shell/` — casca WebView do APK oficial + script de build
- `server/` — servidor de notificações push (Node + web-push)

## Privacidade
Todos os dados (conversas, anotações, tarefas, humor, favoritos, lembretes, tags e backups) ficam no `localStorage` do navegador. A única requisição externa é a verificação de atualizações no GitHub (e as fontes do Google, se a internet estiver disponível).

Quando você **ativa o push**, a Luna envia ao servidor apenas o identificador do aparelho, o endereço da subscription (do serviço de push do navegador) e a lista de lembretes — nunca o conteúdo das conversas, notas ou tarefas. O servidor guarda isso em `~/.config/luna-push/`.
