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

  // 🔥 GROUP CACHE
  const groupCache = new Map();

  async function getGroupMetadata(jid) {
    if (groupCache.has(jid)) return groupCache.get(jid);

    const metadata = await sock.groupMetadata(jid);
    groupCache.set(jid, metadata);

    setTimeout(() => groupCache.delete(jid), 5 * 60 * 1000);

    return metadata;
  }

  // 🔌 CONNECTION
  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === "connecting") {
      console.log("⏳ Bot inaunganisha...");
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
          console.log("👉 WhatsApp > Linked Devices\n");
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

  // 📩 DELETE VIDEO (NON ADMINS ONLY)
  sock.ev.on("messages.upsert", async ({ messages }) => {
    const m = messages[0];
    if (!m.message) return;

    const jid = m.key.remoteJid;
    if (!jid.endsWith("@g.us")) return;

    const sender = m.key.participant;

    try {
      const metadata = await getGroupMetadata(jid);

      const participant = metadata.participants.find(
        p => p.id === sender
      );

      const isAdmin =
        participant?.admin === "admin" ||
        participant?.admin === "superadmin";

      if (isAdmin) return;

      // 🎥 DELETE VIDEO
      if (m.message.videoMessage) {
        await sock.sendMessage(jid, {
          delete: m.key
        });
      }

    } catch (err) {
      console.log("Error:", err.message);
    }
  });

  // 👋 WELCOME + GOODBYE
  sock.ev.on("group-participants.update", async (update) => {
    const { id, participants, action } = update;

    try {
      const metadata = await getGroupMetadata(id);

      for (const user of participants) {
        const userId = typeof user === "string"
          ? user
          : user?.id || user?.jid;

        if (!userId) continue;

        const tag = "@" + userId.split("@")[0];

        const participant = metadata.participants.find(
          p => p.id === userId
        );

        const isAdmin =
          participant?.admin === "admin" ||
          participant?.admin === "superadmin";

        // 👋 JOIN
        if (action === "add") {
          await sock.sendMessage(id, {
            text: `${tag}\n\nWelcome to the group.`,
            mentions: [userId]
          });
        }

        // 👋 LEAVE
        if (action === "remove") {
          await sock.sendMessage(id, {
            text: `${tag}\n\nMember left the group!`,
            mentions: [userId]
          });
        }
      }

    } catch (err) {
      console.log("Group event error:", err.message);
    }
  });
}

startBot();
