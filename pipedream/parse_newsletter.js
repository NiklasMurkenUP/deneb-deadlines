// DENeB newsletter -> deadline tracker
// ------------------------------------------------------------------
// Pipedream "Run Node code" step. Paste this whole file into the step.
//
// What it does when an email arrives at the Pipedream address:
//   1. Ignores anything that is not a DENeB newsletter (DENeB@diw.de).
//      (Exception: Gmail's one-time forwarding confirmation email, whose
//      code it shows in the step output so you can finish the Gmail setup.)
//   2. Extracts every job / conference item that has a deadline.
//   3. Decodes security-rewritten links (Sophos, Outlook Safe Links, Google)
//      so the public site never contains tracking codes tied to a mailbox.
//   4. Opens a pull request on GitHub adding only items not already listed.
//      Nothing goes public until you merge that pull request.
//
// Needs two Pipedream environment variables:
//   GITHUB_TOKEN  fine-grained token: this repo only,
//                 Contents + Pull requests = Read and write
//   GITHUB_REPO   e.g. NiklasMurkenUP/deneb-deadlines
// ------------------------------------------------------------------

const ACCEPTED_SENDERS = ["deneb@diw.de", "deneb-announcements@list.diw.de"];
const DATA_PATH = "data/deadlines.json";

const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9,
  oct: 10, nov: 11, dec: 12,
};
const MONTH_RE = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";

// ---------- helpers ----------

const NAMED_ENTITIES = {
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bdquo: "„",
  hellip: "…", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
  eacute: "é", egrave: "è", aacute: "á", oacute: "ó", iacute: "í", ccedil: "ç", ntilde: "ñ",
  scaron: "š", Scaron: "Š", aelig: "æ", AElig: "Æ", bull: "•", middot: "·", euro: "€",
};

function decodeEntities(s) {
  return s
    .replace(/&([a-z]+);/gi, (m, n) => NAMED_ENTITIES[n] ?? m)
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/gi, "&");
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "")
      .replace(/\s+/g, " ")
      .replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
        (_, href, t) => `${t.replace(/<[^>]+>/g, "")} \u0001${href}\u0002`)
      .replace(/<li\b[^>]*>/gi, "\n\n* ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|ul|ol|tr|table|blockquote)>/gi, "\n\n")
      .replace(/<[^>]+>/g, "")
  ).replace(/\u0001([^\u0002]*)\u0002/g, "<$1>");
}

function decodeQuotedPrintable(s) {
  return s
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/** Turn security-rewritten links back into the real destination. */
export function decodeLink(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host.endsWith("protection.sophos.com")) {
      const enc = u.searchParams.get("u");
      if (enc) {
        const b64 = enc.replace(/ /g, "+").replace(/-/g, "+").replace(/_/g, "/");
        const real = Buffer.from(b64, "base64").toString("utf8");
        if (/^https?:\/\//i.test(real)) return real;
      }
    }
    if (host.endsWith("safelinks.protection.outlook.com")) {
      const real = u.searchParams.get("url");
      if (real) return real;
    }
    if ((host === "www.google.com" || host === "google.com") && u.pathname === "/url") {
      const real = u.searchParams.get("q") || u.searchParams.get("url");
      if (real) return real;
    }
    return url;
  } catch {
    return url;
  }
}

export function parseDate(s) {
  if (!s) return null;
  let m;
  const iso = (y, mo, d) => {
    if (!y || !mo || !d || mo > 12 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
  if ((m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/)) && MONTHS[m[1].toLowerCase()])
    return iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\.?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/)) && MONTHS[m[2].toLowerCase()])
    return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  if ((m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/))) return iso(+m[3], +m[2], +m[1]);
  return null;
}

function slug(s) {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const tidy = (s) => (s || "")
  .replace(/[“”„]/g, '"').replace(/[‘’]/g, "'")
  .replace(/\s+/g, " ").replace(/^[\s,;:]+|[\s,;:.]+$/g, "").trim();
const stripArticle = (s) => s.replace(/^(?:the|a|an)\s+/i, "");
const unquoteWhole = (s) => s.replace(/^"([^"]+)"$/, "$1");

// ---------- parsing ----------

