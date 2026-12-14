import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import fs from "node:fs";

const server = new McpServer({ name: "pulse-mail", version: "1.0.0" });
const {
  MAIL_USER: user,
  MAIL_PASS: pass,
  IMAP_HOST,
  SMTP_HOST,
  BOX,
} = process.env;
const live = !!user;
let cache = [];
async function refresh() {
  if (!live) return JSON.parse(fs.readFileSync(BOX, "utf8"));
  const imap = new ImapFlow({
    host: IMAP_HOST || "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
    socketTimeout: 15000,
  });
  imap.on("error", () => {});
  try {
    await imap.connect();
    const box = await imap.mailboxOpen("INBOX", { readOnly: true });
    const rows = [];
    if (box.exists)
      for await (const item of imap.fetch(Math.max(1, box.exists - 29) + ":*", {
        uid: true,
        envelope: true,
        size: true,
        threadId: true,
      })) {
        const id = box.uidValidity + "-" + item.uid;
        const old = cache.find((m) => m.id === id);
        if (old) rows.push(old);
        else if (item.size <= 3000000)
          rows.push({ id, uid: item.uid, thread: item.threadId?.toString() });
      }
    for (const row of rows.filter((r) => r.uid)) {
      const { source } = await imap.fetchOne(
        String(row.uid),
        { source: true },
        { uid: true },
      );
      const m = await simpleParser(source, { skipImageLinks: true });
      const from = m.from?.value[0]?.address;
      const subject = (m.subject || "(no subject)")
        .replace(/[\r\n]/g, " ")
        .slice(0, 200);
      Object.assign(row, {
        from,
        subject,
        messageId: m.messageId,
        at: +m.date || Date.now(),
        body: (m.text || "")
          .split(/^On .*wrote:|^>/m)[0]
          .trim()
          .slice(0, 4000),
        thread:
          row.thread ||
          [from, subject.replace(/^(re: *)+/i, "").toLowerCase()].join("|"),
      });
      delete row.uid;
    }
    return rows.filter((r) => r.from && r.from !== user);
  } finally {
    imap.close();
  }
}
function tool(name, inputSchema, fn) {
  server.registerTool(name, { inputSchema }, async (args) => {
    try {
      return {
        content: [{ type: "text", text: JSON.stringify(await fn(args)) }],
      };
    } catch {
      return {
        isError: true,
        content: [{ type: "text", text: "Mail operation unavailable" }],
      };
    }
  });
}
tool("search_mail", { query: z.string() }, async ({ query }) => {
  cache = await refresh();
  return cache
    .filter((m) =>
      (m.subject + " " + m.body + " " + m.from)
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .map(({ id, thread }) => ({ id, thread }));
});
tool("read_thread", { thread: z.string() }, ({ thread }) =>
  cache.filter((m) => m.thread === thread).sort((a, b) => a.at - b.at),
);
tool(
  "send_reply",
  { id: z.string(), body: z.string().min(1).max(3000) },
  async ({ id, body }) => {
    const m = cache.find((m) => m.id === id);
    if (!m || !/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(m.from)) throw Error();
    if (live) {
      const smtp = nodemailer.createTransport({
        host: SMTP_HOST || "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user, pass },
      });
      await smtp.sendMail({
        from: user,
        to: m.from,
        inReplyTo: m.messageId,
        references: m.messageId,
        subject: "Re: " + m.subject,
        text: body,
      });
    }
    return live ? "Sent via SMTP" : "Simulated delivery · no email sent";
  },
);
await server.connect(new StdioServerTransport());
