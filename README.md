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
- **Personalização**: nome, tom da assistente (amigável/direta/motivacional), tema claro/escuro, tamanho do texto, cor de destaque e voz (TTS).
- **Onboarding**: primeiro uso com nome e signo, editável depois em Configurações.
- **Tags personalizadas**: crie, renome e exclua tags; elas valem para notas e tarefas e alimentam os filtros e as sugestões.
- **Backup automático local**: pontos de restauração automáticos (até 5) que você pode criar na hora, restaurar ou excluir; a Luna também lembra de exportar uma cópia.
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
- **Importante**: a primeira instalação do APK oficial exige **desinstalar** a versão antiga do Bubblewrap (o Android bloqueia a troca por conflito de assinatura do pacote). Antes de desinstalar, exporte seu backup em **Configurações > Exportar backup** e importe depois.
- Assinatura: chave de debug mantida em `~/.config/.android/luna-debug.keystore` (fora do repositório) — todas as próximas versões do APK usam a mesma chave e atualizam por cima sem conflito.

## Como gerar um APK (Android)
Este ambiente não possui Android SDK/Node/Gradle instalado, então o APK não é compilado aqui. Você pode gerar o APK a partir deste projeto:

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

## Estrutura
- `index.html` — interface
- `style.css` — estilos
- `app.js` — lógica da assistente
- `manifest.json` — manifesto PWA
- `sw.js` — service worker (offline)
- `version.json` — versão publicada e notas de release
- `avatar-luna.svg` — avatar da Luna
- `icon-192.png` / `icon-512.png` — ícones do app

## Privacidade
Todos os dados (conversas, anotações, tarefas, humor, favoritos, lembretes) ficam no `localStorage` do navegador. A única requisição externa é a verificação de atualizações no GitHub (e as fontes do Google, se a internet estiver disponível).
