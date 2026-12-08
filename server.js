const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const { rateLimit } = require("express-rate-limit");
const { Pool } = require("pg");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const PUBLIC_DIR = path.join(__dirname, "public");

const departments = new Set([
  "Emergency & Critical Care",
  "Cardiology",
  "Diagnostics & Imaging",
  "Kidney Care & Dialysis",
  "Surgery & Recovery",
  "Women & Children",
  "Neurology",
  "General Medicine"
]);

if (IS_PRODUCTION && (!process.env.DATABASE_URL || !process.env.REDIS_URL)) {
  console.error("Production requires DATABASE_URL and REDIS_URL. See README.md.");
  process.exit(1);
}

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined
    })
  : null;

// This in-memory store is only for local demonstrations. It is not shared
// between server instances and is cleared whenever the server restarts.
const demoAppointments = [];

let redis = null;
let appointmentLimiter;

app.disable("x-powered-by");
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY));
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      fontSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));
app.use(compression());
app.use(express.json({ limit: "12kb" }));
app.use(express.urlencoded({ extended: false, limit: "12kb" }));

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value &&
    value >= new Date().toISOString().slice(0, 10);
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function initializeDatabase() {
  if (!pool) return;
  await pool.query(
    "CREATE TABLE IF NOT EXISTS appointments (" +
    "id UUID PRIMARY KEY, reference_code VARCHAR(24) UNIQUE NOT NULL, " +
    "patient_name VARCHAR(80) NOT NULL, phone VARCHAR(30) NOT NULL, " +
    "email VARCHAR(254) NOT NULL, department VARCHAR(80) NOT NULL, " +
    "preferred_date DATE NOT NULL, preferred_time VARCHAR(30) NOT NULL, " +
    "note VARCHAR(1000) NOT NULL DEFAULT '', status VARCHAR(24) NOT NULL DEFAULT 'requested', " +
    "created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())"
  );
}

async function initializeRateLimit() {
  const options = {
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests. Please wait a little and try again."
    }
  };

  if (process.env.REDIS_URL) {
    const Redis = require("ioredis");
    const { RedisStore } = require("rate-limit-redis");
    redis = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false
    });
    await redis.ping();
    options.store = new RedisStore({
      prefix: "carepoint:appointment-limit:",
      sendCommand: (...args) => redis.call(...args)
    });
  }

  appointmentLimiter = rateLimit(options);
}

app.get("/api/health", (req, res) => {
  res.json({ success: true, service: "CarePoint website", status: "ok" });
});

app.get("/api/ready", async (req, res) => {
  try {
    if (pool) await pool.query("SELECT 1");
    if (redis) await redis.ping();
    res.json({
      success: true,
      database: pool ? "connected" : "demo-memory-mode",
      rateLimitStore: redis ? "redis" : "local-memory"
    });
  } catch (error) {
    res.status(503).json({ success: false, message: "Service is not ready." });
  }
});

app.post("/api/appointments", (req, res, next) => {
  if (!appointmentLimiter) {
    return res.status(503).json({
      success: false,
      message: "Appointment service is starting. Please try again."
    });
  }
  return appointmentLimiter(req, res, next);
}, async (req, res) => {
  const fullName = cleanText(req.body.fullName, 80);
  const phone = cleanText(req.body.phone, 30);
  const email = cleanText(req.body.email, 254).toLowerCase();
  const department = cleanText(req.body.department, 80);
  const preferredDate = cleanText(req.body.preferredDate, 10);
  const preferredTime = cleanText(req.body.preferredTime, 30);
  const note = cleanText(req.body.note, 1000);

  const nameIsValid = /^[\p{L}\p{M}][\p{L}\p{M}\s.'-]{1,79}$/u.test(fullName);
  const phoneIsValid = /^[+0-9()\s-]{7,30}$/.test(phone);
  const emailIsValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

  if (!nameIsValid || !phoneIsValid || !emailIsValid ||
      !departments.has(department) || !isValidDate(preferredDate) ||
      !preferredTime) {
    return res.status(400).json({
      success: false,
      message: "Please check the required fields and choose a valid future date."
    });
  }

  const id = crypto.randomUUID();
  const referenceCode = "CP-" + crypto.randomBytes(4).toString("hex").toUpperCase();

  try {
    if (pool) {
      await pool.query(
        "INSERT INTO appointments " +
        "(id, reference_code, patient_name, phone, email, department, preferred_date, preferred_time, note) " +
        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [id, referenceCode, fullName, phone, email, department,
          preferredDate, preferredTime, note]
      );
    } else {
      demoAppointments.push({
        id, referenceCode, fullName, phone, email, department,
        preferredDate, preferredTime, note,
        status: "requested",
        createdAt: new Date().toISOString()
      });
    }

    return res.status(201).json({
      success: true,
      referenceCode,
      message: "Your request has been received. The appointments team will contact you to confirm availability."
    });
  } catch (error) {
    console.error("Appointment request could not be saved:", error.message);
    return res.status(500).json({
      success: false,
      message: "We could not save your request. Please try again later."
    });
  }
});

app.use(express.static(PUBLIC_DIR, {
  maxAge: IS_PRODUCTION ? "1d" : 0,
  etag: true,
  index: "index.html"
}));

app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "API route not found." });
});

app.use((req, res) => {
  res.status(404).sendFile(path.join(PUBLIC_DIR, "index.html"));
});

async function start() {
  try {
    await initializeDatabase();
    await initializeRateLimit();

    const server = app.listen(PORT, () => {
      console.log("CarePoint is running at http://localhost:" + PORT);
      if (!pool) {
        console.warn("Demo mode: appointment requests are kept in memory only.");
      }
    });

    const shutdown = async () => {
      server.close(async () => {
        if (pool) await pool.end();
        if (redis) await redis.quit();
        process.exit(0);
      });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  } catch (error) {
    console.error("Could not start CarePoint:", error.message);
    process.exit(1);
  }
}

start();