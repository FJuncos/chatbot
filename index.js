const express = require("express");
const fs = require("fs");
const path = require("path");
const qrcode = require("qrcode-terminal");
const { Client, LocalAuth } = require("whatsapp-web.js");

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 3010);
const API_TOKEN = process.env.WHATSAPP_BOT_TOKEN || "cambia-este-token";

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

let ready = false;

const ignoredContacts = new Set([
  "5212464944932",
  "522464944932",
  "5212461955707",
  "522461955707",
  "5212461386853",
  "522461386853",
  //"5212462430979",
  //"522462430979",
]);

const ignoredLast10Digits = new Set([
  "2464944932",
  "2461955707",
  "2461386853",
  //"2462430979",
]);

const sentRepliesPath = path.join(__dirname, "sent-replies.json");
const sentReplies = loadSentReplies();

function loadSentReplies() {
  try {
    return JSON.parse(fs.readFileSync(sentRepliesPath, "utf8"));
  } catch {
    return {};
  }
}

function saveSentReplies() {
  fs.writeFileSync(sentRepliesPath, JSON.stringify(sentReplies, null, 2));
}

function todayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function contactDigits(contactId) {
  return String(contactId || "").split("@")[0].replace(/\D/g, "");
}

function last10Digits(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.slice(-10);
}

async function contactCandidates(message) {
  const candidates = [];

  try {
    const contact = await message.getContact();
    candidates.push(
      contact?.number,
      contact?.id?.user,
      contact?.id?._serialized
    );
  } catch {
    // Fallback to the ids already in the message.
  }

  candidates.push(message.from, message.author, message.to);

  return candidates.filter(Boolean);
}

async function isIgnoredMessage(message) {
  const candidates = await contactCandidates(message);

  return candidates.some((value) => {
    const digits = contactDigits(value);
    return (
      ignoredContacts.has(digits) ||
      ignoredLast10Digits.has(last10Digits(digits))
    );
  });
}

async function replyKeyForMessage(message) {
  const candidates = await contactCandidates(message);

  for (const value of candidates) {
    const key = last10Digits(value);
    if (key) return key;
  }

  return message.from;
}

client.on("qr", (qr) => {
  console.log("Escanea este QR con WhatsApp:");
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  ready = true;
  console.log("WhatsApp conectado.");
});

client.on("message", async (message) => {
  try {
    if (message.fromMe) return;
    if (message.from.endsWith("@g.us")) return;
    if (message.from === "status@broadcast") return;
    if (message.from.includes("@newsletter")) return;
    if (message.type !== "chat") return;
    if (await isIgnoredMessage(message)) return;

    const replyKey = await replyKeyForMessage(message);
    if (sentReplies[replyKey] === todayKey()) return;

    await client.sendMessage(
      message.from,
      "Hola. Te comunicaste con Juncos. Ahora mismo no puede responder porque esta intentando averiguar por que su codigo funcionaba ayer y hoy no. Nivel de estres: 99%. Si no tira la computadora por la ventana en los proximos 5 minutos, te contesta. Aguanta, porfa!"
    );

    sentReplies[replyKey] = todayKey();
    saveSentReplies();
  } catch (error) {
    console.error("No se pudo responder el mensaje:", error.message);
  }
});

app.get("/", (req, res) => {
  res.send({
    status: ready ? "conectado" : "esperando_qr",
  });
});

function requireToken(req, res, next) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";

  if (!API_TOKEN || token !== API_TOKEN) {
    return res.status(401).send({ error: "No autorizado" });
  }

  next();
}

function normalizePhoneNumber(number) {
  return String(number || "").replace(/\D/g, "");
}

app.post("/send", requireToken, async (req, res) => {
  try {
    const { number, message } = req.body;
    const digits = normalizePhoneNumber(number);

    if (!ready) {
      return res.status(400).send({ error: "WhatsApp no esta conectado" });
    }

    if (!digits || !message) {
      return res.status(400).send({ error: "number y message son requeridos" });
    }

    const chatId = `${digits}@c.us`;
    await client.sendMessage(chatId, message);

    res.send({ ok: true });
  } catch (error) {
    res.status(500).send({ error: error.message });
  }
});

client.initialize();

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Servidor local en http://127.0.0.1:${PORT}`);
});
