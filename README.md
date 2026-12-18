# EcoRest

**Gestão de estoque de alimentos e redução de desperdício.**

Projeto open source de portfólio desenvolvido por **Guilherme Braga Ferreira**, com aplicativo Android (React Native/Expo), interface web/PWA e API Node.js com SQLite.

> **Status: projeto concluído e arquivado para demonstração.** Não há serviço público de API mantido pelo autor, suporte garantido ou compromisso de atualizações. Quem desejar utilizar o sistema deve configurar e hospedar sua própria instância.

## Funcionalidades

- Cadastro, autenticação e recuperação de acesso.
- Controle de produtos, quantidades, estoque mínimo e validade.
- Registro de entradas, consumo e desperdício.
- Alertas, histórico de movimentações e relatórios.
- Exportação de CSV e relatórios.
- Acesso por Android e interface web/PWA com o mesmo backend.

## Tecnologias

React Native, Expo, TypeScript, HTML, CSS, JavaScript, Node.js, SQLite, Docker, Nginx e GitHub Actions.

## Estrutura

- `ecorest-app/` — aplicativo, backend, PWA, testes e exemplos de implantação.
- `ecorest-app/server/` — API HTTP e banco SQLite.
- `ecorest-app/deploy/` — Docker Compose e configuração de referência.
- `ecorest-site/` — código do site de apresentação.
- `.github/workflows/` — integração contínua.

## Como executar por conta própria

Requisitos: Node.js 24 (ou versão compatível com `node:sqlite`), npm e Git.

```bash
git clone https://github.com/GuiBragz/Ecorest.git
cd Ecorest/ecorest-app
npm ci
```

Para iniciar o backend e a interface web localmente, consulte **[o guia técnico](ecorest-app/README.md)** e os arquivos `.env.example`. Configure segredos próprios e o caminho do banco. O backend serve a interface web e as rotas `/api`; em ambiente local, utiliza a porta 3340.

Para iniciar o app móvel:

```bash
npx expo start
```

**Importante:** o Android depende de uma API acessível. Configure `EXPO_PUBLIC_API_URL` com a URL do seu backend **antes de compilar seu próprio APK**. O código contém referências históricas aos domínios do autor, que devem ser substituídas na sua implantação. Para acesso remoto, utilize HTTPS e cuide da segurança, backups e privacidade dos dados.

## Sobre o APK v3.0.0

O APK publicado na [release v3.0.0](https://github.com/GuiBragz/Ecorest/releases/tag/v3.0.0) é um **artefato histórico de demonstração**, não uma versão autônoma. Ele foi compilado para acessar `https://api.ecorest.guibraga.com.br`, cuja hospedagem foi descontinuada em dezembro de 2026. **Login, cadastro e operações de estoque desse APK não funcionarão sem aquela API.** Para utilizar o projeto, hospede seu próprio backend e gere uma nova compilação apontando para ele.

O PWA também depende do backend; não há modo de operação offline para dados de estoque.

## Testes

Dentro de `ecorest-app/`:

```bash
node --test tests/api.test.mjs
node --check server/index.mjs
npx tsc --noEmit
```

Os testes automatizados não substituem uma revisão de segurança antes de utilizar dados reais. O projeto é fornecido como está, sem garantia.

## Licença

Distribuído sob a **[licença MIT](LICENSE)**. Você pode estudar, usar, modificar e redistribuir o código, mantendo o aviso de copyright e a licença.

## Autor

**Guilherme Braga Ferreira** — [Portfólio](https://guibraga.com.br) · [Instagram profissional](https://www.instagram.com/guibraga.tech)
