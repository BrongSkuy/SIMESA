import "dotenv/config";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { createClient } from "@libsql/client";
import NodeCache from "@cacheable/node-cache";
import pino from "pino";
import makeWASocket, {
  Browsers,
  BufferJSON,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  proto,
} from "@whiskeysockets/baileys";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });

const TOPIC_NAME = "whatsapp-attendance-dispatch";
const CONSUMER_GROUP = "whatsapp-bot-daemon";
const PREFIX = "v1";
const ALGORITHM = "aes-256-gcm";
const FALLBACK_DEV_SECRET = "simesa-local-dev-whatsapp-auth-secret-32";
const DEFAULT_SCHOOL_NAME = "SMK Penerbangan Dirghantara";
const BULAN_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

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
let isProcessingDbLogs = false;
let isRunningDailyScheduler = false;
let isHeartbeatRunning = false;
let currentMode = "QR"; // "QR" | "PAIRING"
let pendingPairingPhone = null;
let pairingCodeRequested = false;
let activeReconnectTimer = null;
let reconnectAttempts = 0;
let lastDailyScheduleKey = "";
const inFlightLogIds = new Set();
let sendChain = Promise.resolve();

function runSerializedSend(fn) {
  const next = sendChain.then(fn, fn);
  sendChain = next.catch(() => {});
  return next;
}

// Cache retry & pesan terkirim untuk menjawab Signal retry receipt WhatsApp
// (mencegah status "Menunggu pesan ini. Tindakan ini mungkin membutuhkan waktu beberapa saat.")
const msgRetryCounterCache = new NodeCache({ stdTTL: 3600, useClones: false });
const sentMessageCache = new Map();
const MAX_SENT_MESSAGE_CACHE = 500;

function rememberSentMessage(messageId, messagePayload) {
  if (!messageId || !messagePayload) return;
  sentMessageCache.set(messageId, messagePayload);
  if (sentMessageCache.size > MAX_SENT_MESSAGE_CACHE) {
    const oldestKey = sentMessageCache.keys().next().value;
    if (oldestKey) sentMessageCache.delete(oldestKey);
  }
}

async function loadMessageForRetry(key) {
  const messageId = String(key?.id || "").trim();
  if (!messageId) return undefined;

  const cached = sentMessageCache.get(messageId);
  if (cached) return cached;

  try {
    const res = await dbClient.execute({
      sql: "SELECT pesan FROM whatsapp_logs WHERE provider_response LIKE ? ORDER BY created_at DESC LIMIT 1",
      args: [`%(${messageId})%`],
    });
    if (res.rows.length > 0 && res.rows[0].pesan) {
      const fallbackMsg = { conversation: String(res.rows[0].pesan) };
      rememberSentMessage(messageId, fallbackMsg);
      return fallbackMsg;
    }
  } catch (err) {
    logger.warn({ err, messageId }, "Gagal memuat pesan untuk retry receipt");
  }
  return undefined;
}

function deriveKey() {
  const configured = process.env.BETTER_AUTH_SECRET;
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error(
      "BETTER_AUTH_SECRET wajib dikonfigurasi pada lingkungan produksi"
    );
  }
  const secret = configured || FALLBACK_DEV_SECRET;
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
  const trimmed = String(raw || "").trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return "";
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    digits = `62${digits.slice(1)}`;
  } else if (
    digits.startsWith("8") &&
    digits.length >= 9 &&
    digits.length <= 13
  ) {
    digits = `62${digits}`;
  }
  if (!digits.startsWith("62")) return "";
  if (digits.length < 10 || digits.length > 15) return "";
  return digits;
}

function parseTimeToMinutes(hhmm) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function getNowWibParts(now = new Date(), tz = "Asia/Jakarta") {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz || "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour") === "24" ? "00" : get("hour");
  const minute = get("minute");
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const tanggal = `${year}-${month}-${day}`;
  const timeHHMM = `${hour}:${minute}`;
  return {
    tanggal,
    timeHHMM,
    dayOfWeek: weekdayMap[get("weekday")] ?? 1,
    stamp: `${tanggal}T${timeHHMM}`,
    minutes: Number(hour) * 60 + Number(minute),
  };
}

