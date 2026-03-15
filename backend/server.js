// backend/server.js
require("dotenv").config();
const express  = require("express");
const cors     = require("cors");
const Database = require("better-sqlite3");
const path     = require("path");
const https    = require("https");

const app  = express();
const PORT = process.env.PORT || 3001;

// ── Database ──────────────────────────────────────────────────────────────────
const db = new Database(path.join(__dirname, "payroll.db"));

db.exec(`
  CREATE TABLE IF NOT EXISTS payments (
    id         TEXT PRIMARY KEY,
    wallet     TEXT NOT NULL,
    name       TEXT,
    type       TEXT,
    amount     TEXT,
    recipient  TEXT,
    count      INTEGER,
    status     TEXT,
    tx_hash    TEXT,
    date       TEXT,
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS received_payments (
    id         TEXT PRIMARY KEY,
    wallet     TEXT NOT NULL,
    tx_hash    TEXT,
    date       TEXT,
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_payments_wallet  ON payments(wallet);
  CREATE INDEX IF NOT EXISTS idx_received_wallet  ON received_payments(wallet);
`);

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({ origin: "*" }));
app.use(express.json());

// ── Config ────────────────────────────────────────────────────────────────────
// Alchemy RPC — same one used by the frontend
const SEPOLIA_RPCS = [
  process.env.SEPOLIA_RPC_URL || "https://eth-sepolia.g.alchemy.com/v2/RL0K93iLy4_YN01pONT5H",
];
const PAYROLL_ADDRESS    = "0x1E8CdB3aa6721BB4E0543e03870E00C3E6E340cE";
const DEPLOY_BLOCK       = 10452096;
// keccak256("PayrollExecuted(address,uint64)")
const PAYROLL_EXECUTED_TOPIC = "0x4ac95c3098f28c0f40b91fbb39fdbc2ecf81d8b2b10fd0027331418cd3f84012";
const CHUNK_SIZE         = 10;   // Alchemy free tier max per eth_getLogs request

// ── Helpers ───────────────────────────────────────────────────────────────────
function rpcCallSingle(rpcUrl, method, params) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    const url  = new URL(rpcUrl);
    const req  = https.request(
      { hostname: url.hostname, path: url.pathname || "/", method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
        timeout: 10000 },
      (res) => {
        let data = "";
        res.on("data", (c) => data += c);
        res.on("end", () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) reject(new Error(parsed.error.message));
            else resolve(parsed);
          } catch (e) { reject(new Error(`Bad JSON from ${rpcUrl}: ${data.slice(0, 80)}`)); }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); reject(new Error(`Timeout: ${rpcUrl}`)); });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function rpcCall(method, params) {
  let lastErr;
  for (const rpc of SEPOLIA_RPCS) {
    try {
      return await rpcCallSingle(rpc, method, params);
    } catch (e) {
      console.warn(`RPC ${rpc} failed: ${e.message}`);
      lastErr = e;
    }
  }
  throw lastErr;
}

function padAddress(addr) {
  return "0x" + addr.toLowerCase().replace("0x", "").padStart(64, "0");
}

