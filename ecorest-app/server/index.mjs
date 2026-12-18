import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomInt,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
  createHmac,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// API monolítica: centraliza autenticação, regras de estoque, persistência SQLite e entrega da PWA.
// A instância é auto-hospedada; não há backend público mantido pelo autor.
const scrypt = promisify(scryptCallback);
const PORT = Number(process.env.PORT || 3340);
const DATA_PATH = process.env.DB_PATH || "./data/ecorest.sqlite";
const DEMO_MODE = process.env.DEMO_MODE === "true";
const DEMO_SEED_EMAIL = (process.env.DEMO_SEED_EMAIL || "")
  .trim()
  .toLowerCase();
const DEMO_SEED_PASSWORD = process.env.DEMO_SEED_PASSWORD || "";
const WEB_ROOT =
  process.env.WEB_ROOT ||
  join(dirname(fileURLToPath(import.meta.url)), "..", "web");
if (process.env.NODE_ENV === "production") {
  const pepper = process.env.RESET_PEPPER || "";
  if (pepper.length < 32 || /INSIRA|COLOQUE|TROQUE|EXEMPLO/i.test(pepper))
    throw new Error(
      "Configure RESET_PEPPER com segredo aleatorio de pelo menos 32 caracteres antes de publicar.",
    );
  if (
    DEMO_MODE &&
    DEMO_SEED_EMAIL &&
    (/TROQUE|EXEMPLO|INSIRA/i.test(DEMO_SEED_PASSWORD) ||
      DEMO_SEED_PASSWORD.length < 12)
  )
    throw new Error(
      "Configure uma senha forte e nao padrao para DEMO_SEED_PASSWORD.",
    );
}

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
const categories = new Set([
  "Hortifruti",
  "Grãos",
  "Carnes",
  "Laticínios",
  "Outros",
]);
const units = new Set(["kg", "un", "L"]);
const reasons = new Set([
  "Produção em excesso",
  "Vencimento",
  "Armazenamento inadequado",
  "Problemas no preparo",
  "Sobras não aproveitadas",
  "Outros",
]);

