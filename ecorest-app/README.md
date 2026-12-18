# EcoRest 3.0 — Android + Web/PWA + API

**Menos desperdício. Mais sabor.**

MVP funcional para o curso de Hotelaria: gestão de alimentos, entradas e saídas, registro de perdas, alertas, relatórios e acesso aos dados pelo **mesmo login** no Android e no desktop.

> **Entrega do código, não da publicação.** Este projeto **ainda não está na VM**, **não tem domínio ativo** e **não contém APK compilado**. A API e o PWA foram verificados por testes HTTP automatizados; o aplicativo Android **ainda precisa de instalação de dependências, compilação e teste em aparelho real**. Não alegue ao professor que o APK já foi publicado.

## Funcionalidades

| Área | Android (Expo) | Desktop / PWA |
| --- | --- | --- |
| Criar conta, login, logout, sessões | Sim | Sim |
| Recuperação com código gerado de 6 dígitos (10 min, 5 tentativas) | Sim | Sim |
| Perfil de estabelecimento (nome, tipo, telefone, responsável) | Sim | Sim |
| Estoque (produtos, custo, validade, mínimo) | Sim | Sim |
| Entradas / consumo / desperdício | Sim | Sim |
| Alertas de validade e estoque baixo | Sim | Sim |
| Relatórios e sugestões baseadas nos dados | Sim | Sim |
| Histórico de entradas, consumo e perdas | Sim | Sim |
| Exportar estoque e perdas em CSV | Sim, compartilhar arquivo | Sim, baixar CSV |
| Exportar relatório de perdas em PDF | Sim, compartilhar PDF | Sim, imprimir/salvar como PDF |
| Conta demo preenchida com dados fictícios | Sim | Sim |
| Instalar no dispositivo | APK via EAS (a gerar) | PWA pelo menu do navegador |

**Importante:** PWA **não é um instalador Windows .exe**. Em Edge e Chrome, abre o site seguro e escolhe **Instalar aplicativo**. O EcoRest exige **internet para todas as operações com dados**; o service worker guarda somente arquivos estáticos, nunca a API. Para acessar em dispositivos distintos, faça login com a **mesma conta**. Não há permissões de equipe/convites nesta versão.

## Arquitetura

```text
EcoRest/
  App.tsx                   interface do Android, telas e controles
  src/AuthScreen.tsx        login, cadastro e recuperação Android
  src/api.ts                autenticação/cliente HTTP + sessão segura (SecureStore)
  src/export.ts             PDF e CSV compartilháveis no Android
  src/data.ts               tipos e funções de estoque
  assets/                   logos oficiais recebidas + ícones Android
  web/index.html            entrada Web/PWA
  web/app.js                interface desktop e mobile web
  web/styles.css            identidade visual e responsividade
  web/manifest.webmanifest  configuração de instalação PWA
  web/sw.js                 cache apenas do shell (nunca dados/credenciais)
  server/index.mjs          API Node, autenticação, Resend, SQLite e arquivos PWA
  server/Dockerfile         imagem de implantação (API + PWA)
  deploy/                   compose Docker + exemplo de ambiente + Nginx
  tests/api.test.mjs        testes automatizados (Node sem dependências)
  QA_APRESENTACAO.md        roteiro para apresentadora e checklist de testes
```

**Infraestrutura:** Node.js 24 (ou 22.13+), SQLite via `node:sqlite`, sem dependências externas na API. Um usuário possui um estoque lógico próprio. Senhas são protegidas por `scrypt` com salt aleatório; sessões e códigos ficam armazenados com hash. A API valida o usuário em **todas** as consultas e alterações. O registro de perda faz baixa atômica para evitar saldo negativo.

## 1. Testar localmente a API e a PWA (sem Expo)

Requer Node.js 22.13+ (recomendado 24).

No Linux/macOS/WSL, a partir de `EcoRest/`:

```bash
export DB_PATH="$PWD/server/data/ecorest.sqlite"
export RESET_PEPPER="$(openssl rand -hex 32)"
export DEMO_MODE=true
export DEMO_SEED_EMAIL=demo@ecorest.test
export DEMO_SEED_PASSWORD='EscolhaAquiUmaSenhaForte!2026'
node server/index.mjs
```

Abra `http://localhost:3340` no navegador **do mesmo computador**. A conta demonstrativa inicial é criada **somente na primeira inicialização**, se as variáveis `DEMO_*` estiverem configuradas. Login: o e-mail definido em `DEMO_SEED_EMAIL` e a senha configurada em `DEMO_SEED_PASSWORD`. Não há senha de demonstração pública fixada no código. Em produção, o servidor se recusa a iniciar com os marcadores de segredos de exemplo. Se já existir a conta, trocar a variável de senha não modifica a senha gravada. Para resetá-la use o fluxo de recuperação por e-mail.

O app permite ainda registrar uma conta nova pelo formulário. Nesse caso, o estoque inicia vazio, e você pode escolher **Carregar dados de demonstração** no perfil (essa ação substitui os dados da própria conta).