function sectionFor(line) {
  const l = line.toLowerCase();
  if (/seminar/.test(l)) return "skip";
  if (/\bjob|position|vacanc|opening|career/.test(l)) return "job";
  if (/conference|workshop|call for|summer school/.test(l)) return "conference";
  return null;
}

function parseItem(raw, type) {
  const urls = [];
  let text = raw
    .replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => { urls.push(u); return t; })
    .replace(/<(https?:\/\/[^>\s]+)>/g, (_, u) => { urls.push(u); return ""; })
    .replace(/https?:\/\/[^\s<>()\]]+/g, (u) => { urls.push(u); return ""; });
  text = text.replace(/\s+/g, " ").trim();

  const link = urls.length ? decodeLink(urls[0]) : "";
  const dlMatch = text.match(/\b(?:application|submission|registration|abstract|nomination)?\s*deadlines?\s*(?:is|:)?\s*([^.;]*?\d{4})/i);
  const deadline = dlMatch ? parseDate(dlMatch[1]) : null;

  // The descriptive sentence = everything before "... deadline"
  const main = text.split(/\b(?:application|submission|registration|abstract|nomination)?\s*deadlines?\b/i)[0]
    .trim().replace(/[.\s]+$/, "");

  let organiser = "", title = "", location = "", eventDates = "";
  let rest = "", namedEvent = "";
  let m;
  if ((m = main.match(/^(?:The\s+)?(.+?)\s+invites?\s+(?:applications|submissions|proposals|abstracts|papers|nominations|contributions)\s+(?:for|to)\s+(.+)$/i))) {
    organiser = m[1]; rest = m[2];
  } else if ((m = main.match(/^(?:The\s+)?(.+?)\s+(?:will take place|takes place|will be held|is held|is taking place)\b\s*(.*)$/i))) {
    namedEvent = m[1]; rest = m[2];
  } else {
    rest = main;
  }

  if (type === "job") {
    title = stripArticle(tidy(rest));
  } else {
    // event dates, e.g. "on July 1-2, 2027" / "June 30–July 1, 2027"
    const dateRe = new RegExp(`(?:,?\\s*on)?,?\\s*(${MONTH_RE}\\s+\\d{1,2}(?:\\s*[–—-]\\s*(?:${MONTH_RE}\\s+)?\\d{1,2})?,\\s*\\d{4})`);
    const dm = rest.match(dateRe);
    let before = rest;
    if (dm) {
      eventDates = dm[1].replace(/\s*[–—-]\s*/g, "–");
      before = rest.slice(0, dm.index);
    }
    // protect quoted titles, then take the last " in " / " at " as location
    const quotes = [];
    const prot = before.replace(/[“"][^”"]+[”"]/g, (q) => { quotes.push(q); return `\u0000${quotes.length - 1}\u0000`; });
    const restore = (s) => s.replace(/\u0000(\d+)\u0000/g, (_, i) => quotes[+i]);
    const locIdx = Math.max(prot.lastIndexOf(" in "), prot.lastIndexOf(" at "));
    let phrase = prot;
    if (locIdx >= 0) {
      location = stripArticle(tidy(restore(prot.slice(locIdx + 4))));
      phrase = prot.slice(0, locIdx);
    } else if (/^(?:in|at)\s/i.test(prot.trim())) {
      location = stripArticle(tidy(restore(prot.trim().slice(3))));
      phrase = "";
    }
    phrase = tidy(restore(phrase)).replace(/\s+(?:taking place|to be held|held)$/i, "");

    if (namedEvent) {
      title = tidy(namedEvent);
      const of = title.match(/^(.*?)\s+of the\s+([^,]+)$/i);
      if (of) { title = of[1]; organiser = of[2]; }
    } else if (/^(?:its|their)\s+/i.test(phrase)) {
      const own = phrase.replace(/^(?:its|their)\s+/i, "");
      // "its “Named Workshop”" / "their joint conference “Name”" -> just the name;
      // "its Annual Conference" -> "Society Annual Conference"
      const quoted = own.match(/"([^"]+)"/);
      title = quoted ? quoted[1] : `${tidy(organiser)} ${own}`;
    } else {
      title = stripArticle(phrase);
    }
    title = unquoteWhole(tidy(title));
  }

  organiser = tidy(organiser).replace(/^the\s+/i, "");
  title = title.replace(/^"([^"]+)"/, "$1").trim();
  title = title.charAt(0).toUpperCase() + title.slice(1);

  // Conferences aimed at PhD students / early-career researchers (keyword-based;
  // blank means the newsletter doesn't say, not that it is open to all)
  const audience = type === "conference" &&
    /\b(junior|early[- ]career|ph\.?\s?d|doctoral|graduate students?|young (?:researchers|economists|scholars)|job market (?:candidates|papers?))\b/i.test(text)
    ? "early-career" : "";

  return {
    type,
    ...(audience ? { audience } : {}),
    title: title.slice(0, 160),
    organiser: organiser.slice(0, 120),
    location: location.slice(0, 120),
    event_dates: eventDates,
    deadline,
    link,
    _raw: text,
  };
}

