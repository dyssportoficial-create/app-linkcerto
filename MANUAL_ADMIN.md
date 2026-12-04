# Manual de Utilização do Painel Administrativo — LINKCERTO TV HD

Este guia explica como operar o **Painel Administrativo Web** da plataforma **LINKCERTO TV HD**.

---

## 1. Primeiro Acesso e Segurança

1. Na tela inicial do aplicativo, clique em **Painel Administrativo**.
2. Se for o primeiro acesso (e a variável `ADMIN_PASSCODE` não estiver definida no servidor), será exibida a tela **Configurar Administrador**. Escolha uma senha forte (mínimo 6 caracteres) e confirme.
3. Nos acessos seguintes, informe sua senha administrativa. As sessões utilizam tokens assinados com expiração automática de 12 horas.

---

## 2. Dashboard

O Dashboard apresenta em tempo real:
- Total de usuários cadastrados, ativos, bloqueados e expirados
- Quantidade de canais ao vivo, filmes VOD e séries
- Sessões simultâneas ativas no momento
- Distribuição de canais por categoria e últimos assinantes cadastrados

---

## 3. Gerenciamento de Usuários e Liberação de Acesso

Em **Usuários e Acesso**, o administrador controla quem pode entrar e reproduzir conteúdos:

- **Cadastrar Usuário**: Clique em **Cadastrar Usuário** e preencha Nome, Login, Senha segura, Data de vencimento, Limite de telas simultâneas e Observações.
- **Bloqueio Imediato (`Bloquear`)**: Altera o status para `Bloqueado` e revoga todas as sessões ativas do usuário no servidor. A reprodução é interrompida imediatamente.
- **Ativação (`Ativar / Desbloquear`)**: Reativa o usuário; se a data anterior já estiver vencida, estende automaticamente por 30 dias.
- **Renovação Rápida (`+30d`)**: Soma 30 dias à validade atual da conta e restaura o status `Ativo`.
- **Expiração Automática**: Sempre que uma conta atinge a data de vencimento, o servidor muda o status para `Expirado`, revoga as sessões e exibe aviso de vencimento no aplicativo do cliente.
- **Revogar Sessões**: Desconecta todos os aparelhos do usuário imediatamente sem bloquear a conta.

---

## 4. Cadastro e Gerenciamento de Canais M3U8

Em **Canais M3U8**:
1. Clique em **Adicionar Canal**.
2. Preencha Nome do canal, Categoria, URL M3U8 (`https://.../*.m3u8`), Logotipo (opcional), Ordem de exibição e Status (`Ativo` ou `Inativo`).
3. Use o botão **Testar** na tabela para verificar no servidor se a URL responde com manifesto HLS válido (`#EXTM3U`).

---

## 5. Filmes VOD, Séries e Episódios

- **Filmes VOD**: Cadastre Título, Gênero, Ano, Classificação indicativa, Duração (minutos), URL do vídeo (M3U8/MP4), Capa/Poster, Banner, Trailer (opcional) e marque **Destaque na página inicial** para exibir no banner principal.
- **Séries e Episódios**: Crie a série (a Temporada 1 é criada automaticamente), adicione novas temporadas com **+ Temporada** e cadastre cada episódio com número, título, duração e URL M3U8.

---

## 6. Logs de Auditoria e Exportação Android

- **Logs de Atividade**: Registra logins administrativos, logins de assinantes, falhas de autenticação, bloqueios, renovações e alterações de catálogo com data/hora e IP.
- **Android APK & Manuais**: Permite copiar a URL exata da API e baixar o arquivo `.ZIP` completo do projeto Android Studio (`Kotlin + Media3`).
