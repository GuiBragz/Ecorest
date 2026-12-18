import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "ecorest-test-"));
process.env.DB_PATH = join(folder, "test.sqlite");
process.env.NODE_ENV = "test";
process.env.RESET_PEPPER = "teste-aleatorio-com-no-minimo-32-caracteres-longo";
process.env.DEMO_MODE = "true";
process.env.DEMO_SEED_EMAIL = "demo@ecorest.test";
process.env.DEMO_SEED_PASSWORD = "SenhaDemoAleatoria!2026";
const { server, closeDatabase } = await import("../server/index.mjs");
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

  closeDatabase();

  rmSync(folder, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
});
const call = async (route, method = "GET", body, token) => {
  const res = await fetch(base + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, data: await res.json() };
};
const product = (name) => ({
  name,
  category: "Hortifruti",
  unit: "kg",
  quantity: 5,
  minQuantity: 1,
  unitCost: 8,
  expiration: "2026-11-19",
});

test("health check", async () => {
  const r = await call("/health");
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
});

// Teste de integração: protege o isolamento entre usuários e as operações críticas
// de movimentação, perda e redefinição de acesso.
test("registro, login, conta isolada, movimentos, desperdício e redefinição", async () => {
  let response = await call("/api/auth/register", "POST", {
    name: "Apresentadora",
    email: "apresentacao@ecorest.test",
    password: "SenhaLonga$123",
  });
  assert.equal(response.status, 201, JSON.stringify(response.data));
  const tokenA = response.data.token;
  response = await call("/api/auth/register", "POST", {
    name: "Outra",
    email: "outra@ecorest.test",
    password: "SenhaLonga$123",
  });
  assert.equal(response.status, 201);
  const tokenB = response.data.token;
  assert.equal(
    (
      await call("/api/auth/login", "POST", {
        email: "apresentacao@ecorest.test",
        password: "errada123",
      })
    ).status,
    401,
  );
  assert.equal((await call("/api/state")).status, 401);
  response = await call("/api/products", "POST", product("Banana"), tokenA);
  assert.equal(response.status, 201, JSON.stringify(response.data));
  const bananaId = response.data.product.id;
  response = await call("/api/state", "GET", null, tokenB);
  assert.equal(
    response.data.products.length,
    0,
    "Outras contas não veem os produtos",
  );
  assert.equal(
    (await call("/api/products/" + bananaId, "DELETE", null, tokenB)).status,
    404,
  );
  assert.equal(
    (
      await call(
        "/api/movements",
        "POST",
        { productId: bananaId, kind: "entrada", quantity: 2 },
        tokenA,
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await call(
        "/api/movements",
        "POST",
        { productId: bananaId, kind: "consumo", quantity: 1 },
        tokenA,
      )
    ).status,
    201,
  );
  response = await call(
    "/api/wastes",
    "POST",
    { productId: bananaId, reason: "Vencimento", quantity: 2 },
    tokenA,
  );
  assert.equal(response.status, 201);
  assert.equal(response.data.cost, 16);
  response = await call("/api/state", "GET", null, tokenA);
  assert.equal(response.data.products[0].quantity, 4, "5 + 2 - 1 - 2 = 4");
  assert.equal(response.data.wastes.length, 1);
  assert.equal(response.data.movements.length, 2);
  assert.equal(
    (
      await call(
        "/api/wastes",
        "POST",
        { productId: bananaId, reason: "Vencimento", quantity: 5 },
        tokenA,
      )
    ).status,
    409,
  );
  assert.equal(
    (await call("/api/state", "GET", null, tokenA)).data.products[0].quantity,
    4,
    "Uma perda rejeitada não altera o estoque",
  );
  assert.equal(
    (
      await call(
        "/api/products",
        "POST",
        { ...product("Inválido"), quantity: -2 },
        tokenA,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        "/api/products",
        "POST",
        { ...product("Inválido"), expiration: "2026-02-31" },
        tokenA,
      )
    ).status,
    400,
  );

  response = await call("/api/auth/request-reset", "POST", {
    email: "apresentacao@ecorest.test",
  });
  assert.equal(response.status, 200);
  assert.equal(
    (
      await call("/api/auth/reset-password", "POST", {
        email: "apresentacao@ecorest.test",
        code: "111111",
        newPassword: "OutraSenha$123",
      })
    ).status,
    400,
  );
  assert.match(response.data.testCode, /^\d{6}$/);
  assert.equal(
    (
      await call("/api/auth/reset-password", "POST", {
        email: "apresentacao@ecorest.test",
        code: response.data.testCode,
        newPassword: "OutraSenha$123",
      })
    ).status,
    200,
  );
  assert.equal(
    (await call("/api/state", "GET", null, tokenA)).status,
    401,
    "Recuperação revoga sessões anteriores",
  );
  response = await call("/api/auth/login", "POST", {
    email: "apresentacao@ecorest.test",
    password: "OutraSenha$123",
  });
  assert.equal(response.status, 200);
  const newToken = response.data.token;
  assert.equal(
    (await call("/api/state", "GET", null, newToken)).data.products[0].name,
    "Banana",
  );

  response = await call(
    "/api/profile",
    "PATCH",
    {
      name: "Apresentadora",
      restaurantName: "Cozinha Verde Hotelaria",
      phone: "81999999999",
      operationType: "Hotel / Pousada",
    },
    newToken,
  );
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.equal(response.data.profile.restaurantName, "Cozinha Verde Hotelaria");
  assert.equal(
    (await call("/api/profile", "GET", null, tokenB)).data.profile
      .restaurantName,
    "",
    "Outra conta não vê o perfil",
  );
  response = await call("/api/state/demo", "POST", {}, newToken);
  assert.equal(response.status, 200);
  assert.equal(response.data.demo, true);
  assert.ok(response.data.products.length >= 4);
  assert.ok(
    response.data.wastes.length >= 4,
    "Demonstração possui perdas para gráficos",
  );
  assert.ok(
    response.data.movements.length >= 2,
    "Demonstração possui histórico",
  );
  response = await call("/api/state/clear", "POST", {}, newToken);
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.products, []);
  assert.equal(response.data.demo, false);
  assert.equal(
    (await call("/api/auth/logout", "POST", {}, newToken)).status,
    200,
  );
  assert.equal((await call("/api/state", "GET", null, newToken)).status, 401);
  assert.equal((await call("/api/state", "GET", null, tokenB)).status, 200);
});

