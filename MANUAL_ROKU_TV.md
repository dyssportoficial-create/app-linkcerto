# Manual de Instalação — LINKCERTO TV HD na Roku TV

Este guia explica as **duas formas** de rodar a plataforma **LINKCERTO TV HD** diretamente na sua **Roku TV** ou dispositivo **Roku Express / Streaming Stick**.

---

## Opção 1: Aplicativo Nativo Roku TV (BrightScript / SceneGraph)

### Passo 1 — Ativar o Modo Desenvolvedor na Roku TV
1. No controle remoto da sua Roku TV, pressione esta sequência exata de botões:
   - **Home (Casinha) 3x**, **Cima 2x**, **Direita**, **Esquerda**, **Direita**, **Esquerda**, **Direita**.
2. A tela **Configurações do Desenvolvedor** será aberta.
3. Clique em **Habilitar instalador e reiniciar** (*Enable installer and restart*).
4. Anote o **endereço IP** exibido na tela (ex.: `192.168.1.45`) e defina uma **senha de desenvolvedor**.

### Passo 2 — Baixar e Instalar o Canal LINKCERTO TV HD
1. No **Painel Administrativo > Apps TV (Roku & Android)**, clique em **Baixar Canal Roku TV (.ZIP)**.
2. No navegador de um computador ou celular conectado ao mesmo Wi-Fi da TV, acesse:
   ```text
   http://IP-DA-SUA-ROKU
   ```
3. Faça login com usuário **`rokudev`** e a senha definida na TV.
4. Clique em **Upload**, selecione o arquivo `LINKCERTO-TV-HD-Roku.zip` e clique em **Install**.
5. O canal **LINKCERTO TV HD** abrirá imediatamente na sua Roku TV com suporte completo ao controle remoto, canais ao vivo (`.m3u8`), filmes, séries e senha em canais adultos (+18).

---

## Opção 2: Lista M3U8 Direta em Players da Loja Roku (Sem Modo Desenvolvedor)

Caso prefira instalar um player da **Roku Channel Store** (como *IPTV Smarters*, *M3U Playlist Player* ou *OttPlayer*):
1. Copie o link abaixo substituindo `USUARIO` e `SENHA` pelos dados do assinante:
   ```text
   https://seu-servidor/api/tv/m3u?username=USUARIO&password=SENHA
   ```
2. Cole essa URL como **Lista M3U / Remote Playlist** dentro do aplicativo escolhido na Roku TV.
3. Os canais ativos, filmes e episódios do Firestore serão carregados automaticamente.