function isWithinQuietHours(currentHHMM, quietStart, quietEnd) {
  const cur = parseTimeToMinutes(currentHHMM);
  const start = parseTimeToMinutes(quietStart);
  const end = parseTimeToMinutes(quietEnd);
  if (cur === null || start === null || end === null || start === end) {
    return false;
  }
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

function formatTanggalIndonesia(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || "").trim());
  if (!match) return isoDate || "-";
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  return `${Number(match[3])} ${BULAN_ID[monthIdx]} ${Number(match[1])}`;
}

function renderTemplate(template, variables) {
  return String(template || "").replace(
    /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
    (full, key) => {
      const val = variables[key];
      return val !== undefined && val !== null && String(val).trim() !== ""
        ? String(val)
        : full;
    }
  );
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
              if (value === null || value === undefined) return;
              if (type === "app-state-sync-key" && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value;
            })
          );
          return data;
        },
        set: async (data) => {
          const statements = [];
          const now = new Date().toISOString();
          for (const category of Object.keys(data)) {
            const bucket = data[category];
            if (!bucket) continue;
            for (const id of Object.keys(bucket)) {
              const value = bucket[id];
              const key = `${category}-${id}`;
              if (value === null || value === undefined) {
                statements.push({
                  sql: "DELETE FROM whatsapp_auth_state WHERE key = ?",
                  args: [key],
                });
              } else {
                const json = JSON.stringify(value, BufferJSON.replacer);
                const encrypted = encryptAuthPayload(json);
                statements.push({
                  sql: `INSERT INTO whatsapp_auth_state (key, value, updated_at)
                        VALUES (?, ?, ?)
                        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
                  args: [key, encrypted, now],
                });
              }
            }
          }
          if (statements.length > 0) {
            await dbClient.batch(statements, "write");
          }
        },
        clear: async () => {
          await dbClient.execute(
            "DELETE FROM whatsapp_auth_state WHERE key != 'creds'"
          );
        },
      },
    },
    saveCreds: () => writeData("creds", creds),
  };
}

function detachAndEndSocket(targetSock) {
  if (!targetSock) return;
  try {
    targetSock.ev?.removeAllListeners?.("creds.update");
    targetSock.ev?.removeAllListeners?.("connection.update");
  } catch {
    // ignore listener cleanup errors
  }
  try {
    targetSock.end(undefined);
  } catch {
    // ignore close errors
  }
}

async function disconnectSocket(clearAuth = false) {
  if (activeReconnectTimer) {
    clearTimeout(activeReconnectTimer);
    activeReconnectTimer = null;
  }
  reconnectAttempts = 0;
  pairingCodeRequested = false;
  const oldSocket = socket;
  socket = null;
  if (oldSocket) {
    try {
      oldSocket.ev?.removeAllListeners?.("creds.update");
      oldSocket.ev?.removeAllListeners?.("connection.update");
      if (clearAuth) {
        await oldSocket.logout().catch(() => {});
      }
      oldSocket.end(undefined);
    } catch {
      // ignore close errors
    }
  }
  if (clearAuth) {
    await clearTursoAuthState();
    sentMessageCache.clear();
    msgRetryCounterCache.flushAll();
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
  if (activeReconnectTimer) {
    clearTimeout(activeReconnectTimer);
    activeReconnectTimer = null;
  }
  currentMode = mode;
  pendingPairingPhone = phone ? normalizePhone(phone) : null;
  pairingCodeRequested = false;

  try {
    if (socket) {
      const oldSocket = socket;
      socket = null;
      detachAndEndSocket(oldSocket);
    }

    await updateSessionStatus({
      status: "CONNECTING",
      qr_code_data: null,
      pairing_code: null,
      last_error: null,
    });

    const { state, saveCreds } = await useTursoAuthState();
    let version;
    try {
      const waWebRes = await fetchLatestWaWebVersion({});
      version = waWebRes?.version;
    } catch {
      // fallback ke versi bawaan Baileys
    }
    if (!version) {
      const baileysRes = await fetchLatestBaileysVersion();
      version = baileysRes.version;
    }

    const sock = makeWASocket({
      version,
      logger: pino({ level: "silent" }),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" })),
      },
      browser: Browsers.ubuntu("Chrome"),
      countryCode: "ID",
      msgRetryCounterCache,
      enableAutoSessionRecreation: true,
      enableRecentMessageCache: true,
      getMessage: loadMessageForRetry,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    socket = sock;

    sock.ev.on("creds.update", async () => {
      try {
        await saveCreds();
      } catch (err) {
        logger.error({ err }, "Gagal menyimpan pembaruan kredensial WhatsApp");
      }
    });

    sock.ev.on("connection.update", async (update) => {
      if (sock !== socket || isShuttingDown) return;
      try {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          if (
            currentMode === "PAIRING" &&
            pendingPairingPhone &&
            !sock.authState.creds.registered
          ) {
            if (!pairingCodeRequested) {
              pairingCodeRequested = true;
              try {
                const code = await sock.requestPairingCode(pendingPairingPhone);
                await updateSessionStatus({
                  status: "PAIRING_CODE_READY",
                  pairing_code: code,
                  qr_code_data: null,
                  last_error: null,
                });
                logger.info({ phone: pendingPairingPhone }, "Kode tautan siap");
              } catch (err) {
                pairingCodeRequested = false;
                logger.error({ err }, "Gagal membuat kode tautan");
                await updateSessionStatus({
                  status: "ERROR",
                  last_error:
                    err instanceof Error
                      ? err.message
                      : "Gagal membuat kode tautan",
                });
              }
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
          pairingCodeRequested = false;
          reconnectAttempts = 0;
          const jid = sock.user?.id || "";
          const connectedPhone = normalizePhone(
            jid.split(":")[0].split("@")[0]
          );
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
          const isLoggedOut = statusCode === DisconnectReason.loggedOut;
          const isReplaced = statusCode === DisconnectReason.connectionReplaced;
          const shouldReconnect =
            !isShuttingDown && !isLoggedOut && !isReplaced;

          logger.warn(
            { statusCode, shouldReconnect },
            "Koneksi WhatsApp terputus"
          );

          if (isLoggedOut) {
            reconnectAttempts = 0;
            await clearTursoAuthState();
            sentMessageCache.clear();
            msgRetryCounterCache.flushAll();
            await updateSessionStatus({
              status: "DISCONNECTED",
              qr_code_data: null,
              pairing_code: null,
              connected_phone: null,
              last_error:
                "Sesi perangkat dikeluarkan dari WhatsApp. Silakan tautkan ulang.",
            });
            socket = null;
          } else if (isReplaced) {
            reconnectAttempts = 0;
            await updateSessionStatus({
              status: "DISCONNECTED",
              qr_code_data: null,
              pairing_code: null,
              connected_phone: null,
              last_error:
                "Koneksi digantikan oleh sesi lain. Tautkan ulang jika diperlukan.",
            });
            socket = null;
          } else if (shouldReconnect) {
            reconnectAttempts++;
            const delayMs = Math.min(
              60_000,
              4_000 * Math.pow(2, Math.min(reconnectAttempts - 1, 4))
            );
            await updateSessionStatus({
              status: "CONNECTING",
              last_error: "Menyambungkan ulang ke WhatsApp...",
            });
            if (activeReconnectTimer) {
              clearTimeout(activeReconnectTimer);
            }
            activeReconnectTimer = setTimeout(() => {
              activeReconnectTimer = null;
              connectWhatsApp({ mode: "QR" }).catch((err) => {
                logger.error({ err }, "Gagal reconnect");
              });
            }, delayMs);
          }
        }
      } catch (err) {
        logger.error({ err }, "Kesalahan saat memproses pembaruan koneksi WhatsApp");
      }
    });
  } catch (err) {
    logger.error({ err }, "Gagal memulai koneksi WhatsApp");
    await updateSessionStatus({
      status: "ERROR",
      last_error:
        err instanceof Error
          ? err.message
          : "Gagal memulai koneksi WhatsApp",
    }).catch(() => {});
  } finally {
    isConnecting = false;
  }
}

async function deliverLogMessage(logRow) {
  const logId = String(logRow.id);
  if (inFlightLogIds.has(logId)) return false;
  inFlightLogIds.add(logId);

  let currentRetryCount = Number(logRow.retry_count || 0);
  let messageSentToWa = false;

  try {
    // Re-verifikasi status terkini di DB untuk mencegah pengiriman ganda
    const freshRes = await dbClient.execute({
      sql: "SELECT * FROM whatsapp_logs WHERE id = ? AND status = 'Antrean' LIMIT 1",
      args: [logId],
    });
    if (freshRes.rows.length === 0) return false;
    const row = freshRes.rows[0];
    currentRetryCount = Number(row.retry_count || 0);

    const recipientPhone = normalizePhone(row.recipient_phone);
    const pesan = String(row.pesan || "");

    if (!recipientPhone) {
      await dbClient.execute({
        sql: "UPDATE whatsapp_logs SET status = 'Gagal', provider_response = ? WHERE id = ?",
        args: ["Nomor penerima tidak valid", logId],
      });
      return false;
    }

    if (!socket || !socket.user) {
      // Tetap biarkan di status Antrean agar terkirim saat perangkat terhubung
      return false;
    }

    let jid = `${recipientPhone}@s.whatsapp.net`;
    try {
      const lookup = await socket.onWhatsApp(recipientPhone);
      if (Array.isArray(lookup) && lookup.length > 0) {
        if (lookup[0]?.exists === false) {
          await dbClient.execute({
            sql: "UPDATE whatsapp_logs SET status = 'Gagal', provider_response = ? WHERE id = ?",
            args: ["Nomor penerima tidak terdaftar di WhatsApp", logId],
          });
          return false;
        }
        if (lookup[0]?.exists && lookup[0]?.jid) {
          jid = lookup[0].jid;
        }
      }
    } catch (lookupErr) {
      logger.warn(
        { err: lookupErr, recipientPhone },
        "Gagal memverifikasi JID penerima, lanjut memakai format default"
      );
    }

    const result = await socket.sendMessage(jid, { text: pesan });
    messageSentToWa = true;
    const messageId = result?.key?.id || "ok";
    if (result?.key?.id) {
      rememberSentMessage(
        result.key.id,
        result.message || { conversation: pesan }
      );
    }
    const now = new Date().toISOString();
    try {
      await dbClient.execute({
        sql: "UPDATE whatsapp_logs SET status = 'Terkirim', provider_response = ?, sent_at = ? WHERE id = ?",
        args: [`Terkirim melalui perangkat sekolah (${messageId})`, now, logId],
      });
    } catch (dbErr) {
      logger.warn(
        { err: dbErr, logId },
        "Gagal mencatat status Terkirim pertama, mencoba ulang sekali"
      );
      await sleep(500);
      await dbClient.execute({
        sql: "UPDATE whatsapp_logs SET status = 'Terkirim', provider_response = ?, sent_at = ? WHERE id = ?",
        args: [`Terkirim melalui perangkat sekolah (${messageId})`, now, logId],
      });
    }
    logger.info({ logId, recipientPhone }, "Pesan WhatsApp terkirim");
    return true;
  } catch (err) {
    if (messageSentToWa) {
      logger.error(
        { err, logId },
        "Pesan sudah terkirim ke WhatsApp namun pembaruan DB gagal"
      );
      return true;
    }
    const errMsg = err instanceof Error ? err.message : "Gagal mengirim pesan";
    const nextRetry = currentRetryCount + 1;
    const settings = await getSettingsRow().catch(() => null);
    const retryLimit = Number(settings?.retry_limit || 3);
    const nextStatus = nextRetry >= retryLimit ? "Gagal" : "Antrean";
    await dbClient
      .execute({
        sql: "UPDATE whatsapp_logs SET status = ?, retry_count = ?, provider_response = ? WHERE id = ?",
        args: [nextStatus, nextRetry, errMsg, logId],
      })
      .catch(() => {});
    logger.error({ err, logId }, "Gagal mengirim pesan WhatsApp");
    return false;
  } finally {
    inFlightLogIds.delete(logId);
  }
}

async function releaseDueScheduledLogs(settings) {
  const nowWib = getNowWibParts(new Date(), settings?.timezone || "Asia/Jakarta");
  const scheduledRes = await dbClient.execute(
    "SELECT id, execution_id FROM whatsapp_logs WHERE status = 'Antrean' AND execution_id LIKE 'scheduled:%' LIMIT 50"
  );

  for (const row of scheduledRes.rows) {
    const execId = String(row.execution_id || "");
    const targetStamp = execId.slice("scheduled:".length).slice(0, 16);
    if (!targetStamp || targetStamp.length < 16) continue;
    if (nowWib.stamp >= targetStamp) {
      const isSimulation = String(settings?.provider_mode || "") === "SIMULATION";
      const nowIso = new Date().toISOString();
      await dbClient.execute({
        sql: `UPDATE whatsapp_logs
              SET status = ?, execution_id = ?, provider_response = ?, sent_at = ?
              WHERE id = ? AND status = 'Antrean'`,
        args: [
          isSimulation ? "Simulasi" : "Antrean",
          `ready-${Date.now()}`,
          isSimulation
            ? "Jadwal tercapai dan tercatat dalam mode simulasi aman"
            : "Waktu jadwal tercapai, siap dikirim oleh layanan WhatsApp",
          isSimulation ? nowIso : null,
          String(row.id),
        ],
      });
    }
  }
}

async function processPendingDbLogs() {
  if (isProcessingDbLogs || isShuttingDown) return;
  isProcessingDbLogs = true;

  try {
    const settings = await getSettingsRow();
    // Lepaskan log terjadwal (siaran 1 kali atau tunda jam tenang) yang waktunya sudah tiba
    await releaseDueScheduledLogs(settings);

    if (!socket || !socket.user) return;

    const baseDelay = Math.max(2000, Number(settings?.message_delay_ms || 3000));
    const nowWib = getNowWibParts(
      new Date(),
      settings?.timezone || "Asia/Jakarta"
    );
    const inQuietHours = isWithinQuietHours(
      nowWib.timeHHMM,
      settings?.quiet_hours_start || "20:00",
      settings?.quiet_hours_end || "06:00"
    );

    // Saat jam tenang, filter langsung di SQL agar Uji Kirim tidak tertimbun antrean lain
    const pollSql = inQuietHours
      ? "SELECT * FROM whatsapp_logs WHERE status = 'Antrean' AND kategori = 'Uji Kirim' AND (execution_id IS NULL OR execution_id NOT LIKE 'scheduled:%') ORDER BY created_at ASC LIMIT 10"
      : "SELECT * FROM whatsapp_logs WHERE status = 'Antrean' AND (execution_id IS NULL OR execution_id NOT LIKE 'scheduled:%') ORDER BY created_at ASC LIMIT 10";
    const res = await dbClient.execute(pollSql);

    for (const row of res.rows) {
      if (isShuttingDown || !socket || !socket.user) break;
      await runSerializedSend(async () => {
        if (isShuttingDown || !socket || !socket.user) return;
        const sent = await deliverLogMessage(row);
        if (sent) {
          const jitter = Math.floor(Math.random() * 1400) - 400; // -400ms .. +1000ms
          await sleep(Math.max(2000, baseDelay + jitter));
        }
      });
    }
  } finally {
    isProcessingDbLogs = false;
  }
}

/**
 * Penjadwalan harian otomatis mandiri di dalam Daemon (menjamin pengiriman tetap berjalan
 * tepat jam WIB meskipun sinkronisasi Vercel Schedules belum aktif, tetap 100% idempoten
 * melalui attendance_key).
 */
async function runScheduledDailyCheck() {
  if (isRunningDailyScheduler || isShuttingDown) return;
  isRunningDailyScheduler = true;

  try {
    const settings = await getSettingsRow();
    if (!settings) return;
    if (!Number(settings.auto_schedule_enabled)) return;

    const triggerMode = String(settings.trigger_mode || "HYBRID");
    if (triggerMode !== "SCHEDULED_DAILY" && triggerMode !== "HYBRID") return;

    const tz = String(settings.timezone || "Asia/Jakarta");
    const nowWib = getNowWibParts(new Date(), tz);
    const scheduledTime = String(settings.scheduled_time || "09:30");
    const targetMinutes = parseTimeToMinutes(scheduledTime);
    if (targetMinutes === null) return;

    let scheduledDays = [1, 2, 3, 4, 5];
    try {
      const parsed = JSON.parse(String(settings.scheduled_days || "[1,2,3,4,5]"));
      if (Array.isArray(parsed) && parsed.length > 0) {
        scheduledDays = parsed.map(Number);
      }
    } catch {
      // keep default
    }

    if (!scheduledDays.includes(nowWib.dayOfWeek)) return;

    // Jalankan pada jendela 0 hingga 30 menit setelah jam jadwal WIB
    const diffMinutes = nowWib.minutes - targetMinutes;
    if (diffMinutes < 0 || diffMinutes > 30) return;

    const isSimulation = String(settings.provider_mode || "") === "SIMULATION";
    const runKey = `${nowWib.tanggal}|${scheduledTime}|${settings.provider_mode || "SIMULATION"}`;
    if (lastDailyScheduleKey === runKey) return;

    let notifyStatuses = ["Alfa"];
    try {
      const parsed = JSON.parse(String(settings.notify_statuses || '["Alfa"]'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        notifyStatuses = parsed.map(String);
      }
    } catch {
      // keep default
    }

    const ayRes = await dbClient.execute(
      "SELECT tahun_ajaran, semester FROM academic_years WHERE is_active = 1 LIMIT 1"
    );
    const periode = ayRes.rows.length
      ? `${ayRes.rows[0].tahun_ajaran}-${ayRes.rows[0].semester}`
      : "2025/2026-Genap";

    const attRes = await dbClient.execute({
      sql: "SELECT student_id, mapel, status FROM attendance WHERE tanggal = ? AND periode = ?",
      args: [nowWib.tanggal, periode],
    });

    const matching = attRes.rows.filter((r) =>
      notifyStatuses.includes(String(r.status))
    );
    if (matching.length === 0) {
      return;
    }

    const byStudent = new Map();
    for (const row of matching) {
      const sid = String(row.student_id);
      const rawMapel = String(row.mapel || "").trim();
      const mapelLabel =
        !rawMapel || rawMapel === "Umum"
          ? "Absen Pagi (Wali Kelas)"
          : rawMapel;
      const list = byStudent.get(sid) || [];
      list.push({
        mapel: mapelLabel,
        status: String(row.status),
      });
      byStudent.set(sid, list);
    }

    const tplRes = await dbClient.execute({
      sql: "SELECT kode, isi_template FROM whatsapp_templates WHERE kode = ? OR kode = 'PRESENSI_HARIAN' LIMIT 2",
      args: [String(settings.active_template_kode || "PRESENSI_HARIAN")],
    });
    const activeTpl =
      tplRes.rows.find(
        (t) => String(t.kode) === String(settings.active_template_kode)
      ) || tplRes.rows[0];
    if (!activeTpl) return;

    const tanggalLabel = formatTanggalIndonesia(nowWib.tanggal);
    const nowIso = new Date().toISOString();
    let createdCount = 0;

    for (const [studentId, sessions] of byStudent.entries()) {
      const stuRes = await dbClient.execute({
        sql: "SELECT id, nis, nama_lengkap, kelas, nama_ortu, no_wa_ortu, wa_opt_in FROM students WHERE id = ? AND status = 'aktif' LIMIT 1",
        args: [studentId],
      });
      if (!stuRes.rows.length) continue;
      const siswa = stuRes.rows[0];
      if (!Number(siswa.wa_opt_in)) continue;

      const phone = normalizePhone(siswa.no_wa_ortu);
      if (!phone || phone.length < 10) continue;

      const attendanceKey = `${studentId}|${nowWib.tanggal}|HARIAN|SCHEDULED_DAILY`;
      const dupSql = isSimulation
        ? "SELECT id FROM whatsapp_logs WHERE attendance_key = ? AND status IN ('Terkirim', 'Simulasi', 'Antrean') LIMIT 1"
        : "SELECT id FROM whatsapp_logs WHERE attendance_key = ? AND status IN ('Terkirim', 'Antrean') LIMIT 1";
      const dupRes = await dbClient.execute({
        sql: dupSql,
        args: [attendanceKey],
      });
      if (dupRes.rows.length > 0) continue;

      const primaryStatus = sessions.some((s) => s.status === "Alfa")
        ? "Alfa"
        : sessions[0]?.status || "Hadir";
      const ringkasanMapel = sessions
        .map((s) => `${s.mapel} (${s.status})`)
        .join(", ");

      const recipientName = siswa.nama_ortu
        ? String(siswa.nama_ortu)
        : `Orang Tua ${siswa.nama_lengkap}`;

      const pesan = renderTemplate(String(activeTpl.isi_template), {
        nama_ortu: recipientName,
        nama_siswa: String(siswa.nama_lengkap),
        nis: String(siswa.nis),
        kelas: String(siswa.kelas),
        status_kehadiran: primaryStatus,
        tanggal: tanggalLabel,
        jam_kirim: `${scheduledTime} WIB`,
        mapel: sessions[0]?.mapel || "Absen Pagi (Wali Kelas)",
        ringkasan_mapel: ringkasanMapel,
        nama_sekolah: DEFAULT_SCHOOL_NAME,
        nama_pengirim: String(settings.sender_name || DEFAULT_SCHOOL_NAME),
      });

      await dbClient.execute({
        sql: `INSERT INTO whatsapp_logs (
          id, student_id, sender_phone, recipient_name, recipient_phone,
          kategori, trigger_mode, execution_id, template_kode, pesan,
          attendance_key, status, provider_response, retry_count, created_at, sent_at
        ) VALUES (?, ?, ?, ?, ?, 'Notifikasi Terjadwal', 'SCHEDULED_DAILY', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        args: [
          randomUUID(),
          studentId,
          String(settings.sender_phone || "6285882689121"),
          recipientName,
          phone,
          `daemon-daily-${nowWib.tanggal}`,
          String(activeTpl.kode),
          pesan,
          attendanceKey,
          isSimulation ? "Simulasi" : "Antrean",
          isSimulation
            ? "Jadwal harian otomatis tercatat dalam mode simulasi aman"
            : "Jadwal harian otomatis masuk antrean pengiriman",
          nowIso,
          isSimulation ? nowIso : null,
        ],
      });
      createdCount++;
    }

    if (createdCount > 0) {
      lastDailyScheduleKey = runKey;
      logger.info(
        { tanggal: nowWib.tanggal, scheduledTime, createdCount },
        "Jadwal harian otomatis WhatsApp diproses oleh layanan latar belakang"
      );
      if (!isSimulation) {
        // Langsung kirim detik itu juga tanpa menunggu siklus polling berikutnya
        void processPendingDbLogs().catch((err) => {
          logger.error({ err }, "Gagal memicu pengiriman instan setelah jadwal harian");
        });
      }
    }
  } catch (err) {
    logger.error({ err }, "Gagal mengecek jadwal harian otomatis WhatsApp");
  } finally {
    isRunningDailyScheduler = false;
  }
}

async function startVercelQueuePolling() {
  if (
    !process.env.VERCEL_QUEUE_TOKEN &&
    !process.env.VERCEL_OIDC_TOKEN &&
    !process.env.VERCEL_OIDC_TOKEN_FILE
  ) {
    logger.info(
      "Mode fallback database polling aktif (tanpa token Vercel Queue lokal)"
    );
    return;
  }

  try {
    const { PollingQueueClient } = await import("@vercel/queue");
    const region =
      process.env.VERCEL_QUEUE_REGION || process.env.VERCEL_REGION || "sin1";
    const queueClient = new PollingQueueClient({ region });

    logger.info(
      { topic: TOPIC_NAME, region },
      "Memulai PollingQueueClient Vercel Queue"
    );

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
            const nowWib = getNowWibParts(
              new Date(),
              settings?.timezone || "Asia/Jakarta"
            );
            const inQuietHours = isWithinQuietHours(
              nowWib.timeHHMM,
              settings?.quiet_hours_start || "20:00",
              settings?.quiet_hours_end || "06:00"
            );

            for (const logId of ids) {
              if (isShuttingDown || !socket || !socket.user) break;
              await runSerializedSend(async () => {
                if (isShuttingDown || !socket || !socket.user) return;
                const res = await dbClient.execute({
                  sql: "SELECT * FROM whatsapp_logs WHERE id = ? AND status = 'Antrean' AND (execution_id IS NULL OR execution_id NOT LIKE 'scheduled:%') LIMIT 1",
                  args: [logId],
                });
                if (res.rows.length > 0) {
                  const row = res.rows[0];
                  if (inQuietHours && String(row.kategori || "") !== "Uji Kirim") {
                    return;
                  }
                  const sent = await deliverLogMessage(row);
                  if (sent) {
                    const jitter = Math.floor(Math.random() * 1000);
                    await sleep(baseDelay + jitter);
                  }
                }
              });
            }
          }
        );

        if (!result?.ok) {
          await sleep(2500);
        }
      } catch (err) {
        logger.warn(
          { err },
          "Polling Vercel Queue terganggu, mencoba ulang dalam 5 detik"
        );
        await sleep(5000);
      }
    }
  } catch (err) {
    logger.warn(
      { err },
      "PollingQueueClient tidak tersedia, menggunakan fallback DB polling"
    );
  }
}

