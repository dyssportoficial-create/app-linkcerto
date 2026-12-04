# Manual de Instalação — LINKCERTO TV HD

Este manual descreve a implantação completa do sistema **LINKCERTO TV HD** (Backend + Banco de Dados SQLite + Painel Administrativo Web + Aplicativo Android TV / TV Box / Celular em Kotlin e Media3 ExoPlayer).

---

## 1. Requisitos do Servidor (Backend e Painel Web)

- **Node.js 22+** (com suporte nativo a `node:sqlite`)
- **npm 10+**
- Variáveis de ambiente opcionais (configuradas no arquivo `.env` ou painel de segredos):
  - `ADMIN_PASSCODE`: Senha mestre de administrador (opcional; se vazia, você define a senha diretamente no primeiro acesso ao Painel Admin).
  - `SESSION_SECRET`: Chave secreta para assinatura HMAC-SHA256 dos tokens de sessão.
  - `PORT`: Porta HTTP do servidor (padrão `3000`).

### Instalação e Execução Local ou em VPS

```bash
npm install
npm run build
npm start
```

Para desenvolvimento com recarregamento:

```bash
npm run dev
```

O banco de dados SQLite é criado automaticamente em `data/linkcerto.db` na primeira execução.

---

## 2. Geração do APK Android (Android TV, TV Box e Celulares)

O código-fonte completo do aplicativo Android está localizado na pasta `android-app/` (também disponível para download em `.ZIP` dentro do **Painel Administrativo > Android APK & Manuais**).

### Passo a passo no Android Studio

1. Abra o **Android Studio** (Ladybug ou superior) e selecione **Open** apontando para a pasta `android-app/`.
2. Aguarde a sincronização do Gradle.
3. Abra o arquivo `android-app/app/build.gradle.kts` e altere `API_BASE_URL` para a URL pública HTTPS do seu servidor:
   ```kotlin
   buildConfigField("String", "API_BASE_URL", "\"https://seu-dominio-ou-ip.com/\"")
   ```
4. Conecte sua **Android TV / TV Box / Celular Android** via USB ou ADB Wi-Fi, ou gere o arquivo instalável:
   - Menu **Build > Build Bundle(s) / APK(s) > Build APK(s)** (para testes).
   - Menu **Build > Generate Signed Bundle / APK > APK** (para distribuição em produção).
5. Instale o arquivo `app-release.apk` gerado na pasta `android-app/app/build/outputs/apk/release/` nos aparelhos desejados.

### Compatibilidade Android TV & Controle Remoto

- O `AndroidManifest.xml` inclui `LEANBACK_LAUNCHER` para aparecer na tela inicial da Android TV / Google TV / TV Box, além de `LAUNCHER` padrão para smartphones.
- O player utiliza **AndroidX Media3 (`ExoPlayer` + `HlsMediaSource`)** com suporte a:
  - Streams `.m3u8` (HLS adaptativo)
  - Setas Esquerda/Direita (`-10s` / `+10s`) em filmes e séries
  - Botão central / Play-Pause para pausar e retomar
  - Reconexão automática em quedas temporárias de rede
  - Sincronização de progresso com `/api/app/history`

---

## 3. Segurança e Fontes de Vídeo

- Todas as URLs de canais, filmes e episódios passam por validação estrita de protocolo (`http://` ou `https://`) e bloqueio contra endereços internos/privados.
- Utilize exclusivamente URLs de vídeo `.m3u8` ou `.mp4` de fontes devidamente autorizadas para distribuição e reprodução.