> O PWA só é instalável em origem segura: `https://...` ou `http://localhost`. Para o APK acessar de outro aparelho, é necessário um endereço HTTPS realmente acessível; `localhost` no Android aponta para o próprio aparelho, não para a VM.

### Testes automatizados

```bash
node --test tests/api.test.mjs
```

Eles criam um banco temporário e não alteram a VM. Cobrem cadastro, credenciais, isolamento entre contas, transações de estoque e desperdício, relatórios CSV, rota estática da PWA, perfil, login demo e código de recuperação. Um código de teste é devolvido **exclusivamente** quando `NODE_ENV=test`. **Não configure essa variável no servidor público.**

## 2. Recuperação de senha

- Usuário informa o e-mail; resposta não revela se a conta existe.
- Servidor gera **novo código aleatório** de 6 dígitos, válido por 10 minutos, com até 5 tentativas.
- API envia o código pelo **Resend**, usando `RESEND_API_KEY` e `FROM_EMAIL` configurados no servidor; o domínio remetente precisa estar verificado.
- Usuário informa código e nova senha; o servidor invalida o código e revoga todas as sessões antigas.
- **Sem Resend configurado, a recuperação real não funciona.** O backend retorna resposta neutra, registra falha internamente e invalida o código sem enviá-lo. Não há código universal fixo na versão de apresentação.

## 3. Executar o Android

```bash
# Na raiz EcoRest/
npm install
npx expo install --fix
# Configure .env.local com a URL HTTPS da API implantada.
cp .env.example .env.local
# EXPO_PUBLIC_API_URL=https://api.ecorest.guibraga.com.br
npx expo start
```

A URL de exemplo **não foi publicada ainda**. O computador precisa de internet para instalar dependências; o aparelho precisa conseguir alcançar a API. O Android guarda o token de sessão no `expo-secure-store`. Para compartilhar PDF/CSV no Android, o Expo usa `expo-print`, `expo-file-system` e `expo-sharing`.

### Gerar um APK com EAS

```bash
npm install -g eas-cli
eas login
# configure EXPO_PUBLIC_API_URL no ambiente EAS preview antes do build
eas build --platform android --profile preview
```

O perfil `preview` do `eas.json` gera **APK**. O build exige conta Expo, rede e configuração correta do EAS; o arquivo não foi gerado aqui. Para distribuir o instalador fora da Play Store, a pessoa deverá autorizar instalação da origem no Android.

## 4. Publicação futura na VM pessoal (não executada)

Planejamos reservar **dois endereços**, ainda dependentes de DNS e TLS:

- Interface/PWA: `https://ecorest.guibraga.com.br`
- API Android: `https://api.ecorest.guibraga.com.br`

Ambos apontarão para o mesmo container `ecorest-api`, que serve a interface web na raiz e a API em `/api`. O Nginx compartilhado mantém os outros projetos isolados. A rede Docker deve se chamar `rede-interna`.

```bash
# somente na VM, após copiar os arquivos do projeto
cd ~/ecorest/deploy
cp .env.example .env
nano .env   # troque segredos, configure Resend e demo

docker network inspect rede-interna >/dev/null 2>&1 || docker network create rede-interna
docker compose up -d --build
curl http://127.0.0.1:3340/health
```

Use `deploy/ecorest-nginx.conf.example` **como base** de um host novo, sem substituir o Nginx atual. Emita e valide certificado HTTPS para ambos os domínios antes de habilitar os hosts. O Docker publica a porta 3340 somente em `127.0.0.1`. Não exponha SQLite, `.env` ou 3340 diretamente à internet.

Para **trocar de conta entre dispositivos**, não é preciso copiar o banco: basta usar as mesmas credenciais na PWA e no Android. **Não use produção com `NODE_ENV=test`** nem publique senhas de demo em repositórios.

## 5. Limitações e melhorias após a apresentação

- Ainda não há verificação do e-mail no registro, permissões de equipe/organizações compartilhadas ou log de auditoria completo de edições manuais de quantidade.
- Data de validade é por produto, e não por lotes; estoques reais com lotes e múltiplas datas exigem evolução.
- Alertas são mostrados ao abrir o app (não são notificações push automáticas).
- CSV e PDF exportam os dados que o usuário autorizado pode consultar. O PDF web é gerado pelo diálogo de impressão do navegador.
- Sessão web usa token no armazenamento local, exigindo rigor com XSS e privacidade antes de expansão. Há escape de conteúdo na interface, CSP básica e validação no servidor, mas **não houve auditoria de segurança externa**.
- Backup automatizado/restauração, retenção de dados, monitoramento e políticas LGPD/privacidade devem ser configurados antes de um uso contínuo com dados reais.
- **Verificação realizada:** testes automatizados Node passaram. **Pendências:** build Expo, teste real em Android, teste PWA instalável via HTTPS e envio real de e-mail com domínio configurado.
