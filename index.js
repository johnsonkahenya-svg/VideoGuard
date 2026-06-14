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

  // 🔥 CACHE YA GROUP METADATA (IMPORTANT FOR BIG GROUPS)
  const groupCache = new Map();

  async function getGroupMetadata(jid) {
    if (groupCache.has(jid)) return groupCache.get(jid);

    const metadata = await sock.groupMetadata(jid);
    groupCache.set(jid, metadata);

    // auto refresh baada ya muda (5 min)
    setTimeout(() => groupCache.delete(jid), 5 * 60 * 1000);

    return metadata;
  }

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

  // 📩 DELETE VIDEO (FAST + ADMIN SAFE + BIG GROUP READY)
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

      // 🚫 HESHIU ADMINS
      if (isAdmin) return;

      // 🎥 DELETE VIDEO ONLY NON-ADMINS
      if (m.message.videoMessage) {
        await sock.sendMessage(jid, {
          delete: m.key
        });
      }

    } catch (err) {
      console.log("Group check error:", err.message);
    }
  });

  // 👋 WELCOME + GOODBYE (TAG SAFE)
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

        // 👋 JOIN MESSAGE
        if (action === "add") {
          await sock.sendMessage(id, {
            text: isAdmin
              ? `👑Hi👋 Karibu Admin ${tag}, group imepata kiongozi mpya 💪`
              : `Hi👋 Karibu ${tag}, kwenye group Family Vibes & Love 18+ 💕!`,
            mentions: [userId]
          });
        }

        // 👋 LEAVE MESSAGE
        if (action === "remove") {
          await sock.sendMessage(id, {
            text: `oooh dah!👋 Bye ${tag}, umeondoka group. Kila la heri ❤️`,
            mentions: [userId]
          });
        }
      }

    } catch (e) {
      console.log("Participant update error:", e.message);
    }
  });
}

startBot();
