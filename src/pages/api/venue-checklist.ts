import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { sendBookingEmail } from "../../lib/bookingMailer";
import {
  ALL_ITEMS,
  CHECKLIST,
  CONTACT_FIELDS,
  HIDDEN_HEADERS,
  isBot,
  VENUE_CHECKLIST_PATH,
} from "../../lib/venueChecklist";

export const prerender = false;

/** Where a venue's ticked checklist goes. */
const TO = "conference@alps.foundation";
/** A person needs a few seconds to read and tick; a script posting at once is not one. */
const MIN_FILL_MS = 4000;

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...HIDDEN_HEADERS },
  });
}

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: HIDDEN_HEADERS });
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
}

export const POST: APIRoute = async ({ request }) => {
  if (isBot(request.headers.get("user-agent"))) return notFound();

  // Only the page itself may post here.
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return notFound();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: "The form could not be read. Please try again." });
  }

  // Honeypot and fill time: quietly accept, send nothing.
  if (clean(body.website, 200) !== "") return json(200, { ok: true });
  const elapsed = Number(body.elapsed);
  if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) return json(200, { ok: true });

  const raw = (body.fields ?? {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const f of CONTACT_FIELDS) fields[f.id] = clean(raw[f.id], f.max);

  const missing = CONTACT_FIELDS.filter((f) => f.required && !fields[f.id]).map((f) => f.label);
  if (missing.length) return json(400, { error: `Please fill in: ${missing.join(", ")}.` });
  if (!EMAIL_RE.test(fields.email)) return json(400, { error: "Please check the email address." });
  if (fields.link && !/^https?:\/\//i.test(fields.link)) fields.link = `https://${fields.link}`;

  const known = new Set(ALL_ITEMS.map((i) => i.id));
  const ticked = new Set(
    (Array.isArray(body.items) ? body.items : []).filter((id): id is string => typeof id === "string" && known.has(id)),
  );

  const total = ALL_ITEMS.length;
  const count = ticked.size;
  const deciding = ALL_ITEMS.filter((i) => i.deciding);
  const decidingOk = deciding.every((i) => ticked.has(i.id));
  const subject = `Venue checklist: ${fields.venue} – ${count} of ${total} ticked${decidingOk ? "" : ", external caterer not ticked"}`;

  // Plain text
  const textLines: string[] = [
    `${fields.venue} sent the ALPS Conference venue checklist.`,
    `${count} of ${total} requirements ticked. External caterer of our choice: ${decidingOk ? "yes" : "NOT ticked"}.`,
    "",
    "CONTACT",
    ...CONTACT_FIELDS.filter((f) => f.type !== "textarea" && fields[f.id]).map((f) => `${f.label}: ${fields[f.id]}`),
    "",
  ];
  for (const g of CHECKLIST) {
    textLines.push(g.title.toUpperCase());
    for (const i of g.items) textLines.push(`${ticked.has(i.id) ? "[x]" : "[ ]"} ${i.label}`);
    textLines.push("");
  }
  if (fields.notes) textLines.push("NOTES", fields.notes, "");
  textLines.push(`Sent from alpsconference.com${VENUE_CHECKLIST_PATH}. Reply to this email to answer ${fields.name}.`);

  // HTML
  const cell = "padding:8px 12px;border-top:1px solid #e3e6e8;vertical-align:top;font-size:14px;line-height:1.45";
  const contactRows = CONTACT_FIELDS.filter((f) => f.type !== "textarea" && fields[f.id])
    .map((f) => {
      const v = esc(fields[f.id]);
      const shown = f.type === "url" ? `<a href="${v}" style="color:#0B3C5D">${v}</a>` : v;
      return `<tr><td style="${cell};color:#5b6670;width:38%">${esc(f.label)}</td><td style="${cell};color:#14181b">${shown}</td></tr>`;
    })
    .join("");
  const groupsHtml = CHECKLIST.map((g) => {
    const rows = g.items
      .map((i) => {
        const yes = ticked.has(i.id);
        const mark = yes
          ? `<span style="color:#1f6b3a;font-weight:600">Yes</span>`
          : `<span style="color:#9a2b2b;font-weight:600">Not ticked</span>`;
        return `<tr><td style="${cell};width:96px">${mark}</td><td style="${cell};color:#14181b">${esc(i.label)}${i.deciding ? " <strong>(deciding point)</strong>" : ""}</td></tr>`;
      })
      .join("");
    const n = g.items.filter((i) => ticked.has(i.id)).length;
    return `<h3 style="margin:24px 0 6px;font-size:15px;color:#14181b">${esc(g.title)} <span style="font-weight:400;color:#5b6670">· ${n} of ${g.items.length}</span></h3>
<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:1px solid #e3e6e8">${rows}</table>`;
  }).join("");
  const notesHtml = fields.notes
    ? `<h3 style="margin:24px 0 6px;font-size:15px;color:#14181b">Notes</h3>
<div style="border-left:3px solid #0B3C5D;padding:10px 14px;background:#f5f7f8;font-size:14px;line-height:1.5;color:#14181b;white-space:pre-wrap">${esc(fields.notes)}</div>`
    : "";
  const html = `<div style="font-family:Switzer,Helvetica,Arial,sans-serif;max-width:640px;color:#2c3338">
<h2 style="margin:0 0 6px;font-size:20px;color:#14181b">${esc(fields.venue)}: ${count} of ${total} requirements ticked</h2>
<p style="margin:0 0 16px;font-size:14px">External caterer of our choice: <strong style="color:${decidingOk ? "#1f6b3a" : "#9a2b2b"}">${decidingOk ? "yes" : "not ticked"}</strong></p>
<h3 style="margin:16px 0 6px;font-size:15px;color:#14181b">Contact</h3>
<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:1px solid #e3e6e8">${contactRows}</table>
${groupsHtml}
${notesHtml}
<p style="margin:24px 0 0;font-size:12px;color:#5b6670">Sent from the venue checklist on alpsconference.com. Reply to this email to answer ${esc(fields.name)}.</p>
</div>`;

  try {
    await sendBookingEmail(env, { to: TO, replyTo: fields.email, subject, text: textLines.join("\n"), html });
  } catch (err) {
    console.error("venue checklist email failed", err);
    return json(502, { error: `Sending failed. Please try again, or write to ${TO}.` });
  }
  return json(200, { ok: true });
};

export const ALL: APIRoute = () => notFound();
