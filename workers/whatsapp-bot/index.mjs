import "dotenv/config";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createClient } from "@libsql/client";
import pino from "pino";
import makeWASocket, {
  BufferJSON,
  DisconnectReason,
  fetchLatestBaileysVersion,
  initAuthCreds,
  makeCacheableSignalKeyStore,
} from "@whiskeysockets/baileys";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });

const TOPIC_NAME = "whatsapp-attendance-dispatch";
const CONSUMER_GROUP = "whatsapp-bot-daemon";
const PREFIX = "v1";
const ALGORITHM = "aes-256-gcm";
const FALLBACK_DEV_SECRET = "simesa-local-dev-whatsapp-auth-secret-32";

const dbUrl =
  process.env.TURSO_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "file:../../sqlite.db";
const dbAuthToken =
  process.env.TURSO_AUTH_TOKEN ||
  process.env.DATABASE_AUTH_TOKEN ||
  undefined;

const dbClient = createClient({
  url: dbUrl,
  authToken: dbAuthToken,
});

let socket = null;
let isShuttingDown = false;
let isConnecting = false;
let currentMode = "QR"; // "QR" | "PAIRING"
let pendingPairingPhone = null;
let activeReconnectTimer = null;

function deriveKey() {
  const secret = process.env.BETTER_AUTH_SECRET || FALLBACK_DEV_SECRET;
  return createHash("sha256").update(secret, "utf8").digest();
}

