\# EcoRest



Sistema de gestão de estoque de alimentos e redução do desperdício para restaurantes, cozinhas profissionais e operações de hotelaria.



\## Sobre o projeto



O \*\*EcoRest\*\* é uma solução desenvolvida para auxiliar estabelecimentos alimentícios no controle de estoque, acompanhamento de validades e redução de perdas operacionais.



A plataforma reúne funcionalidades de gestão e monitoramento, permitindo maior organização, eficiência e controle sobre o desperdício de alimentos.



\## Funcionalidades



\- Cadastro e gerenciamento de produtos.

\- Controle de quantidades e estoque mínimo.

\- Monitoramento de prazos de validade.

\- Alertas de produtos próximos do vencimento.

\- Registro de desperdícios e seus motivos.

\- Histórico de movimentações.

\- Relatórios e indicadores operacionais.

\- Exportação de dados em CSV.

\- Autenticação e recuperação de acesso.

\- Separação de dados entre contas.

\- Acesso por aplicativo e interface web.



\## Estrutura do repositório



```text

EcoRest/

├── .github/

│   └── workflows/

│       └── ci.yml

├── ecorest-app/

│   ├── assets/

│   ├── deploy/

│   ├── server/

│   ├── src/

│   ├── tests/

│   ├── web/

│   ├── App.tsx

│   ├── app.json

│   └── package.json

├── ecorest-site/

│   ├── assets/

│   ├── index.html

│   ├── script.js

│   ├── config.js

│   └── vercel.json

├── .gitignore

└── README.md

```



\## Tecnologias utilizadas



\### Aplicativo

\- React Native

\- Expo

\- TypeScript

\- AsyncStorage



\### Backend

\- Node.js

\- SQLite

\- API HTTP



\### Interface web

\- HTML5

\- CSS3

\- JavaScript

\- Progressive Web App (PWA)



\### Infraestrutura

\- Docker

\- Nginx

\- Vercel

\- GitHub Actions



\## Executando localmente



\### Pré-requisitos



\- Node.js 24

\- npm

\- Git

\- Expo Go ou emulador Android para testes móveis



\### Instalação



Clone o repositório e acesse o diretório do aplicativo:



```bash

cd ecorest-app

npm ci

```



Inicie o ambiente Expo:



```bash

npx expo start

```



As configurações da API e do ambiente estão documentadas nos arquivos `.env.example`.



Consulte o `ecorest-app/README.md` para instruções adicionais sobre o backend e a execução da aplicação.



\## Testes e qualidade



O EcoRest possui testes automatizados para validar funcionalidades importantes da API.



Execute os comandos dentro de `ecorest-app/`:



\### Verificação TypeScript



```bash

npx tsc --noEmit

```



\### Verificação sintática do servidor



```bash

node --check server/index.mjs

```



\### Testes automatizados



```bash

node --test tests/api.test.mjs

```



Os testes abrangem autenticação, isolamento de contas, movimentações, desperdícios, recuperação de acesso e segurança das exportações CSV.



O repositório também possui um workflow de integração contínua em `.github/workflows/ci.yml`.



\## Segurança



O projeto adota práticas de segurança, incluindo:



\- Autenticação de usuários.

\- Isolamento de dados entre contas.

\- Proteção de rotas autenticadas.

\- Validação de entradas.

\- Limitação de requisições em operações sensíveis.

\- Proteção contra injeção de fórmulas nas exportações CSV.

\- Separação entre arquivos de configuração e credenciais reais.



Arquivos `.env`, bancos de dados, chaves privadas e outros dados sensíveis não devem ser enviados ao repositório.



As dependências são acompanhadas por auditorias de segurança. A revisão de vulnerabilidades permanece como parte do processo de preparação para publicação.



\## Site institucional



O site institucional está localizado em `ecorest-site/`.



Ele apresenta a proposta do EcoRest, suas funcionalidades e as opções de acesso ao sistema.



A publicação do site é realizada separadamente do aplicativo, utilizando a Vercel.



\## Distribuição Android



A distribuição do aplicativo Android está planejada por meio de \*\*GitHub Releases\*\*, permitindo disponibilizar arquivos APK por versão.



O botão de download do site será habilitado quando uma versão estiver disponível.



\## Status do projeto



\*\*Em desenvolvimento e validação.\*\*



O aplicativo e a API já possuem testes automatizados, enquanto a infraestrutura e o processo de distribuição estão sendo preparados para publicação.



\## Autoria



\*\*Guilherme Braga Ferreira\*\*



Desenvolvimento de software e tecnologia.



\- Portfólio: https://guibraga.com.br

\- Instagram profissional: \[@guibraga.tech](https://www.instagram.com/guibraga.tech)



\## Licença



Copyright © 2026 Guilherme Braga Ferreira.



Todos os direitos reservados. O código-fonte não possui licença de código aberto concedida neste repositório.
