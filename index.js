const express = require("express");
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

client.on("qr", (qr) => {
  console.log("Escanea este QR con WhatsApp:");
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  ready = true;
  console.log("WhatsApp conectado.");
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