/** Parse a newsletter body (HTML preferred, plain text fallback). */
export function parseNewsletter({ html, text }) {
  const body = (html ? htmlToText(html) : (text || "").replace(/\r/g, ""));
  const lines = body.split("\n");
  const items = [], skipped = [];
  let section = null, current = null, prevBlank = true;

  const flush = () => {
    if (!current) return;
    if (section === "job" || section === "conference") {
      const it = parseItem(current, section);
      if (it.deadline && it.title) items.push(it);
      else skipped.push(it._raw);
    }
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { prevBlank = true; continue; }
    const bullet = line.match(/^(?:[*•·▪◦\-–]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      flush();
      current = bullet[1];
    } else if (prevBlank && line.length <= 70 && !/[.,:;]$/.test(line) && sectionFor(line)) {
      flush();
      section = sectionFor(line);
    } else if (current && !prevBlank) {
      current += " " + line;
    } else {
      flush();
    }
    prevBlank = false;
  }
  flush();

  const seen = new Set();
  const out = [];
  for (const it of items) {
    it.id = `${slug(`${it.organiser} ${it.title}`).slice(0, 70)}-${it.deadline}`;
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    delete it._raw;
    out.push(it);
  }
  return { items: out, skipped };
}

// ---------- GitHub ----------

async function gh(path, token, opts = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "deneb-deadlines",
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub ${opts.method || "GET"} ${path} failed: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

function mdEscape(s) { return String(s || "").replace(/\|/g, "\\|"); }

async function openPullRequest({ token, repo, newItems, skipped, issueDate }) {
  const repoInfo = await gh(`/repos/${repo}`, token);
  const base = repoInfo.default_branch;
  const ref = await gh(`/repos/${repo}/git/ref/heads/${base}`, token);
  const file = await gh(`/repos/${repo}/contents/${DATA_PATH}?ref=${base}`, token);
  const data = JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));

  const existingIds = new Set(data.items.map((i) => i.id));
  const existingLinks = new Set(data.items.map((i) => i.link).filter(Boolean));
  const fresh = newItems.filter((i) => !existingIds.has(i.id) && !(i.link && existingLinks.has(i.link)));
  if (!fresh.length) return { pr: null, added: 0 };

  const today = new Date().toISOString().slice(0, 10);
  for (const it of fresh) { it.source = `DENeB newsletter ${issueDate}`; it.added = today; }
  data.items.push(...fresh);
  data.items.sort((a, b) => a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title));
  data.updated = today;

  const branch = `newsletter-${issueDate}-${Date.now().toString(36)}`;
  await gh(`/repos/${repo}/git/refs`, token, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }) });
  await gh(`/repos/${repo}/contents/${DATA_PATH}`, token, {
    method: "PUT",
    body: JSON.stringify({
      message: `Add ${fresh.length} deadline(s) from DENeB newsletter ${issueDate}`,
      content: Buffer.from(JSON.stringify(data, null, 2) + "\n").toString("base64"),
      sha: file.sha,
      branch,
    }),
  });

  const rows = fresh.map((i) =>
    `| ${i.deadline} | ${i.type} | ${mdEscape(i.title)} | ${mdEscape(i.organiser)} | ${mdEscape(i.location)} | [link](${i.link}) |`).join("\n");
  const skippedTxt = skipped.length
    ? `\n\n**Not added (no deadline or title found), add by hand if needed:**\n${skipped.map((s) => `- ${s.slice(0, 300)}`).join("\n")}`
    : "";
  const pr = await gh(`/repos/${repo}/pulls`, token, {
    method: "POST",
    body: JSON.stringify({
      title: `DENeB newsletter ${issueDate}: ${fresh.length} new deadline(s)`,
      head: branch,
      base,
      body:
        `Extracted automatically from the DENeB newsletter of ${issueDate}.\n\n` +
        `Please check titles, dates and links (open **Files changed** to edit), then **Merge**.\n\n` +
        `| Deadline | Type | Title | Organiser | Location | Link |\n|---|---|---|---|---|---|\n${rows}${skippedTxt}`,
    }),
  });
  return { pr: pr.html_url, added: fresh.length };
}

