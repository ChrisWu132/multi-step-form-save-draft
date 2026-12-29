// A small example of the other end: receives the forms, saves each one once, keeps the files.
// Start it with `node receiver.mjs`, then set the form's action (or endpoint) to http://localhost:8787
// It is a starting point, not a finished service: no spam protection, no email. Add both before you put it online.
import { createServer } from "node:http";
import { mkdir, rename, writeFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { randomUUID } from "node:crypto";

const PORT = process.env.PORT || 8787;
const FOLDER = process.env.INBOX || "inbox";
const ORIGIN = process.env.ALLOW_ORIGIN || "*"; // your site, e.g. https://example.com
const LIMIT = 60 * 1024 * 1024;

createServer(async (req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, {
      "content-type": "application/json",
      "access-control-allow-origin": ORIGIN,
      "access-control-allow-headers": "content-type, accept, idempotency-key",
    });
    res.end(JSON.stringify(body));
  };
  try {
    if (req.method === "OPTIONS") return reply(204, {});
    if (req.method !== "POST") return reply(405, { ok: false });
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > LIMIT) return reply(413, { ok: false });
      chunks.push(chunk);
    }
    const form = await new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers["content-type"] } }).formData();

    // Check here what you cannot do without. The form shows each message next to its field.
    if (!String(form.get("email") || "").includes("@")) return reply(422, { errors: { email: "Enter your email address" } });

    // The same answers sent twice carry the same submission_id: keep the first, say yes to the rest.
    const id = String(form.get("submission_id") || randomUUID()).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64) || randomUUID();
    const draft = join(FOLDER, `.tmp-${randomUUID()}`);
    await mkdir(draft, { recursive: true });
    const answers = {};
    for (const [name, value] of form) {
      if (typeof value === "string") answers[name] = name in answers ? [answers[name], value].flat() : value;
      else {
        const file = `${Object.keys(answers).length}-${basename(value.name).replace(/[^\w.-]/g, "_")}`;
        await writeFile(join(draft, file), Buffer.from(await value.arrayBuffer()));
        answers[file] = value.name;
      }
    }
    await writeFile(join(draft, "answers.json"), JSON.stringify(answers, null, 2));
    try {
      await rename(draft, join(FOLDER, id)); // fails when this id is already there
    } catch (error) {
      await rm(draft, { recursive: true, force: true });
      if (error.code !== "ENOTEMPTY" && error.code !== "EEXIST") throw error;
      return reply(200, { ok: true, repeat: true });
    }
    console.log("received", id, answers.email);
    reply(200, { ok: true });
  } catch (error) {
    console.error(error);
    reply(500, { ok: false }); // the form keeps the answers and lets the visitor try again
  }
}).listen(PORT, () => console.log(`Receiving on http://localhost:${PORT}, saving to ./${FOLDER}`));
