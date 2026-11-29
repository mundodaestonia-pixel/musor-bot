
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage
} from "@whiskeysockets/baileys";

import pino from "pino";
import express from "express";
import qrcode from "qrcode-terminal";
import ffprobe from "ffprobe-static";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

const app = express();

app.get("/", (req, res) => {
  res.send("musorտնային бոտ está vivo!");
});

app.listen(process.env.PORT || 3000);

async function getDuration(buffer) {
  const file = path.join(os.tmpdir(), `video-${Date.now()}.mp4`);
  fs.writeFileSync(file, buffer);

  return new Promise((resolve, reject) => {
    const proc = spawn(ffprobe.path, [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      file
    ]);

    let output = "";

    proc.stdout.on("data", data => output += data);

    proc.on("close", code => {
      fs.unlinkSync(file);

      if (code !== 0) {
        reject(new Error("Erro ao ler vídeo"));
      } else {
        resolve(Number(output.trim()));
      }
    });
  });
}

async function startBot() {
  const { state, saveCreds } =
    await useMultiFileAuthState("auth_info");

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" })
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, qr, lastDisconnect }) => {
    if (qr) {
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      console.log("BOT CONECTADO!");
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;

      if (code !== DisconnectReason.loggedOut) {
        startBot();
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      const jid = msg.key.remoteJid;

      if (!jid || jid === "status@broadcast") continue;

      const message = msg.message;

      const text =
        message.conversation ||
        message.extendedTextMessage?.text ||
        message.videoMessage?.caption ||
        "";

      const command = text.trim().split(/\s+/)[0].toLowerCase();

      try {
        if (command === "/ping") {
          await sock.sendMessage(jid, {
            text: "Pong! musorտնային бот está vivo!"
          });
        }

        if (command === "/menu") {
          await sock.sendMessage(jid, {
            text:
              "🤖 MUSORՏՆԱՅԻՆ БОТ\n\n" +
              "/ping - Testar bot\n" +
              "/menu - Menu de comandos\n" +
              "/videofig - Vídeo com áudio (máx. 10s)"
          });
        }

        if (command === "/videofig") {
          const context =
            message.extendedTextMessage?.contextInfo;

          const quoted = context?.quotedMessage;

          let videoMsg = msg;

          if (!message.videoMessage && quoted?.videoMessage) {
            videoMsg = {
              key: {
                remoteJid: jid,
                id: context.stanzaId,
                participant: context.participant
              },
              message: quoted
            };
          }

          if (!videoMsg.message?.videoMessage) {
            await sock.sendMessage(jid, {
              text: "Envie um vídeo com /videofig na legenda ou responda a um vídeo com /videofig."
            });
            continue;
          }

          await sock.sendMessage(jid, {
            text: "Processando vídeo..."
          });

          const buffer = await downloadMediaMessage(
            videoMsg,
            "buffer",
            {},
            {
              logger: pino({ level: "silent" }),
              reuploadRequest: sock.updateMediaMessage
            }
          );

          const duration = await getDuration(buffer);

          if (duration > 10) {
            await sock.sendMessage(jid, {
              text: "O limite é 10 segundos!"
            });
            continue;
          }

          await sock.sendMessage(jid, {
            video: buffer,
            mimetype: "video/mp4",
            caption: "Vídeo processado pelo musorտնային бот!"
          });
        }

      } catch (error) {
        console.error(error);

        await sock.sendMessage(jid, {
          text: "Erro ao executar o comando."
        });
      }
    }
  });
}

startBot().catch(console.error);
          
