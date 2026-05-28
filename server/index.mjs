import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const rootDir = resolve(import.meta.dirname, "..");
const dataDir = join(rootDir, "data");
const dbPath = join(dataDir, "breathe-esg.sqlite");
const distDir = join(rootDir, "dist");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function openDatabase() {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS emission_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      scope_type TEXT NOT NULL,
      carbon_score REAL NOT NULL,
      decision TEXT NOT NULL,
      reason TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);
  return db;
}

const db = openDatabase();

function json(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
  }
  return body ? JSON.parse(body) : {};
}

function validatePassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    return "Password must be at least 8 characters.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least 1 uppercase letter.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must include at least 1 symbol.";
  }
  return "";
}

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const hash = pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, storedHash) {
  const { hash } = hashPassword(password, salt);
  const entered = Buffer.from(hash, "hex");
  const stored = Buffer.from(storedHash, "hex");
  return entered.length === stored.length && timingSafeEqual(entered, stored);
}

function cleanUser(user) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email,
    createdAt: user.created_at,
  };
}

async function handleSignup(req, res) {
  try {
    const payload = await readJson(req);
    const name = String(payload.name || "").trim();
    const phone = String(payload.phone || "").replace(/\D/g, "");
    const email = String(payload.email || "").trim().toLowerCase();
    const password = String(payload.password || "");
    const passwordError = validatePassword(password);

    if (!name || !phone || !email || !password) {
      return json(res, 400, { error: "Please fill in name, number, email, and password." });
    }
    if (!/^\d{10}$/.test(phone)) {
      return json(res, 400, { error: "Phone number must be a valid 10 digit Indian number." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(res, 400, { error: "Please enter a valid email address." });
    }
    if (passwordError) {
      return json(res, 400, { error: passwordError });
    }

    const { salt, hash } = hashPassword(password);
    const insert = db.prepare(
      "INSERT INTO users (name, phone, email, password_hash, salt) VALUES (?, ?, ?, ?, ?)"
    );
    insert.run(name, phone, email, hash, salt);
    const user = db.prepare("SELECT id, name, phone, email, created_at FROM users WHERE email = ?").get(email);
    return json(res, 201, { message: "Account created successfully.", user: cleanUser(user) });
  } catch (error) {
    if (String(error.message).includes("UNIQUE")) {
      return json(res, 409, { error: "An account already exists with this email." });
    }
    return json(res, 500, { error: "Could not create account. Please try again." });
  }
}

async function handleLogin(req, res) {
  try {
    const payload = await readJson(req);
    const email = String(payload.email || "").trim().toLowerCase();
    const password = String(payload.password || "");
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);

    if (!user || !verifyPassword(password, user.salt, user.password_hash)) {
      return json(res, 401, { error: "Invalid email or password." });
    }
    return json(res, 200, { message: "Logged in successfully.", user: cleanUser(user) });
  } catch {
    return json(res, 500, { error: "Could not log in. Please try again." });
  }
}

function detectSource(text, fileName) {
  const value = `${fileName} ${text}`.toLowerCase();
  if (/sap|fuel|diesel|petrol|gasoline|procurement/.test(value)) return "SAP / Fuel";
  if (/electricity|utility|kwh|meter|bill/.test(value)) return "Electricity / Utility";
  if (/flight|travel|concur|navan|air|hotel|km/.test(value)) return "Travel";
  return "General ESG Document";
}

function detectScope(source, text) {
  const value = `${source} ${text}`.toLowerCase();
  if (/fuel|diesel|petrol|gasoline|scope 1/.test(value)) return "Scope 1";
  if (/electricity|utility|kwh|scope 2/.test(value)) return "Scope 2";
  if (/flight|travel|procurement|concur|navan|scope 3/.test(value)) return "Scope 3";
  return "Needs Review";
}

function calculateCarbonScore(text, fileSize = 0) {
  const lower = text.toLowerCase();
  const numbers = [...text.matchAll(/\b\d+(?:\.\d+)?\b/g)]
    .map((match) => Number(match[0]))
    .filter((value) => Number.isFinite(value));
  const numberSignal = numbers.slice(0, 120).reduce((total, value) => total + Math.min(value, 5000), 0);
  const keywordWeights = [
    [/diesel|petrol|gasoline|fuel/g, 9],
    [/electricity|utility|kwh|meter/g, 6],
    [/flight|air travel|concur|navan/g, 8],
    [/coal|gas|generator/g, 12],
    [/scope 1|scope 2|scope 3/g, 3],
  ];
  const keywordSignal = keywordWeights.reduce((total, [pattern, weight]) => {
    return total + ((lower.match(pattern) || []).length * weight);
  }, 0);
  const fileSignal = Math.min(Number(fileSize) || 0, 500000) / 20000;
  return Math.round(Math.min(100, numberSignal / 350 + keywordSignal + fileSignal));
}

function buildDecision(score, text) {
  const lower = text.toLowerCase();
  const hasSuspiciousWords = /missing|error|unknown|invalid|mismatch|blank|n\/a/.test(lower);
  if (score >= 75 || hasSuspiciousWords) {
    return {
      decision: "Not approved",
      reason: hasSuspiciousWords
        ? "Suspicious or missing values were found. Analyst review is required."
        : "Carbon score is high. Analyst review is required before audit lock.",
    };
  }
  if (score >= 45) {
    return {
      decision: "Needs review",
      reason: "Medium carbon score. Review the source values before approving.",
    };
  }
  return {
    decision: "Approved",
    reason: "Carbon score is within the acceptable range and no suspicious values were detected.",
  };
}

async function handleEmissionAnalyze(req, res) {
  try {
    const payload = await readJson(req);
    const userId = Number(payload.userId);
    const fileName = String(payload.fileName || "").trim();
    const fileText = String(payload.fileText || "");
    const fileSize = Number(payload.fileSize || 0);
    const sourceHint = String(payload.sourceHint || "").trim();
    const user = db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(userId);

    if (!user) {
      return json(res, 401, { error: "Please log in before uploading a document." });
    }
    if (!fileName) {
      return json(res, 400, { error: "Please choose a document to analyze." });
    }
    if (!fileText.trim() && fileSize < 1) {
      return json(res, 400, { error: "The selected document is empty." });
    }

    const sourceType = sourceHint || detectSource(fileText, fileName);
    const scopeType = detectScope(sourceType, fileText);
    const carbonScore = calculateCarbonScore(fileText, fileSize);
    const decision = buildDecision(carbonScore, fileText);

    const insert = db.prepare(`
      INSERT INTO emission_documents
        (user_id, file_name, source_type, scope_type, carbon_score, decision, reason, uploaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = insert.run(
      user.id,
      fileName,
      sourceType,
      scopeType,
      carbonScore,
      decision.decision,
      decision.reason,
      user.email
    );
    const record = db.prepare("SELECT * FROM emission_documents WHERE id = ?").get(result.lastInsertRowid);

    return json(res, 201, {
      message: "Document analyzed successfully.",
      record: {
        id: record.id,
        fileName: record.file_name,
        sourceType: record.source_type,
        scopeType: record.scope_type,
        carbonScore: record.carbon_score,
        decision: record.decision,
        reason: record.reason,
        uploadedBy: record.uploaded_by,
        uploadedAt: record.uploaded_at,
      },
    });
  } catch {
    return json(res, 500, { error: "Could not analyze this document. Please try again." });
  }
}

function serveStatic(req, res) {
  const url = new URL(req.url, "http://localhost");
  const requested = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const filePath = resolve(distDir, requested);
  const fallback = join(distDir, "index.html");
  const safePath = filePath.startsWith(distDir) && existsSync(filePath) ? filePath : fallback;
  const ext = extname(safePath);

  if (!existsSync(safePath)) {
    res.writeHead(404);
    res.end("Build not found. Run npm run build first.");
    return;
  }

  res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
  res.end(readFileSync(safePath));
}

export function startApiServer({ port = 5174, serveDist = false } = {}) {
  const server = createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      return json(res, 204, {});
    }
    if (req.url === "/api/signup" && req.method === "POST") {
      return handleSignup(req, res);
    }
    if (req.url === "/api/login" && req.method === "POST") {
      return handleLogin(req, res);
    }
    if (req.url === "/api/emissions/analyze" && req.method === "POST") {
      return handleEmissionAnalyze(req, res);
    }
    if (req.url === "/api/health") {
      return json(res, 200, { ok: true, database: dbPath });
    }
    if (!serveDist && req.url === "/" && req.method === "GET") {
      res.writeHead(302, { Location: "http://127.0.0.1:5173" });
      res.end();
      return;
    }
    if (serveDist) {
      return serveStatic(req, res);
    }
    return json(res, 404, { error: "Not found." });
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`Breathe ESG API running at http://127.0.0.1:${port}`);
    if (serveDist) {
      console.log(`Breathe ESG site running at http://127.0.0.1:${port}`);
    }
  });

  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  startApiServer({
    port: process.argv.includes("--serve-dist") ? 5173 : 5174,
    serveDist: process.argv.includes("--serve-dist"),
  });
}