// ---------- Pipedream entry point ----------

export default defineComponent({
  async run({ steps, $ }) {
    const ev = steps.trigger.event || {};
    const pick = (...xs) => xs.find((x) => typeof x === "string" && x.trim());
    const subject = pick(ev.subject, ev.headers?.subject, ev.mail?.commonHeaders?.subject) || "";
    let html = pick(ev.html, ev.body?.html, ev.content?.html, ev.htmlContent);
    let text = pick(ev.text, ev.body?.text, typeof ev.body === "string" ? ev.body : null, ev.content?.text, ev.textContent);

    if (!html && !text) {
      const rawUrl = pick(ev.mail_body_url, ev.body?.raw_body_url, ev.raw_body_url);
      if (rawUrl) text = decodeQuotedPrintable(await (await fetch(rawUrl)).text());
    }
    if (!html && !text) {
      throw new Error(`Could not find the email body. Event keys: ${Object.keys(ev).join(", ")}`);
    }

    // Gmail forwarding confirmation: surface the code, do nothing else.
    const headerBlob = JSON.stringify([ev.from, ev.headers, ev.mail?.commonHeaders, ev.to]).toLowerCase();
    if (/forwarding confirmation/i.test(subject) || headerBlob.includes("forwarding-noreply@google.com")) {
      const code = (subject.match(/#\s*(\d{6,})/) || (text || html || "").match(/\b(\d{9})\b/) || [])[1];
      $.export("gmail_confirmation_code", code || "not found, open the email body in the trigger step");
      return $.flow.exit("Gmail forwarding confirmation received");
    }

    // Only DENeB: header From/To, or a manual forward whose quoted header names DENeB.
    const bodyStart = (text || htmlToText(html)).slice(0, 4000).toLowerCase();
    const fromDeneb = ACCEPTED_SENDERS.some((s) => headerBlob.includes(s)) ||
      ACCEPTED_SENDERS.some((s) => new RegExp(`^\\s*(?:from|von|to|an):.*${s.replace(/[.]/g, "\\.")}`, "m").test(bodyStart));
    if (!fromDeneb) return $.flow.exit("Ignored: not a DENeB newsletter");

    const fwdDate = (text || "").match(/^\s*(?:Date|Datum):\s*(.+)$/m);
    const hdrDate = pick(ev.headers?.date, ev.date, ev.mail?.commonHeaders?.date);
    const d = new Date(fwdDate ? fwdDate[1].replace(/ at /, " ") : hdrDate || Date.now());
    const issueDate = (isNaN(d) ? new Date() : d).toISOString().slice(0, 10);

    const { items, skipped } = parseNewsletter({ html, text });
    $.export("found", items.length);
    if (!items.length) return $.flow.exit("No items with deadlines found in this email");

    const token = process.env.GITHUB_TOKEN;
    const repo = process.env.GITHUB_REPO || "NiklasMurkenUP/deneb-deadlines";
    if (!token) throw new Error("Missing GITHUB_TOKEN environment variable");

    const result = await openPullRequest({ token, repo, newItems: items, skipped, issueDate });
    $.export("added", result.added);
    $.export("pull_request", result.pr || "none, everything was already listed");
    return result;
  },
});
