# EcoRest — site de download

Landing page estática e responsiva para apresentar o EcoRest e oferecer o APK para Android.
Não depende de Node, npm, banco de dados ou frameworks para rodar.

## Estrutura

- `index.html` — página completa com layout, estilos e conteúdo.
- `config.js` — configura o link e, opcionalmente, a versão do APK.
- `script.js` — habilita o botão quando o link estiver configurado.
- `assets/ecorest-icon.png` — símbolo da marca para favicon e interface.
- `assets/logo-ecorest.png` — logo completa.
- `downloads/` — pasta em que você colocará seu APK real.

## Ativar o botão de download

1. Gere o APK real do aplicativo EcoRest.
2. Renomeie o arquivo para `EcoRest.apk`.
3. Coloque o APK em `downloads/EcoRest.apk`.
4. Abra `config.js` e altere:

```js
window.ECOREST_CONFIG = {
  apkUrl: './downloads/EcoRest.apk',
  apkVersion: '1.0.0',
};
```

5. Envie todos os arquivos e pastas para a mesma pasta pública do servidor.

Enquanto `apkUrl` estiver vazio, os botões exibem **APK em breve** e não criam links quebrados.
Você também pode usar um link HTTPS absoluto para um APK hospedado em outro local.

## Publicação com Nginx

Copie o conteúdo do projeto para o diretório do seu `root` (por exemplo, `/var/www/ecorest/`).
Um bloco Nginx básico seria:

```nginx
server {
    listen 80;
    server_name ecorest.seu-dominio.com;
    root /var/www/ecorest;
    index index.html;
    location / { try_files $uri $uri/ =404; }
}
```

O domínio e o HTTPS/TLS dependem da configuração do seu servidor. Para publicação, prefira HTTPS.
Não altere o Nginx compartilhado com seus outros apps sem verificar os `server_name`s existentes.

## Teste local

Abra o `index.html` no navegador ou execute dentro da pasta:

```bash
python3 -m http.server 8080
```

Acesse `http://localhost:8080`.

## Nota

A prévia do painel no site é **ilustrativa**, com dados fictícios. O pacote **não contém um APK**.
As funções efetivamente disponíveis no aplicativo dependem da versão compilada. Se forem diferentes da descrição, revise os textos da página antes da publicação.