// O banco é persistente e utiliza WAL. Em backups, preserve também os arquivos -wal e -shm
// ou gere um snapshot consistente pelo próprio SQLite antes de copiar os dados.
mkdirSync(dirname(DATA_PATH), { recursive: true });
const db = new DatabaseSync(DATA_PATH);
export function closeDatabase() {
  if (db.isOpen) {
    db.close();
  }
}
db.exec(`
 PRAGMA foreign_keys = ON;
 PRAGMA journal_mode = WAL;
 PRAGMA busy_timeout = 5000;
 CREATE TABLE IF NOT EXISTS users (
   id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
   password_hash TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 0,
   has_demo_data INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS sessions (
   token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   expires_at INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS reset_codes (
   user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
   code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
 );
 CREATE TABLE IF NOT EXISTS products (
   id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   name TEXT NOT NULL, category TEXT NOT NULL, unit TEXT NOT NULL,
   quantity REAL NOT NULL CHECK(quantity >= 0), min_quantity REAL NOT NULL CHECK(min_quantity >= 0),
   unit_cost REAL NOT NULL CHECK(unit_cost >= 0), expiration TEXT NOT NULL DEFAULT ''
 );
 CREATE INDEX IF NOT EXISTS products_user_idx ON products(user_id);
 CREATE TABLE IF NOT EXISTS movements (
   id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   product_id TEXT NOT NULL, product_name TEXT NOT NULL, quantity REAL NOT NULL,
   unit TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS movements_user_idx ON movements(user_id);
 CREATE TABLE IF NOT EXISTS wastes (
   id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   product_id TEXT NOT NULL, product_name TEXT NOT NULL, quantity REAL NOT NULL,
   unit TEXT NOT NULL, unit_cost REAL NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS wastes_user_idx ON wastes(user_id);
`);
// Migra bancos da versao anterior sem perder contas ou movimentacoes.
for (const [col, sql] of [
  ["restaurant_name", "TEXT NOT NULL DEFAULT ''"],
  ["restaurant_phone", "TEXT NOT NULL DEFAULT ''"],
  ["restaurant_type", "TEXT NOT NULL DEFAULT 'Restaurante'"],
]) {
  const exists = db
    .prepare("PRAGMA table_info(users)")
    .all()
    .some((x) => x.name === col);
  if (!exists) db.exec(`ALTER TABLE users ADD COLUMN ${col} ${sql}`);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, msg) => {
  throw new HttpError(status, msg);
};
const sha = (x) => createHash("sha256").update(x).digest("hex");
const emailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hashPassword = async (password) => {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${derived.toString("hex")}`;
};
const verifyPassword = async (password, hash) => {
  const [algorithm, salt, stored] = hash.split(":");
  if (algorithm !== "scrypt" || !salt || !stored) return false;
  const candidate = await scrypt(password, salt, 64);
  const saved = Buffer.from(stored, "hex");
  return saved.length === candidate.length && timingSafeEqual(saved, candidate);
};
const num = (v, field, positive = false) => {
  if (
    typeof v !== "number" ||
    !Number.isFinite(v) ||
    v < 0 ||
    (positive && v <= 0) ||
    v > 1e9
  )
    fail(400, `${field} inválido.`);
  const value = Math.round(v * 1000) / 1000;
  if (positive && value <= 0) fail(400, `${field} precisa ter ao menos 0,001.`);
  return value;
};
const currentTime = () => new Date().toISOString();
const isoDate = (date) => {
  if (date === "") return "";
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    fail(400, "Data de validade inválida (AAAA-MM-DD).");
  const check = new Date(`${date}T12:00:00Z`);
  if (
    Number.isNaN(check.getTime()) ||
    check.toISOString().slice(0, 10) !== date
  )
    fail(400, "Data de validade inexistente.");
  return date;
};
const checkProduct = (body) => {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 120)
    fail(400, "Informe o nome do alimento (até 120 caracteres).");
  if (!categories.has(body.category) || !units.has(body.unit))
    fail(400, "Categoria ou unidade inválida.");
  return {
    name,
    category: body.category,
    unit: body.unit,
    quantity: num(body.quantity, "Quantidade"),
    minQuantity: num(body.minQuantity, "Estoque mínimo"),
    unitCost: num(body.unitCost, "Custo unitário"),
    expiration: isoDate(body.expiration ?? ""),
  };
};
const productRow = (r) => ({
  id: r.id,
  name: r.name,
  category: r.category,
  unit: r.unit,
  quantity: r.quantity,
  minQuantity: r.min_quantity,
  unitCost: r.unit_cost,
  expiration: r.expiration,
});
const wasteRow = (r) => ({
  id: r.id,
  productId: r.product_id,
  productName: r.product_name,
  quantity: r.quantity,
  unit: r.unit,
  unitCost: r.unit_cost,
  reason: r.reason,
  createdAt: r.created_at,
});
const moveRow = (r) => ({
  id: r.id,
  productId: r.product_id,
  productName: r.product_name,
  quantity: r.quantity,
  unit: r.unit,
  kind: r.kind,
  createdAt: r.created_at,
});
const profileRow = (r) => ({
  name: r.name,
  email: r.email,
  restaurantName: r.restaurant_name || "",
  phone: r.restaurant_phone || "",
  operationType: r.restaurant_type || "Restaurante",
});
const safeText = (value, limit, label, required = false) => {
  if (typeof value !== "string") fail(400, `${label} deve ser texto.`);
  const v = value.trim();
  if (v.length > limit || (required && !v)) fail(400, `${label} inválido.`);
  return v;
};
// Escapa células exportadas, inclusive valores que poderiam ser interpretados
// como fórmulas por aplicativos de planilha.
const csvCell = (v) => {
  let str = String(v ?? "");
  // Protege contra injecao de formula ao abrir planilhas.
  if (/^[\s]*[=+@\-\t\r]/.test(str)) str = "'" + str;
  return `"${str.replaceAll('"', '""')}"`;
};
const csvLine = (values) => values.map(csvCell).join(";");
const exportCsv = (res, rows, filename) => {
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end("\ufeff" + rows.map(csvLine).join("\r\n"));
};
const getState = (userId) => ({
  products: db
    .prepare("SELECT * FROM products WHERE user_id = ? ORDER BY name")
    .all(userId)
    .map(productRow),
  wastes: db
    .prepare("SELECT * FROM wastes WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId)
    .map(wasteRow),
  movements: db
    .prepare(
      "SELECT * FROM movements WHERE user_id = ? ORDER BY created_at DESC",
    )
    .all(userId)
    .map(moveRow),
  demo: Boolean(
    db.prepare("SELECT has_demo_data FROM users WHERE id = ?").get(userId)
      ?.has_demo_data,
  ),
});
// Agrupa alterações relacionadas em uma transação para impedir saldos parciais
// quando uma operação de estoque ou perda falha.
const inTransaction = (fn) => {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
};
const send = (res, status, payload) => {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(payload));
};
const jsonBody = async (req) => {
  let text = "";
  for await (const chunk of req) {
    text += chunk.toString();
    if (text.length > 128000) fail(413, "Solicitação muito grande.");
  }
  try {
    const obj = JSON.parse(text || "{}");
    if (!obj || typeof obj !== "object" || Array.isArray(obj))
      fail(400, "JSON inválido.");
    return obj;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    fail(400, "JSON inválido.");
  }
};
const sessionFor = (userId) => {
  const token = randomBytes(32).toString("base64url");
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
  ).run(sha(token), userId, Date.now() + SESSION_TTL_MS);
  return token;
};
const publicUser = (row) => ({ id: row.id, name: row.name, email: row.email });
// A identidade é determinada pela sessão validada no servidor, nunca por um userId
// fornecido no corpo da requisição. Consultas e alterações devem respeitar esse escopo.
const getUser = (req) => {
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || "");
  if (!match) fail(401, "Entre na sua conta para continuar.");
  const row = db
    .prepare(
      "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?",
    )
    .get(sha(match[1]), Date.now());
  if (!row) fail(401, "Sessão expirada. Entre novamente.");
  return row;
};
const limits = new Map();
// Limitador de requisições em memória: protege operações sensíveis em uma instância,
// mas não é compartilhado entre réplicas e reinicia junto com o processo.
const limit = (req, key, max, ms) => {
  const ip = String(
    req.headers["x-real-ip"] || req.socket.remoteAddress || "",
  ).slice(0, 80);
  const k = `${key}:${ip}`;
  const now = Date.now();
  let rec = limits.get(k);
  if (!rec || rec.until < now) {
    rec = { count: 0, until: now + ms };
    limits.set(k, rec);
  }
  rec.count++;
  if (rec.count > max)
    fail(429, "Muitas tentativas. Tente novamente mais tarde.");
  if (limits.size > 5000)
    for (const [id, x] of limits) if (x.until < now) limits.delete(id);
};
// O envio real de recuperação depende de credenciais Resend configuradas pelo operador.
// Nunca exponha códigos de redefinição em logs públicos ou respostas de produção.
const sendResetEmail = async (email, code) => {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.FROM_EMAIL;
  if (!key || !from)
    throw Error("Configure RESEND_API_KEY e FROM_EMAIL para recuperação real.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "EcoRest — código de recuperação",
      html: `<p>Seu código de recuperação do EcoRest é <strong>${code}</strong>.</p><p>Ele expira em 10 minutos. Se você não solicitou, ignore esta mensagem.</p>`,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw Error(`Serviço de e-mail respondeu ${response.status}`);
};
const demoItems = () => {
  const date = (dayOffset) => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    return d.toISOString().slice(0, 10);
  };
  return [
    ["Tomate", "Hortifruti", "kg", 8, 3, 12, date(2)],
    ["Arroz", "Grãos", "kg", 18, 5, 6.5, date(150)],
    ["Frango", "Carnes", "kg", 6, 4, 24.5, date(4)],
    ["Alface", "Hortifruti", "un", 12, 5, 3, date(1)],
    ["Azeite", "Outros", "L", 1, 2, 38, date(200)],
  ];
};
const restoreDemo = (userId) =>
  inTransaction(() => {
    db.prepare("DELETE FROM products WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM wastes WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM movements WHERE user_id = ?").run(userId);
    const insert = db.prepare(
      "INSERT INTO products (id,user_id,name,category,unit,quantity,min_quantity,unit_cost,expiration) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    for (const p of demoItems()) insert.run(randomUUID(), userId, ...p);
    const products = db
      .prepare("SELECT id, name, unit, unit_cost FROM products WHERE user_id=?")
      .all(userId);
    const byName = Object.fromEntries(products.map((p) => [p.name, p]));
    const nowMinus = (days) =>
      new Date(Date.now() - days * 86400000).toISOString();
    const demoLosses = [
      ["Tomate", 1.25, "Vencimento", 1],
      ["Arroz", 2, "Produção em excesso", 2],
      ["Frango", 0.75, "Problemas no preparo", 3],
      ["Alface", 2, "Armazenamento inadequado", 4],
      ["Tomate", 0.5, "Sobras não aproveitadas", 6],
      ["Frango", 0.25, "Produção em excesso", 12],
    ];
    const waste = db.prepare(
      "INSERT INTO wastes (id,user_id,product_id,product_name,quantity,unit,unit_cost,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    for (const [name, qty, reason, days] of demoLosses) {
      const product = byName[name];
      waste.run(
        randomUUID(),
        userId,
        product.id,
        name,
        qty,
        product.unit,
        product.unit_cost,
        reason,
        nowMinus(days),
      );
    }
    const movement = db.prepare(
      "INSERT INTO movements (id,user_id,product_id,product_name,quantity,unit,kind,created_at) VALUES (?,?,?,?,?,?,?,?)",
    );
    for (const [name, qty, kind, days] of [
      ["Arroz", 5, "entrada", 1],
      ["Tomate", 2, "entrada", 5],
      ["Frango", 1, "consumo", 2],
    ]) {
      const product = byName[name];
      movement.run(
        randomUUID(),
        userId,
        product.id,
        name,
        qty,
        product.unit,
        kind,
        nowMinus(days),
      );
    }
    db.prepare("UPDATE users SET has_demo_data = 1 WHERE id = ?").run(userId);
  });

// Credenciais da conta demo sao definidas APENAS no ambiente do servidor.
// Nao cria conta com senha publica embutida no repositorio.
if (DEMO_MODE && DEMO_SEED_EMAIL && DEMO_SEED_PASSWORD.length >= 12) {
  const existing = db
    .prepare("SELECT id FROM users WHERE email=?")
    .get(DEMO_SEED_EMAIL);
  if (!existing) {
    const id = randomUUID();
    const hash = await hashPassword(DEMO_SEED_PASSWORD);
    db.prepare(
      "INSERT INTO users (id,name,email,password_hash,is_demo,restaurant_name,restaurant_type,created_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      id,
      "Apresentação EcoRest",
      DEMO_SEED_EMAIL,
      hash,
      1,
      "Cozinha Verde Hotelaria",
      "Hotel / Pousada",
      currentTime(),
    );
    restoreDemo(id);
    console.log(
      "Conta de demonstracao inicializada (senha nao registrada em logs).",
    );
  }
}

const STATIC_TYPES = {
  "/index.html": "text/html; charset=utf-8",
  "/styles.css": "text/css; charset=utf-8",
  "/app.js": "text/javascript; charset=utf-8",
  "/sw.js": "text/javascript; charset=utf-8",
  "/manifest.webmanifest": "application/manifest+json; charset=utf-8",
  "/brand.png": "image/png",
  "/logo-ecorest.png": "image/png",
  "/icon-192.png": "image/png",
  "/icon-512.png": "image/png",
  "/apple-touch-icon.png": "image/png",
};
// Entrega somente os recursos da interface web previstos pelo servidor;
// não use esta rotina para disponibilizar diretórios privados ou o banco SQLite.
const serveStatic = (route, res) => {
  const requested = route === "/" ? "/index.html" : route;
  const mime = STATIC_TYPES[requested];
  if (!mime) return false;
  try {
    const data = readFileSync(join(WEB_ROOT, requested.slice(1)));
    res.writeHead(200, {
      "Content-Type": mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control":
        requested === "/sw.js" || requested === "/index.html"
          ? "no-cache"
          : "public, max-age=3600",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Arquivo ausente");
  }
  return true;
};

// Ponto central de roteamento HTTP. Preserve autenticação, validação e tratamento
// de erros ao acrescentar novas rotas; operações de dados exigem contexto de usuário.
export const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const route = url.pathname;
  const method = req.method || "GET";
  try {
    if (method === "GET" && route === "/health")
      return send(res, 200, { ok: true, service: "EcoRest API" });
    if (method === "GET" && serveStatic(route, res)) return;
    if (route === "/api/auth/register" && method === "POST") {
      limit(req, "register", 8, 15 * 60e3);
      const b = await jsonBody(req);
      const name = typeof b.name === "string" ? b.name.trim() : "";
      const email =
        typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
      if (
        !name ||
        name.length > 100 ||
        !emailFormat.test(email) ||
        email.length > 180
      )
        fail(400, "Informe nome e e-mail válidos.");
      if (
        typeof b.password !== "string" ||
        b.password.length < 8 ||
        b.password.length > 128
      )
        fail(400, "Senha precisa ter entre 8 e 128 caracteres.");
      if (db.prepare("SELECT id FROM users WHERE email = ?").get(email))
        fail(409, "Este e-mail já está cadastrado.");
      const passwordHash = await hashPassword(b.password);
      const id = randomUUID();
      const isDemo = 0;
      try {
        db.prepare(
          "INSERT INTO users (id,name,email,password_hash,is_demo,created_at) VALUES (?,?,?,?,?,?)",
        ).run(id, name, email, passwordHash, isDemo, currentTime());
      } catch (e) {
        if (String(e).includes("UNIQUE"))
          fail(409, "Este e-mail já está cadastrado.");
        throw e;
      }
      const token = sessionFor(id);
      return send(res, 201, { token, user: { id, name, email } });
    }
    if (route === "/api/auth/login" && method === "POST") {
      limit(req, "login", 30, 15 * 60e3);
      const b = await jsonBody(req);
      const email =
        typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      if (
        !user ||
        typeof b.password !== "string" ||
        !(await verifyPassword(b.password, user.password_hash))
      )
        fail(401, "E-mail ou senha incorretos.");
      return send(res, 200, {
        token: sessionFor(user.id),
        user: publicUser(user),
      });
    }
    if (route === "/api/auth/request-reset" && method === "POST") {
      limit(req, "reset-request", 8, 30 * 60e3);
      const b = await jsonBody(req);
      const email =
        typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      const generic = {
        message:
          "Se a conta existir, o código de recuperação será enviado ao e-mail cadastrado.",
      };
      if (!user) return send(res, 200, generic);
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      const pepper = process.env.RESET_PEPPER;
      if (!pepper || pepper.length < 32)
        fail(503, "A recuperação de senha está indisponível no momento.");
      const codeHash = createHmac("sha256", pepper)
        .update(`${user.id}:${code}`)
        .digest("hex");
      db.prepare(
        "INSERT INTO reset_codes (user_id,code_hash,expires_at,attempts) VALUES (?,?,?,0) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0",
      ).run(user.id, codeHash, Date.now() + CODE_TTL_MS);
      if (process.env.NODE_ENV === "test") {
        // Codigo exposto APENAS ao runner de testes, nunca a clientes reais.
        return send(res, 200, { ...generic, testCode: code });
      }
      try {
        await sendResetEmail(email, code);
      } catch (e) {
        console.error("Falha no envio de recuperacao:", e.message);
        db.prepare("DELETE FROM reset_codes WHERE user_id=?").run(user.id);
      }
      return send(res, 200, generic);
    }
    if (route === "/api/auth/reset-password" && method === "POST") {
      limit(req, "reset-confirm", 20, 15 * 60e3);
      const b = await jsonBody(req);
      const email =
        typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
      if (
        typeof b.newPassword !== "string" ||
        b.newPassword.length < 8 ||
        b.newPassword.length > 128
      )
        fail(400, "A nova senha deve ter entre 8 e 128 caracteres.");
      if (typeof b.code !== "string" || !/^\d{6}$/.test(b.code))
        fail(400, "Informe o código de 6 dígitos.");
      const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
      const reset =
        user &&
        db.prepare("SELECT * FROM reset_codes WHERE user_id=?").get(user.id);
      if (!reset || reset.expires_at < Date.now() || reset.attempts >= 5)
        fail(400, "Código inválido ou expirado. Solicite outro.");
      db.prepare(
        "UPDATE reset_codes SET attempts=attempts+1 WHERE user_id=?",
      ).run(user.id);
      const expected = createHmac("sha256", process.env.RESET_PEPPER || "")
        .update(`${user.id}:${b.code}`)
        .digest("hex");
      if (
        !timingSafeEqual(
          Buffer.from(expected, "hex"),
          Buffer.from(reset.code_hash, "hex"),
        )
      )
        fail(400, "Código inválido ou expirado. Solicite outro.");
      const newHash = await hashPassword(b.newPassword);
      inTransaction(() => {
        db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
          newHash,
          user.id,
        );
        db.prepare("DELETE FROM reset_codes WHERE user_id=?").run(user.id);
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
      });
      return send(res, 200, { message: "Senha alterada. Entre novamente." });
    }

    const user = getUser(req);
    const userId = user.id;
    if (route === "/api/auth/me" && method === "GET")
      return send(res, 200, { user: publicUser(user) });
    if (route === "/api/auth/logout" && method === "POST") {
      const token = req.headers.authorization.split(" ")[1];
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha(token));
      return send(res, 200, { ok: true });
    }
    if (route === "/api/profile" && method === "GET")
      return send(res, 200, { profile: profileRow(user) });
    if (route === "/api/profile" && method === "PATCH") {
      const b = await jsonBody(req);
      const name = safeText(b.name, 100, "Nome do responsavel", true);
      const restaurant = safeText(
        b.restaurantName,
        120,
        "Nome do estabelecimento",
        true,
      );
      const phone = safeText(b.phone || "", 24, "Telefone");
      const types = new Set([
        "Restaurante",
        "Hotel / Pousada",
        "Bar / Cafeteria",
        "Cozinha industrial",
        "Outros",
      ]);
      if (!types.has(b.operationType)) fail(400, "Tipo de operacao invalido.");
      db.prepare(
        "UPDATE users SET name=?,restaurant_name=?,restaurant_phone=?,restaurant_type=? WHERE id=?",
      ).run(name, restaurant, phone, b.operationType, userId);
      return send(res, 200, {
        profile: profileRow(
          db.prepare("SELECT * FROM users WHERE id=?").get(userId),
        ),
      });
    }
    if (route === "/api/export/stock.csv" && method === "GET") {
      const state = getState(userId);
      const rows = [
        [
          "Alimento",
          "Categoria",
          "Unidade",
          "Quantidade",
          "Estoque minimo",
          "Custo unitario (R$)",
          "Valor total (R$)",
          "Validade",
        ],
      ];
      for (const p of state.products)
        rows.push([
          p.name,
          p.category,
          p.unit,
          p.quantity,
          p.minQuantity,
          p.unitCost,
          Math.round(p.quantity * p.unitCost * 100) / 100,
          p.expiration,
        ]);
      return exportCsv(res, rows, "ecorest-estoque.csv");
    }
    if (route === "/api/export/losses.csv" && method === "GET") {
      const days = Number(url.searchParams.get("days") || 30);
      if (![7, 30, 90, 365].includes(days)) fail(400, "Periodo invalido.");
      const rows = [
        [
          "Data e hora",
          "Alimento",
          "Quantidade",
          "Unidade",
          "Custo unitario (R$)",
          "Custo perda (R$)",
          "Motivo",
        ],
      ];
      for (const w of getState(userId).wastes)
        if (Date.parse(w.createdAt) >= Date.now() - days * 86400000)
          rows.push([
            w.createdAt,
            w.productName,
            w.quantity,
            w.unit,
            w.unitCost,
            Math.round(w.quantity * w.unitCost * 100) / 100,
            w.reason,
          ]);
      return exportCsv(res, rows, "ecorest-desperdicios.csv");
    }
    if (route === "/api/state" && method === "GET")
      return send(res, 200, getState(userId));
    if (route === "/api/state/demo" && method === "POST") {
      restoreDemo(userId);
      return send(res, 200, getState(userId));
    }
    if (route === "/api/state/clear" && method === "POST") {
      inTransaction(() => {
        for (const table of ["products", "movements", "wastes"])
          db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(userId);
        db.prepare("UPDATE users SET has_demo_data=0 WHERE id=?").run(userId);
      });
      return send(res, 200, getState(userId));
    }
    if (route === "/api/products" && method === "POST") {
      const p = checkProduct(await jsonBody(req));
      const id = randomUUID();
      db.prepare(
        "INSERT INTO products (id,user_id,name,category,unit,quantity,min_quantity,unit_cost,expiration) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        userId,
        p.name,
        p.category,
        p.unit,
        p.quantity,
        p.minQuantity,
        p.unitCost,
        p.expiration,
      );
      return send(res, 201, { product: { id, ...p } });
    }
    const matchProduct = route.match(/^\/api\/products\/([0-9a-f-]{36})$/);
    if (matchProduct && method === "PATCH") {
      const p = checkProduct(await jsonBody(req));
      const prev = db
        .prepare("SELECT * FROM products WHERE id=? AND user_id=?")
        .get(matchProduct[1], userId);
      if (!prev) fail(404, "Alimento não encontrado.");
      // Evita converter a unidade de quantidade que já tem registros, sem uma operação específica.
      if (
        prev.unit !== p.unit &&
        (db
          .prepare(
            "SELECT 1 FROM wastes WHERE user_id=? AND product_id=? LIMIT 1",
          )
          .get(userId, prev.id) ||
          db
            .prepare(
              "SELECT 1 FROM movements WHERE user_id=? AND product_id=? LIMIT 1",
            )
            .get(userId, prev.id))
      )
        fail(
          400,
          "Não altere a unidade de um alimento que já possui histórico. Cadastre outro alimento.",
        );
      db.prepare(
        "UPDATE products SET name=?,category=?,unit=?,quantity=?,min_quantity=?,unit_cost=?,expiration=? WHERE id=? AND user_id=?",
      ).run(
        p.name,
        p.category,
        p.unit,
        p.quantity,
        p.minQuantity,
        p.unitCost,
        p.expiration,
        prev.id,
        userId,
      );
      return send(res, 200, { ok: true });
    }
    if (matchProduct && method === "DELETE") {
      const result = db
        .prepare("DELETE FROM products WHERE id=? AND user_id=?")
        .run(matchProduct[1], userId);
      if (!result.changes) fail(404, "Alimento não encontrado.");
      return send(res, 200, { ok: true });
    }
    if (route === "/api/movements" && method === "POST") {
      const b = await jsonBody(req);
      if (
        typeof b.productId !== "string" ||
        !["entrada", "consumo"].includes(b.kind)
      )
        fail(400, "Movimentação inválida.");
      const qty = num(b.quantity, "Quantidade", true);
      const result = inTransaction(() => {
        const p = db
          .prepare("SELECT * FROM products WHERE id=? AND user_id=?")
          .get(b.productId, userId);
        if (!p) fail(404, "Alimento não encontrado.");
        if (b.kind === "consumo" && qty > p.quantity + 1e-8)
          fail(409, "Estoque insuficiente. Atualize a tela e tente novamente.");
        const newQuantity =
          Math.round(
            (p.quantity + (b.kind === "entrada" ? qty : -qty)) * 1000,
          ) / 1000;
        db.prepare(
          "UPDATE products SET quantity=? WHERE id=? AND user_id=?",
        ).run(newQuantity, p.id, userId);
        db.prepare(
          "INSERT INTO movements (id,user_id,product_id,product_name,quantity,unit,kind,created_at) VALUES (?,?,?,?,?,?,?,?)",
        ).run(
          randomUUID(),
          userId,
          p.id,
          p.name,
          qty,
          p.unit,
          b.kind,
          currentTime(),
        );
        return newQuantity;
      });
      return send(res, 201, { quantity: result });
    }
    if (route === "/api/wastes" && method === "POST") {
      const b = await jsonBody(req);
      if (typeof b.productId !== "string" || !reasons.has(b.reason))
        fail(400, "Dados de desperdício inválidos.");
      const qty = num(b.quantity, "Quantidade", true);
      const result = inTransaction(() => {
        const p = db
          .prepare("SELECT * FROM products WHERE id=? AND user_id=?")
          .get(b.productId, userId);
        if (!p) fail(404, "Alimento não encontrado.");
        if (qty > p.quantity + 1e-8)
          fail(409, "Estoque insuficiente. Atualize a tela e tente novamente.");
        db.prepare(
          "UPDATE products SET quantity=? WHERE id=? AND user_id=?",
        ).run(
          Math.max(0, Math.round((p.quantity - qty) * 1000) / 1000),
          p.id,
          userId,
        );
        db.prepare(
          "INSERT INTO wastes (id,user_id,product_id,product_name,quantity,unit,unit_cost,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        ).run(
          randomUUID(),
          userId,
          p.id,
          p.name,
          qty,
          p.unit,
          p.unit_cost,
          b.reason,
          currentTime(),
        );
        return {
          cost: Math.round(qty * p.unit_cost * 100) / 100,
          unit: p.unit,
        };
      });
      return send(res, 201, result);
    }
    return fail(404, "Rota não encontrada.");
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error("Falha inesperada:", e);
    if (!res.headersSent)
      send(res, status, {
        error: status === 500 ? "Erro interno no servidor." : e.message,
      });
  }
});

if (process.env.NODE_ENV !== "test")
  server.listen(PORT, "0.0.0.0", () =>
    console.log(`EcoRest API ouvindo na porta ${PORT}`),
  );