function encryptAuthPayload(plaintext) {
  const key = deriveKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decryptAuthPayload(encoded) {
  const parts = String(encoded || "").split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error("Format payload sesi terenkripsi tidak valid");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = deriveKey();
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

async function updateSessionStatus(fields) {
  const now = new Date().toISOString();
  const entries = Object.entries({ ...fields, updated_at: now });
  const setClauses = entries.map(([col]) => `${col} = ?`).join(", ");
  const args = entries.map(([, val]) => (val === undefined ? null : val));

  await dbClient.execute({
    sql: `UPDATE whatsapp_session_status SET ${setClauses} WHERE id = 'default'`,
    args,
  });
}

async function getSessionStatusRow() {
  const res = await dbClient.execute(
    "SELECT * FROM whatsapp_session_status WHERE id = 'default' LIMIT 1"
  );
  return res.rows[0] || null;
}

async function getSettingsRow() {
  const res = await dbClient.execute(
    "SELECT * FROM whatsapp_settings WHERE id = 'default' LIMIT 1"
  );
  return res.rows[0] || null;
}

async function clearTursoAuthState() {
  await dbClient.execute("DELETE FROM whatsapp_auth_state");
}

async function useTursoAuthState() {
  const readData = async (key) => {
    const res = await dbClient.execute({
      sql: "SELECT value FROM whatsapp_auth_state WHERE key = ? LIMIT 1",
      args: [key],
    });
    if (!res.rows.length) return null;
    try {
      const decrypted = decryptAuthPayload(String(res.rows[0].value));
      return JSON.parse(decrypted, BufferJSON.reviver);
    } catch (err) {
      logger.warn({ err, key }, "Gagal mendekripsi auth state key");
      return null;
    }
  };

  const writeData = async (key, data) => {
    const json = JSON.stringify(data, BufferJSON.replacer);
    const encrypted = encryptAuthPayload(json);
    const now = new Date().toISOString();
    await dbClient.execute({
      sql: `INSERT INTO whatsapp_auth_state (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [key, encrypted, now],
    });
  };

  const removeData = async (key) => {
    await dbClient.execute({
      sql: "DELETE FROM whatsapp_auth_state WHERE key = ?",
      args: [key],
    });
  };

  const creds = (await readData("creds")) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          await Promise.all(
            ids.map(async (id) => {
              let value = await readData(`${type}-${id}`);
              if (type === "app-state-sync-key" && value) {
                value = value;
              }
              data[id] = value;
            })
          );
          return data;
        },
        set: async (data) => {
          const tasks = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              tasks.push(value ? writeData(key, value) : removeData(key));
            }
          }
          await Promise.all(tasks);
        },
      },
    },
    saveCreds: () => writeData("creds", creds),
  };
}

async function disconnectSocket(clearAuth = false) {
  if (activeReconnectTimer) {
    clearTimeout(activeReconnectTimer);
    activeReconnectTimer = null;
  }
  if (socket) {
    try {
      if (clearAuth) {
        await socket.logout().catch(() => {});
      }
      socket.end(undefined);
    } catch {
      // ignore close errors
    }
    socket = null;
  }
  if (clearAuth) {
    await clearTursoAuthState();
  }
  await updateSessionStatus({
    status: "DISCONNECTED",
    qr_code_data: null,
    pairing_code: null,
    connected_phone: null,
    last_error: null,
  });
}

async function connectWhatsApp({ mode = "QR", phone = null } = {}) {
  if (isConnecting || isShuttingDown) return;
  isConnecting = true;
  currentMode = mode;
  pendingPairingPhone = phone ? normalizePhone(phone) : null;

  try {
    if (socket) {
      try {
        socket.end(undefined);
      } catch {
        // ignore
      }
      socket = null;
    }

    await updateSessionStatus({
      status: "CONNECTING",
      qr_code_data: null,
      pairing_code: null,
      last_error: null,
    });

    const { state, saveCreds } = await useTursoAuthState();
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
      version,
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" })),
      },
      browser: ["SIMESA Sekolah", "Chrome", "124.0.0"],
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    socket = sock;

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        if (currentMode === "PAIRING" && pendingPairingPhone && !sock.authState.creds.registered) {
          try {
            const code = await sock.requestPairingCode(pendingPairingPhone);
            await updateSessionStatus({
              status: "PAIRING_CODE_READY",
              pairing_code: code,
              qr_code_data: null,
              last_error: null,
            });
            logger.info({ phone: pendingPairingPhone }, "Pairing code siap");
          } catch (err) {
            logger.error({ err }, "Gagal membuat pairing code");
            await updateSessionStatus({
              status: "ERROR",
              last_error: err instanceof Error ? err.message : "Gagal membuat kode tautan",
            });
          }
        } else {
          await updateSessionStatus({
            status: "QR_READY",
            qr_code_data: qr,
            pairing_code: null,
            last_error: null,
          });
          logger.info("QR code baru diperbarui di database");
        }
      }

      if (connection === "open") {
        const jid = sock.user?.id || "";
        const connectedPhone = normalizePhone(jid.split(":")[0].split("@")[0]);
        await updateSessionStatus({
          status: "CONNECTED",
          qr_code_data: null,
          pairing_code: null,
          connected_phone: connectedPhone || null,
          last_error: null,
          last_heartbeat_at: new Date().toISOString(),
        });
        logger.info({ connectedPhone }, "WhatsApp terhubung");
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const shouldReconnect =
          !isShuttingDown && statusCode !== DisconnectReason.loggedOut;

        logger.warn({ statusCode, shouldReconnect }, "Koneksi WhatsApp terputus");

        if (statusCode === DisconnectReason.loggedOut) {
          await clearTursoAuthState();
          await updateSessionStatus({
            status: "DISCONNECTED",
            qr_code_data: null,
            pairing_code: null,
            connected_phone: null,
            last_error: "Sesi perangkat dikeluarkan dari WhatsApp. Silakan tautkan ulang.",
          });
          socket = null;
        } else if (shouldReconnect) {
          await updateSessionStatus({
            status: "CONNECTING",
            last_error: "Menyambungkan ulang ke WhatsApp...",
          });
          activeReconnectTimer = setTimeout(() => {
            connectWhatsApp({ mode: "QR" }).catch((err) => {
              logger.error({ err }, "Gagal reconnect");
            });
          }, 4000);
        }
      }
    });
  } catch (err) {
    logger.error({ err }, "Gagal memulai koneksi WhatsApp");
    await updateSessionStatus({
      status: "ERROR",
      last_error: err instanceof Error ? err.message : "Gagal memulai koneksi WhatsApp",
    });
  } finally {
    isConnecting = false;
  }
}

async function deliverLogMessage(logRow) {
  const logId = String(logRow.id);
  const recipientPhone = normalizePhone(logRow.recipient_phone);
  const pesan = String(logRow.pesan || "");

  if (!recipientPhone) {
    await dbClient.execute({
      sql: "UPDATE whatsapp_logs SET status = 'Gagal', provider_response = ? WHERE id = ?",
      args: ["Nomor penerima tidak valid", logId],
    });
    return;
  }

  if (!socket || !socket.user) {
    // Tetap biarkan di status Antrean agar terkirim saat perangkat terhubung
    return;
  }

  const jid = `${recipientPhone}@s.whatsapp.net`;
  try {
    const result = await socket.sendMessage(jid, { text: pesan });
    const messageId = result?.key?.id || "ok";
    const now = new Date().toISOString();
    await dbClient.execute({
      sql: "UPDATE whatsapp_logs SET status = 'Terkirim', provider_response = ?, sent_at = ? WHERE id = ?",
      args: [`Terkirim melalui perangkat sekolah (${messageId})`, now, logId],
    });
    logger.info({ logId, recipientPhone }, "Pesan WhatsApp terkirim");
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Gagal mengirim pesan";
    const currentRetry = Number(logRow.retry_count || 0) + 1;
    const settings = await getSettingsRow();
    const retryLimit = Number(settings?.retry_limit || 3);
    const nextStatus = currentRetry >= retryLimit ? "Gagal" : "Antrean";
    await dbClient.execute({
      sql: "UPDATE whatsapp_logs SET status = ?, retry_count = ?, provider_response = ? WHERE id = ?",
      args: [nextStatus, currentRetry, errMsg, logId],
    });
    logger.error({ err, logId, recipientPhone }, "Gagal mengirim pesan WhatsApp");
  }
}

async function processPendingDbLogs() {
  if (!socket || !socket.user || isShuttingDown) return;

  const settings = await getSettingsRow();
  const baseDelay = Math.max(2000, Number(settings?.message_delay_ms || 3000));

  const res = await dbClient.execute(
    "SELECT * FROM whatsapp_logs WHERE status = 'Antrean' AND (execution_id IS NULL OR execution_id NOT LIKE 'scheduled:%') ORDER BY created_at ASC LIMIT 10"
  );

  for (const row of res.rows) {
    if (isShuttingDown || !socket || !socket.user) break;
    await deliverLogMessage(row);
    const jitter = Math.floor(Math.random() * 1400) - 400; // -400ms .. +1000ms
    await sleep(Math.max(2000, baseDelay + jitter));
  }
}

async function startVercelQueuePolling() {
  if (
    !process.env.VERCEL_QUEUE_TOKEN &&
    !process.env.VERCEL_OIDC_TOKEN &&
    !process.env.VERCEL_OIDC_TOKEN_FILE
  ) {
    logger.info("Mode fallback database polling aktif (tanpa token Vercel Queue lokal)");
    return;
  }

  try {
    const { PollingQueueClient } = await import("@vercel/queue");
    const region = process.env.VERCEL_REGION || "sin1";
    const queueClient = new PollingQueueClient({ region });

    logger.info({ topic: TOPIC_NAME, region }, "Memulai PollingQueueClient Vercel Queue");

    while (!isShuttingDown) {
      try {
        const result = await queueClient.receive(
          TOPIC_NAME,
          CONSUMER_GROUP,
          async (message) => {
            const payload = message?.body || message || {};
            const ids = Array.isArray(payload.logIds)
              ? payload.logIds.map(String)
              : payload.logId
                ? [String(payload.logId)]
                : [];
            if (ids.length === 0) return;

            const settings = await getSettingsRow();
            const baseDelay = Math.max(
              2000,
              Number(settings?.message_delay_ms || 3000)
            );

            for (const logId of ids) {
              if (isShuttingDown || !socket || !socket.user) break;
              const res = await dbClient.execute({
                sql: "SELECT * FROM whatsapp_logs WHERE id = ? AND status = 'Antrean' LIMIT 1",
                args: [logId],
              });
              if (res.rows.length > 0) {
                await deliverLogMessage(res.rows[0]);
                const jitter = Math.floor(Math.random() * 1000);
                await sleep(baseDelay + jitter);
              }
            }
          }
        );

        if (!result?.ok) {
          await sleep(2500);
        }
      } catch (err) {
        logger.warn({ err }, "Polling Vercel Queue terganggu, mencoba ulang dalam 5 detik");
        await sleep(5000);
      }
    }
  } catch (err) {
    logger.warn({ err }, "PollingQueueClient tidak tersedia, menggunakan fallback DB polling");
  }
}

async function heartbeatTick() {
  if (isShuttingDown) return;
  try {
    const row = await getSessionStatusRow();
    if (!row) return;

    const now = new Date().toISOString();
    await dbClient.execute({
      sql: "UPDATE whatsapp_session_status SET last_heartbeat_at = ? WHERE id = 'default'",
      args: [now],
    });

    const requestedAction = String(row.requested_action || "NONE");
    if (requestedAction !== "NONE") {
      await dbClient.execute({
        sql: "UPDATE whatsapp_session_status SET requested_action = 'NONE' WHERE id = 'default'",
        args: [],
      });

      if (requestedAction === "CONNECT_QR") {
        await connectWhatsApp({ mode: "QR" });
      } else if (requestedAction === "CONNECT_PAIRING") {
        await connectWhatsApp({
          mode: "PAIRING",
          phone: row.requested_phone ? String(row.requested_phone) : null,
        });
      } else if (requestedAction === "DISCONNECT") {
        await disconnectSocket(true);
      }
    }
  } catch (err) {
    logger.error({ err }, "Kesalahan pada heartbeat worker");
  }
}

async function main() {
  logger.info("SIMESA WhatsApp Bot Worker dimulai...");

  // Auto-connect jika kredensial sudah tersimpan sebelumnya di Turso
  const existingCreds = await dbClient.execute(
    "SELECT key FROM whatsapp_auth_state WHERE key = 'creds' LIMIT 1"
  );
  if (existingCreds.rows.length > 0) {
    logger.info("Kredensial sesi ditemukan di Turso, menyambungkan otomatis...");
    await connectWhatsApp({ mode: "QR" });
  } else {
    await updateSessionStatus({
      last_heartbeat_at: new Date().toISOString(),
    }).catch(() => {});
  }

  const heartbeatInterval = setInterval(() => {
    heartbeatTick().catch(() => {});
  }, 8000);

  const dbPollInterval = setInterval(() => {
    processPendingDbLogs().catch((err) => {
      logger.error({ err }, "Gagal memproses antrean database");
    });
  }, 5000);

  startVercelQueuePolling().catch((err) => {
    logger.error({ err }, "Queue poller berhenti");
  });

  const gracefulShutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info({ signal }, "Menerima sinyal berhenti, menutup koneksi dengan aman...");
    clearInterval(heartbeatInterval);
    clearInterval(dbPollInterval);
    if (activeReconnectTimer) clearTimeout(activeReconnectTimer);
    if (socket) {
      try {
        socket.end(undefined);
      } catch {
        // ignore
      }
    }
    process.exit(0);
  };

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

main().catch((err) => {
  logger.error({ err }, "Fatal error pada WhatsApp Bot Worker");
  process.exit(1);
});
