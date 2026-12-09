# Luna — Assistente Virtual

Assistente virtual completa (em português) com conversa, conselhos, anotações, tarefas e registro de humor. Funciona offline e guarda os dados localmente no aparelho (localStorage).

## Recursos
- **Conversa**: chat com a Luna, que responde perguntas e dá orientações.
- **Conselhos**: conselhos por tema (motivação, ansiedade, estudos, trabalho, relacionamentos, autoestima, organização, vida) + favoritos.
- **Anotações**: salve ideias e lembretes.
- **Tarefas**: lista de afazeres com conclusão.
- **Meu humor**: registre como se sente e receba uma mensagem de apoio.
- **Configurações**: nome, tom da assistente (amigável/direta/motivacional) e tema claro/escuro.
- **PWA**: instalável e funciona offline (service worker).

## Como executar localmente
Dentro da pasta do projeto:

```bash
python3 -m http.server 8765
```

Depois abra no navegador: `http://localhost:8765`

## Como instalar no celular (sem APK)
1. Hospede a pasta em um servidor com **HTTPS** (ex.: GitHub Pages, Netlify, Vercel).
2. Abra o link no Chrome do Android.
3. Toque em **⋮ (menu)** > **"Adicionar à tela inicial"** / **"Instalar app"**.
4. A Luna será instalada como um app (PWA), com ícone e funcionamento offline.

## Como gerar um APK (Android)
Este ambiente não possui Android SDK/Node/Gradle instalado, então o APK não foi compilado aqui. Você pode gerar o APK de forma simples a partir deste projeto:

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
- `icon-192.png` / `icon-512.png` — ícones
