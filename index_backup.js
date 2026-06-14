const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason
} = require("@whiskeysockets/baileys");

const phoneNumber = "255663054466";

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("session");

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false
  });

  sock.ev.on("creds.update", saveCreds);

  process.on("uncaughtException", console.log);
  process.on("unhandledRejection", console.log);

  let pairingRequested = false;

  // 🔌 CONNECTION
  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === "connecting") {
      console.log("⏳ VideoGuard Bot inaunganisha...");
    }

    if (connection === "open") {
      console.log("✅ Bot imeunganishwa WhatsApp");
    }

    // 🔑 PAIRING CODE
    if (!pairingRequested && !sock.authState.creds.registered) {
      pairingRequested = true;

      setTimeout(async () => {
        try {
          let code = await sock.requestPairingCode(phoneNumber);

          console.log("\n🔑 PAIRING CODE:");
          console.log(code.match(/.{1,4}/g).join("-"));
          console.log("👉 WhatsApp > Linked Devices > Link with phone number\n");
        } catch (err) {
          console.log("❌ Pairing error:", err.message);
        }
      }, 3000);
    }

    if (connection === "close") {
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;

      console.log("❌ Connection imekatika... reconnect");

      if (shouldReconnect) {
        setTimeout(startBot, 3000);
      }
    }
  });

  // 📩 DELETE VIDEO (GROUP ONLY)
  sock.ev.on("messages.upsert", async ({ messages }) => {
    const m = messages[0];
    if (!m.message) return;

    const jid = m.key.remoteJid;
    if (!jid.endsWith("@g.us")) return;

    if (m.message.videoMessage) {
      try {
        await sock.sendMessage(jid, {
          delete: m.key
        });
      } catch (e) {}
    }
  });

  // 👋 WELCOME + GOODBYE (FULL TAG FIXED)
  sock.ev.on("group-participants.update", async (update) => {
    const { id, participants, action } = update;

    for (const user of participants) {

      const userId = typeof user === "string"
        ? user
        : user?.id || user?.jid;

      if (!userId) continue;

      const tag = "@" + userId.split("@")[0];

      if (action === "add") {
        await sock.sendMessage(id, {
          text: `👋 Karibu ${tag}, kwenye group Family Vibes & Love 18+ 💕!`,
          mentions: [userId]
        });
      }

      if (action === "remove") {
        await sock.sendMessage(id, {
          text: `👋 Bye ${tag}, umeondoka group. Kila la heri ❤️`,
          mentions: [userId]
        });
      }
    }
  });
}

startBot();
