# Impulse Social: guia de instalação

São duas partes:

| Parte | Onde roda | Para quê |
|---|---|---|
| **Plataforma** (esta pasta) | No seu PC (Windows) | Ver os clientes, o calendário e programar os posts |
| **Despertador** (pasta `worker`) | Cloudflare, plano grátis | Guardar os posts e publicar no horário, com o PC ligado ou não |

Você faz esta instalação uma única vez. Conte com 1 a 2 horas, e eu te ajudo em cada passo.

---

## 1. Programas no Windows

1. Instale o **Node.js LTS**: https://nodejs.org (aceite as opções padrão).
2. Instale o **Git**: https://git-scm.com/download/win (aceite as opções padrão).
3. Abra o **Prompt de Comando** e rode:

```
cd %USERPROFILE%\Documents
git clone https://github.com/gutinhois4/impulse-social
```

---

## 2. Chave do Trello

1. Acesse https://trello.com/power-ups/admin e crie uma **Nova Power-Up**. Pode usar qualquer nome, como "Impulse Social", e a URL pode ficar em branco.
2. Na aba **API key**, gere a chave e copie. Essa é a `TRELLO_KEY`.
3. Na mesma página, clique no link **Token** e autorize. Copie o token gerado: essa é a `TRELLO_TOKEN`.

> Nunca mande essas chaves por chat ou e-mail.

---

## 3. Alertas no Telegram (grátis)

1. No Telegram, fale com **@BotFather**, envie `/newbot` e siga as instruções. Ele te dá o **token do bot**: é o `TELEGRAM_BOT_TOKEN`.
2. Mande qualquer mensagem para o seu bot novo.
3. Fale com **@userinfobot** para descobrir o seu **id**: é o `TELEGRAM_CHAT_ID`.

---

## 4. Despertador na Cloudflare (grátis)

1. Crie uma conta em https://dash.cloudflare.com.
2. Ative o **R2** no menu lateral. A Cloudflare pede um cartão, mas o plano grátis (10 GB) não cobra nada.
3. No Prompt de Comando:

```
cd %USERPROFILE%\Documents\impulse-social\worker
npm install --legacy-peer-deps
npx wrangler login
npx wrangler d1 create impulse-social
```

4. O último comando mostra um `database_id`. Abra `worker\wrangler.toml` no Bloco de Notas e troque `COLOQUE_AQUI_O_ID_DO_D1` por esse id.
5. Crie as tabelas e o espaço dos arquivos:

```
npx wrangler d1 execute impulse-social --remote --file schema.sql
npx wrangler r2 bucket create impulse-social-media
```

6. No painel da Cloudflare, vá em **R2 → Manage R2 API Tokens → Create API Token**, com permissão **Object Read & Write**. Anote:
   - **Access Key ID**: é o `R2_ACCESS_KEY_ID`;
   - **Secret Access Key**: é o `R2_SECRET_ACCESS_KEY`;
   - o **Account ID**, que aparece na página do R2: é o `R2_ACCOUNT_ID`.

7. Publique o despertador:

```
npx wrangler deploy
```

   Ele mostra o endereço, algo como `https://impulse-despertador.SEU-USUARIO.workers.dev`. Anote.

8. Cadastre os segredos. Rode cada linha e cole o valor quando ele pedir:

```
npx wrangler secret put ADMIN_SECRET
npx wrangler secret put R2_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
npx wrangler secret put TRELLO_KEY
npx wrangler secret put TRELLO_TOKEN
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

   O `ADMIN_SECRET` é uma senha longa que você inventa, com 30 ou mais letras e números misturados. Ela liga a plataforma ao despertador.

---

## 5. App da Meta (Instagram e Facebook, grátis)

1. Acesse https://developers.facebook.com e crie um **App**:
   - tipo **Empresa** / Business;
   - vincule ao Gerenciador de Negócios da Impulse.
2. Adicione os produtos **Login do Facebook** e **Instagram** (API do Instagram com Login do Facebook).
3. Em **Login do Facebook → Configurações**, adicione em *URIs de redirecionamento do OAuth válidos*:

```
https://impulse-despertador.SEU-USUARIO.workers.dev/oauth/meta/callback
```

4. Em **Configurações → Básico**, copie o **ID do App** e a **Chave Secreta** e cadastre:

```
npx wrangler secret put META_APP_ID
npx wrangler secret put META_APP_SECRET
```

5. Deixe o app em **modo de desenvolvimento**. Como você é administrador do app e das páginas, ele funciona sem a análise da Meta.

**Conferir as contas dos clientes:**
- cada Instagram precisa ser **conta Profissional** (Empresa ou Criador) e estar **ligado à Página do Facebook** do cliente;
- você precisa ter acesso a essa Página (pelo Gerenciador de Negócios ou como administrador da Página).

---

## 6. Plataforma no PC

1. Na pasta `impulse-social`, crie um arquivo chamado `.env.local` (copie o `.env.example`) e preencha:

```
TRELLO_KEY=...
TRELLO_TOKEN=...
WORKER_URL=https://impulse-despertador.SEU-USUARIO.workers.dev
WORKER_SECRET=(o mesmo ADMIN_SECRET do passo 4)
```

2. Dê dois cliques em **`iniciar.bat`**. A plataforma abre no navegador em http://localhost:3000.
3. Abra um cliente e clique em **Conectar / atualizar contas da Meta**. Faça login e autorize **todas** as páginas.
4. Em **Redes do cliente**, clique em **Gerenciar** e marque as contas daquele cliente.
5. Clique em **Enviar alerta de teste no Telegram** para conferir se o alerta chega.

---

## Como fica o dia a dia

1. Na segunda, dê dois cliques no `iniciar.bat`.
2. Abra cada cliente.
3. Em cada post: confira, marque as redes e clique em **Agendar**.
4. Pode fechar tudo e desligar o PC: o despertador publica no horário.
5. Você recebe no Telegram:
   - ✅ quando cada post sai;
   - ❌ se algum falhar;
   - ⏰ se algum atrasar mais de 10 minutos.
6. Depois de publicado, o card é marcado como **completo** no Trello automaticamente, com os links dos posts.

**Para receber atualizações da plataforma:** dê dois cliques em `atualizar.bat`.

## Regras do Trello que a plataforma usa

- Título: `DD.MM- Dia HHH`, com nome opcional depois de `|`. Exemplo: `21.12- Seg 10H | O caminho da fruta até o suco`.
- Descrição: a legenda, mais o link do vídeo no Drive.
- O vídeo no Drive precisa estar como **"Qualquer pessoa com o link pode ver"**.
- Anexos: as imagens do carrossel, em ordem pelo nome (PAG 01, PAG 02...). A capa do card é usada como capa do Reels.
- Etiqueta amarela = em produção: a plataforma não deixa agendar.
- Card marcado como completo = já publicado.