async function heartbeatTick() {
  if (isShuttingDown || isHeartbeatRunning) return;
  isHeartbeatRunning = true;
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
      // Jangan konsumsi perintah koneksi jika proses koneksi sedang berjalan; tunggu tick berikutnya
      if (
        (requestedAction === "CONNECT_QR" ||
          requestedAction === "CONNECT_PAIRING") &&
        isConnecting
      ) {
        return;
      }

      const claimRes = await dbClient.execute({
        sql: "UPDATE whatsapp_session_status SET requested_action = 'NONE' WHERE id = 'default' AND requested_action = ?",
        args: [requestedAction],
      });
      if ((claimRes.rowsAffected ?? 0) === 0) {
        return;
      }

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
  } finally {
    isHeartbeatRunning = false;
  }
}

process.on("unhandledRejection", (reason) => {
  logger.error(
    { err: reason },
    "Unhandled promise rejection di WhatsApp Bot Worker"
  );
});

process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception di WhatsApp Bot Worker");
});

async function main() {
  logger.info("SIMESA WhatsApp Bot Worker dimulai...");

  // Auto-connect jika kredensial sudah tersimpan sebelumnya di Turso
  const existingCreds = await dbClient.execute(
    "SELECT key FROM whatsapp_auth_state WHERE key = 'creds' LIMIT 1"
  );
  if (existingCreds.rows.length > 0) {
    logger.info(
      "Kredensial sesi ditemukan di Turso, menyambungkan otomatis..."
    );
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
  }, 3000);

  const dailyScheduleInterval = setInterval(() => {
    runScheduledDailyCheck().catch((err) => {
      logger.error({ err }, "Gagal menjalankan pengecekan jadwal harian");
    });
  }, 5000);

  // Jalankan pengecekan awal segera saat worker siap
  runScheduledDailyCheck().catch(() => {});

  startVercelQueuePolling().catch((err) => {
    logger.error({ err }, "Queue poller berhenti");
  });

  const gracefulShutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info(
      { signal },
      "Menerima sinyal berhenti, menutup koneksi dengan aman..."
    );
    clearInterval(heartbeatInterval);
    clearInterval(dbPollInterval);
    clearInterval(dailyScheduleInterval);
    if (activeReconnectTimer) {
      clearTimeout(activeReconnectTimer);
      activeReconnectTimer = null;
    }

    // Tunggu pesan yang sedang aktif terkirim agar status DB sempat tersimpan
    let waited = 0;
    while (inFlightLogIds.size > 0 && waited < 5000) {
      await sleep(150);
      waited += 150;
    }

    if (socket) {
      const currentSocket = socket;
      socket = null;
      detachAndEndSocket(currentSocket);
    }

    try {
      dbClient.close?.();
    } catch {
      // ignore db close errors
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