async function getLatestBlock() {
  const res = await rpcCall("eth_blockNumber", []);
  return parseInt(res.result, 16);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchLogsChunked(walletAddress, fromBlock, toBlock) {
  const topic1 = padAddress(walletAddress);
  let allLogs  = [];

  for (let from = fromBlock; from <= toBlock; from += CHUNK_SIZE) {
    const to = Math.min(from + CHUNK_SIZE - 1, toBlock);
    try {
      const res = await rpcCall("eth_getLogs", [{
        address:   PAYROLL_ADDRESS,
        topics:    [PAYROLL_EXECUTED_TOPIC, topic1],
        fromBlock: "0x" + from.toString(16),
        toBlock:   "0x" + to.toString(16),
      }]);
      if (res.result && Array.isArray(res.result)) {
        allLogs = allLogs.concat(res.result);
      }
    } catch (err) {
      console.warn(`Chunk ${from}-${to} failed:`, err.message);
    }
    await sleep(150); // avoid rate limiting on Alchemy free tier
  }
  return allLogs;
}

// ── Routes — Sent payments ────────────────────────────────────────────────────
app.get("/api/payments/:wallet", (req, res) => {
  const wallet = req.params.wallet.toLowerCase();
  const rows   = db.prepare(
    "SELECT * FROM payments WHERE wallet = ? ORDER BY created_at DESC"
  ).all(wallet);
  res.json(rows.map((r) => ({
    id: r.id, name: r.name, type: r.type, amount: r.amount,
    recipient: r.recipient, count: r.count, status: r.status,
    txHash: r.tx_hash, date: r.date,
  })));
});

app.post("/api/payments", (req, res) => {
  const { wallet, id, name, type, amount, recipient, count, status, txHash, date } = req.body;
  if (!wallet || !id) return res.status(400).json({ error: "wallet and id required" });
  db.prepare(`
    INSERT OR REPLACE INTO payments
      (id, wallet, name, type, amount, recipient, count, status, tx_hash, date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, wallet.toLowerCase(), name||"", type||"Single", amount||"0",
         recipient||null, count||null, status||"Sent", txHash||null,
         date||new Date().toLocaleDateString());
  res.json({ ok: true });
});

app.delete("/api/payments/:wallet", (req, res) => {
  db.prepare("DELETE FROM payments WHERE wallet = ?").run(req.params.wallet.toLowerCase());
  res.json({ ok: true });
});

// ── Routes — Received payments ────────────────────────────────────────────────
// GET: return cached rows from DB, then trigger a background chain sync
app.get("/api/received/:wallet", async (req, res) => {
  const wallet = req.params.wallet.toLowerCase();

  // Return what we have immediately
  const cached = db.prepare(
    "SELECT * FROM received_payments WHERE wallet = ? ORDER BY created_at DESC"
  ).all(wallet);
  res.json(cached.map((r) => ({
    id: r.id, txHash: r.tx_hash, date: r.date, status: "Received",
  })));

  // Sync from chain in background — find the highest block we've already seen
  try {
    const latest      = await getLatestBlock();
    const lastSynced  = db.prepare(
      "SELECT MAX(created_at) as last FROM received_payments WHERE wallet = ?"
    ).get(wallet);

    // Always scan from deploy block (simple, correct for small contract age)
    const logs = await fetchLogsChunked(wallet, DEPLOY_BLOCK, latest);
    console.log(`[sync] ${wallet}: ${logs.length} PayrollExecuted logs found`);

    const insert = db.prepare(`
      INSERT OR IGNORE INTO received_payments (id, wallet, tx_hash, date)
      VALUES (?, ?, ?, ?)
    `);

    for (const log of logs) {
      const txHash    = log.transactionHash;
      const id        = `${txHash}-${log.logIndex}`;
      const timestamp = log.data && log.data !== "0x"
        ? parseInt(log.data.slice(0, 18), 16)   // first 8 bytes = uint64 timestamp
        : null;
      const date = timestamp
        ? new Date(timestamp * 1000).toLocaleDateString()
        : new Date().toLocaleDateString();
      insert.run(id, wallet, txHash, date);
    }
  } catch (err) {
    console.error("[sync] background chain sync failed:", err.message);
  }
});

app.post("/api/received", (req, res) => {
  const { wallet, id, txHash, date } = req.body;
  if (!wallet || !id) return res.status(400).json({ error: "wallet and id required" });
  db.prepare(`INSERT OR IGNORE INTO received_payments (id, wallet, tx_hash, date) VALUES (?, ?, ?, ?)`)
    .run(id, wallet.toLowerCase(), txHash||null, date||new Date().toLocaleDateString());
  res.json({ ok: true });
});

// ── Health ────────────────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.listen(PORT, () => console.log(`Payroll API running on http://localhost:${PORT}`));