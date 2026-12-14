# Pulse

A single-session inbox assistant for the GoTec.AI engineering assignment. Pulse notices requests in the background, shows their source, and keeps the user in control of replies.

**[Watch the Chrome demo (3:49, MP4)](https://raw.githubusercontent.com/k-satyam215/pulse-inbox-assistant/main/Pulse-Chrome-Final.mp4)** · [Download video](https://github.com/k-satyam215/pulse-inbox-assistant/raw/refs/heads/main/Pulse-Chrome-Final.mp4)

The walkthrough uses a simulated inbox and the running app. No email is sent.

- **0:55** A new message triggers an alert without a chat prompt.
- **1:28** Open the related emails and ask about the deadline.
- **2:03** Draft, edit and approve a simulated reply.
- **2:36** Complete the task and refresh to check that it stays closed.
- **2:58** Explore the React, Express and MCP source in VS Code for the Web.

![A proactive alert with a deadline and source thread](preview.png)

## Run locally

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm test
npm start
```

Open http://localhost:4321 as shown in the demo. If your system resolves localhost to IPv6 only, use http://127.0.0.1:4321. Express listens on IPv4 loopback and checks that each action comes from the same origin. Startup bundles React with esbuild and launches a separate MCP mail server over stdio. No cloud API, account or model download is needed for the test inbox.

## Reproduce the walkthrough

1. Wait for **Monitoring**. The synthetic inbox contains one informational message. Leave the composer blank and select **Introduce email**. This inserts a second message into the mailbox. Only the background scanner can turn it into an alert.
2. Wait about four seconds. Expand **View source thread** to compare the earlier slide instructions with the new deadline. Try **Why this priority?**, **Show context**, then type “When is it due?”
3. Choose **Draft follow-up**, edit the message and click **Review reply**. Edit again or explicitly approve the simulation. Test mode never contacts SMTP.
4. Mark the request **Done** or **Dismiss**. Refresh and ask “What's pending?” The task stays closed. To repeat with fresh state, restart with a new PORT in .env and open the corresponding loopback URL.
5. To test reminders, change the synthetic request in server.mjs to “Please send the deck in 45 minutes.” before starting with a fresh demo port. The first scan inside the one-hour window issues one reminder.

## Connect a dedicated test email account

Copy .env.example to .env beside package.json. Set MAIL_USER to the test mailbox address and MAIL_PASS to a provider-issued app password. Default hosts target Gmail. The account must permit password-based IMAP over TLS on 993 and SMTP over TLS on 465. For another provider set both hosts. OAuth-only accounts are unsupported. Restart and check for **Live inbox** and **Monitoring**. Never put credentials in source files or browser code.

Send two messages from another controlled test account in the same thread. Start with “Use the updated pricing table.” Then reply with “Could you send the proposal by tomorrow at 10 AM?” Allow a minute for scanning. Live approval sends real email to the original sender. Use only controlled recipients. Live provider access requires separate verification with your test account.

## Optional local model

With Ollama running locally and a model already installed, set LOCAL_MODEL to its installed name and restart. Thread questions use the local chat endpoint with up to three 900-character excerpts and a 180-token output limit. The model cannot call tools. A 12-second timeout falls back to extracted evidence. The default mode uses English patterns, chronological parsing and templates. The model is optional and does not decide which messages trigger alerts.

## Architecture and tradeoffs

```text
React single chat <-- /state, /act --> Express + local JSON
                                          |
                               scan loop + task engine
                                          |
                                  MCP client (stdio)
                                          |
                                Pulse MCP mail server
                                   /             \
                         test mailbox        IMAP + SMTP
```

- **mail.mjs** exposes search_mail, read_thread and send_reply through the MCP SDK. An empty query returns recent IDs and thread keys. Bodies are cached by IMAP UID validity and UID. Provider thread IDs take precedence over a sender and normalized subject fallback.
- **server.mjs** runs non-overlapping scans every 2.5 seconds in demo mode or 60 seconds live. Failures back off up to five minutes. The browser polls local state independently. Only newly encountered IDs trigger thread reads. No model calls run on idle scans.
- **engine.mjs** resolves relative dates from message timestamps, ranks deadlines, tracks the focused thread and suppresses duplicate alerts. A revised date updates an open task. Terminal decisions survive restart. The last 100 chat entries persist alongside tasks in .data via temporary file replacement.
- **ui.jsx** shows the source, priority and deadline. Drafts are local. Review freezes the edited body. Approval checks the current open task and draft ID. The mail server resolves the recipient from its cache. The backend persists a delivery reservation before calling the tool to block duplicate approval. If the result is uncertain, check Sent before drafting again.
- **Tests** cover relative dates, quiet informational mail, priority reasoning, changes, cancellations, reminders, dismissal and completion. The integration test runs the real Express and MCP processes against a synthetic mailbox, checks approval rejection and replay protection, then restarts to verify persistence.

## Limitations

Designed for one trusted local user and one running instance per mailbox. No authentication, encrypted database or background OS service. Keep .data and .env private. The browser must be open for visible alerts and the server must be running to scan. Use a small test inbox. Only the latest 30 INBOX messages up to 3 MB each are considered. Attachments and Sent mail are excluded. Body excerpts are truncated. The fallback grouping can miss multi-sender discussions or merge unrelated subjects.

One action per thread. Closed threads remain muted even if a new request arrives there. Pulse prioritizes deadline phrases such as “by Friday” and ignores unrelated meeting dates in surrounding messages. English patterns can still miss implied tasks or misread quoted text and ambiguous dates. Dates without a time default to 5 PM server time. Confirm time zones and draft wording against the source. The optional model can make mistakes. No autonomous sending, calendar writes or attachment uploads.