test("conta demo pré-configurada, PWA e recuperação sem enumeração", async () => {
  let response = await call("/api/auth/login", "POST", {
    email: "demo@ecorest.test",
    password: "SenhaDemoAleatoria!2026",
  });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  const token = response.data.token;
  assert.ok(
    (await call("/api/state", "GET", null, token)).data.wastes.length >= 4,
  );
  assert.equal(
    (await call("/api/profile", "GET", null, token)).data.profile
      .restaurantName,
    "Cozinha Verde Hotelaria",
  );
  response = await call("/api/auth/request-reset", "POST", {
    email: "naoexiste@ecorest.test",
  });
  assert.equal(response.status, 200);
  assert.equal(
    "testCode" in response.data,
    false,
    "Conta inexistente não recebe código",
  );
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /EcoRest/);
  response = await fetch(base + "/manifest.webmanifest");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).short_name, "EcoRest");
  response = await fetch(base + "/sw.js");
  assert.equal(response.status, 200);
  assert.match(await response.text(), /ecorest-shell/);
});

// Regressão de segurança: exportações devem respeitar a sessão e neutralizar
// entradas potencialmente interpretadas como fórmulas por planilhas.
test("exportações CSV exigem autenticação, são separadas por conta e escapam fórmulas", async () => {
  const a = await call("/api/auth/login", "POST", {
    email: "demo@ecorest.test",
    password: "SenhaDemoAleatoria!2026",
  });
  assert.equal(a.status, 200);
  const token = a.data.token;
  const forbidden = await fetch(base + "/api/export/stock.csv");
  assert.equal(forbidden.status, 401);
  let csvResponse = await fetch(base + "/api/export/stock.csv", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(csvResponse.status, 200);
  assert.match(csvResponse.headers.get("content-type"), /text\/csv/);
  assert.match(await csvResponse.text(), /Tomate/);
  const p = await call("/api/products", "POST", product("=SUM(1+1)"), token);
  assert.equal(p.status, 201);
  csvResponse = await fetch(base + "/api/export/stock.csv", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.match(await csvResponse.text(), /'=SUM\(1\+1\)/);
  csvResponse = await fetch(base + "/api/export/losses.csv?days=30", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.match(await csvResponse.text(), /Produção em excesso/);
  csvResponse = await fetch(base + "/api/export/losses.csv?days=42", {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(csvResponse.status, 400);
});
