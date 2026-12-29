"use client";
// Book a time: a multi-step form in one file. It needs React and nothing else.
//
//   import BookingForm from "./booking-form";
//   <BookingForm endpoint="/api/booking" />
//
// endpoint="demo" (the default) sends nothing, so you can try the form first.
// To change the questions, edit BookingForm at the bottom of this file. To change the colors, edit the --sf-* variables in CSS.
import { Fragment, useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";

// ---------- keeps answers safe: checks, the draft, sending ----------
// What keeps answers safe: checks, the saved draft and sending. The same code is in every form.

export type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export type Values = Record<string, string>;
export type Draft = { values: Values; step: number; id: string; sig: string; files: string[]; at: number };
export type Result = { ok: boolean; demo?: boolean; why?: string; message?: string; fields?: Values };

// What a visitor reads. Change the words here.
export const SAY: Values = {
  offline: "You're offline. Your answers are still here and will be sent when you're back online. Keep this page open.",
  network: "We couldn't reach the server. Your answers are still here. Check your connection, then send again.",
  timeout:
    "The server didn't answer in time, so we can't tell if this arrived. Your answers are still here. Send it again.",
  server: "The server had a problem and didn't take it. Your answers are still here. Try again in a minute.",
  busy: "Too many tries in a short time. Wait a minute, then send again.",
  large: "The server says this is too big. Remove a file or use a smaller one, then send again.",
  fields: "One answer needs a change. It is marked below.",
  refused: "The form could not be sent. Your answers are still here.",
  setup: "This form isn't connected yet, so nothing was sent.",
};

export const controls = (root: Element): Field[] =>
  Array.from(root.querySelectorAll<Field>("input[name], select[name], textarea[name]"));

const keepable = (el: Field) =>
  !["file", "password", "hidden", "submit", "button"].includes(el.type) &&
  !el.hasAttribute("data-no-save") &&
  !(el.getAttribute("autocomplete") || "").startsWith("cc-");

export function readValues(root: Element): Values {
  const out: Values = {};
  for (const el of controls(root)) {
    if (!keepable(el)) continue;
    if (el.type === "radio" || el.type === "checkbox") {
      if ((el as HTMLInputElement).checked) out[el.name] = el.value;
    } else if (el.value !== "") out[el.name] = el.value;
  }
  return out;
}

export function writeValues(root: Element, values: Values): void {
  for (const el of controls(root)) {
    if (!keepable(el)) continue;
    // A field the draft knows nothing about keeps its default. An unticked box stays unticked.
    if (el.type === "checkbox") (el as HTMLInputElement).checked = values[el.name] === el.value;
    else if (!(el.name in values)) continue;
    else if (el.type === "radio") (el as HTMLInputElement).checked = values[el.name] === el.value;
    else el.value = values[el.name];
  }
}

/** Today on the visitor's clock, as a date input writes it. toISOString() would give the day in London. */
export function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

export const niceDate = (ymd: string): string =>
  new Date(ymd + "T00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/** What is wrong with one field, in words a visitor understands. "" when it is fine. */
export function problem(el: Field): string {
  const value = el.value.trim(),
    type = el.type,
    data = el.dataset;
  const tick = type === "radio" || type === "checkbox";
  if (el.required && (tick ? el.validity.valueMissing : !value)) {
    if (data.missing) return data.missing;
    if (type === "radio" || el.tagName === "SELECT") return "Pick one";
    return type === "checkbox" ? "Tick this box to go on" : type === "date" ? "Pick a date" : "Fill this in";
  }
  if (!value) return "";
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return "This doesn't look like an email address. Check the part after the @";
  if (type === "tel" && value.replace(/\D/g, "").length < 7) return "This phone number looks too short";
  if (type === "date") {
    const min = el.getAttribute("min");
    if (min && value < min) return min === today() ? "Pick today or a later date" : `Pick ${niceDate(min)} or later`;
    const closed = (data.closed || "").split(",").filter(Boolean).map(Number);
    if (closed.includes(new Date(value + "T00:00").getDay()))
      return data.closedMessage || "We're closed that day. Pick another one";
  }
  const least = Number(el.getAttribute("minlength") || 0);
  if (value.length < least) return `Write at least ${least} characters`;
  if (!el.validity.valid) return data.format || "Check this answer";
  return "";
}

/** Every field inside root that needs a change, one per name, in page order. */
export function check(root: Element, files: File[]): { el: Field; message: string }[] {
  const out: { el: Field; message: string }[] = [],
    seen = new Set<string>();
  for (const el of controls(root)) {
    if (seen.has(el.name)) continue;
    seen.add(el.name);
    const message =
      el.type !== "file"
        ? problem(el)
        : el.required && !files.length
          ? el.dataset.missing || "Add at least one file"
          : "";
    if (message) out.push({ el, message });
  }
  return out;
}

/** The answers of one step as [question, answer], for the "check before you send" list. */
export function summary(step: Element, files: File[]): [string, string][] {
  const rows: [string, string][] = [];
  for (const el of controls(step)) {
    const tick = el.type === "radio" || el.type === "checkbox";
    if (el.type === "hidden" || el.type === "password" || (tick && !(el as HTMLInputElement).checked)) continue;
    const label = el.closest(".sf-field")?.querySelector(".sf-label")?.cloneNode(true) as Element | undefined;
    label?.querySelector(".sf-opt")?.remove();
    const value =
      el.type === "file"
        ? files.map((f) => f.name).join(", ")
        : el.type === "radio"
          ? el.closest("label")!.textContent!.trim()
          : el.type === "checkbox"
            ? "Yes"
            : el.type === "date" && el.value
              ? niceDate(el.value)
              : el instanceof HTMLSelectElement
                ? el.value
                  ? el.selectedOptions[0].text
                  : ""
                : el.value.trim();
    if (value) rows.push([label?.textContent?.trim() || el.name, value]);
  }
  return rows;
}

export const size = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Adds the picked files to the ones already there, and says why any was left out. */
export function addFiles(have: File[], picked: File[], input: HTMLInputElement): { files: File[]; error: string } {
  const maxFiles = Number(input.dataset.maxFiles || 10),
    maxMb = Number(input.dataset.maxMb || 10);
  const accept = input.accept
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);
  const fits = (f: File) =>
    !accept.length ||
    accept.some((a) =>
      a.startsWith(".")
        ? f.name.toLowerCase().endsWith(a)
        : a.endsWith("/*")
          ? f.type.startsWith(a.slice(0, -1))
          : f.type === a,
    );
  const files = [...have],
    errors: string[] = [];
  for (const f of picked) {
    if (files.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) continue;
    if (!fits(f)) errors.push(`${f.name} is not a kind of file we take`);
    else if (f.size > maxMb * 1024 * 1024) errors.push(`${f.name} is ${size(f.size)}. The limit is ${maxMb} MB`);
    else if (files.length >= maxFiles) errors.push(`${f.name} was left out. You can add up to ${maxFiles} files`);
    else files.push(f);
  }
  return { files, error: errors.join(". ") };
}

/** The draft in this browser. When storage is blocked or full it says so in the console, and save() returns false. */
export function draftStore(key: string, days = 7) {
  const noStorage = (e: unknown) => console.warn("step-forms: this browser would not keep the draft", e);
  const clear = () => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      noStorage(e);
    }
  };
  return {
    clear,
    load(): Draft | null {
      try {
        const d = JSON.parse(localStorage.getItem(key) || "null") as Draft | null;
        if (d && d.values && Date.now() - d.at < days * 864e5) return d;
        if (d) clear();
      } catch (e) {
        noStorage(e);
        clear();
      }
      return null;
    },
    save(d: Draft): boolean {
      try {
        localStorage.setItem(key, JSON.stringify(d));
        return true;
      } catch (e) {
        noStorage(e);
        return false;
      }
    },
  };
}

const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

/**
 * One id for one set of answers. Sending the same answers again keeps the id, so your server can drop
 * the repeat. Changed answers get a new id, so a correction is never dropped as a repeat.
 */
export function idFor(draft: { id: string; sig: string }, values: Values, files: File[]): { id: string; sig: string } {
  const sig = JSON.stringify([Object.entries(values).sort(), files.map((f) => [f.name, f.size, f.lastModified])]);
  return draft.id && draft.sig === sig ? { id: draft.id, sig } : { id: newId(), sig };
}

/** A short form of the id that a person can read out on the phone. */
export const reference = (id: string): string =>
  id
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 8)
    .toUpperCase()
    .replace(/(.{4})/, "$1-");

/** A reply that is not JSON (a "thank you" web page, or nothing) reads as no reply. */
const json = (text: string): any => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Posts the form. Never throws: every way it can fail comes back as a Result. */
export function send(
  url: string,
  body: FormData,
  { headers = {} as Values, timeout = 20000, onProgress = undefined as ((part: number) => void) | undefined } = {},
): Promise<Result> {
  const fail = (why: string, more?: Partial<Result>): Result => ({ ok: false, why, message: SAY[why], ...more });
  return new Promise((resolve) => {
    if (!url) return resolve(fail("setup"));
    if (navigator.onLine === false) return resolve(fail("offline"));
    // "demo" is for trying the form: it sends nothing.
    if (url === "demo") return void setTimeout(() => resolve({ ok: true, demo: true }), 700);
    const xhr = new XMLHttpRequest();
    let timer = 0,
      late = false;
    // The clock starts again each time part of an upload gets through, so a slow phone is not cut off.
    const watch = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        late = true;
        xhr.abort();
      }, timeout);
    };
    const done = (r: Result) => {
      clearTimeout(timer);
      resolve(r);
    };
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    if (onProgress)
      xhr.upload.onprogress = (e) => {
        watch();
        if (e.lengthComputable) onProgress(e.loaded / e.total);
      };
    xhr.onerror = () => done(fail(navigator.onLine === false ? "offline" : "network"));
    xhr.onabort = () => done(fail(late ? "timeout" : "network"));
    xhr.onload = () => {
      const status = xhr.status,
        reply = json(xhr.responseText);
      // Some form services answer 200 and put success: false in the body.
      if (status >= 200 && status < 300 && reply?.success !== false && reply?.ok !== false) return done({ ok: true });
      if (status === 413) return done(fail("large"));
      if (status === 429) return done(fail("busy"));
      if (status === 408 || status >= 500) return done(fail("server"));
      // { errors: { email: "..." } } or { errors: [{ field: "email", message: "..." }] }
      const fields: Values = {};
      const list: [string, unknown][] = Array.isArray(reply?.errors)
        ? reply.errors.map((e: any) => [e.field, e.message])
        : Object.entries(reply?.errors || {});
      for (const [name, text] of list) if (name) fields[name] = String(text);
      if (Object.keys(fields).length) return done(fail("fields", { fields }));
      done(
        fail("refused", { message: `${SAY.refused} (${status >= 300 ? "Error " + status : "The server said no"})` }),
      );
    };
    watch();
    xhr.send(body);
  });
}

// ---------- the form frame: steps, errors, sending, the thank-you ----------

export type StepFormProps = {
  /** Where the answers go. "demo" sends nothing. */
  endpoint?: string;
  /** Called once, after your server has said yes. */
  onSent?: (values: Values) => void;
  /** The title of the thank-you panel, and the line under it. */
  doneTitle?: string;
  doneMessage?: string;
  /** Shown under an error, so a lead is not lost when your server is down. Example: "Or call 555 0100" */
  fallback?: string;
  /** Also send the submission id as this request header. Your server must allow it (CORS). */
  idempotencyHeader?: string;
  /** Seconds without an answer before we give up. 20 if not set. */
  timeout?: number;
  /** Extra fields your form service wants, such as { access_key: "..." } */
  extra?: Values;
};

type Shell = StepFormProps & {
  name: string;
  title: string;
  sendLabel: string;
  steps: number;
  review?: boolean;
  /** The <section data-step> blocks. */
  children: (field: FieldParts) => ReactNode;
};

type Row = { step: number; question: string; answer: string };

type FieldParts = {
  at: number;
  /** Spread on an input: marks it when its answer needs a change. */
  bad: (name: string) => object;
  /** Put after an input: says what to change. */
  why: (name: string) => ReactNode;
  fileList: ReactNode;
  review: ReactNode;
};

function StepShell({
  name,
  title,
  sendLabel,
  steps,
  review,
  children,
  endpoint = "demo",
  onSent,
  doneTitle = "Sent",
  doneMessage = "Thanks, we have your answers.",
  fallback,
  idempotencyHeader,
  extra,
  timeout = 20,
}: Shell) {
  const last = steps - 1;
  const form = useRef<HTMLFormElement>(null);
  const [at, setAt] = useState(0);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: "", extra: "" });
  const [errors, setErrors] = useState<Values>({});
  const [files, setFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [restored, setRestored] = useState(false);
  const [saved, setSaved] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<{ demo?: boolean; id: string; values: Values } | null>(null);
  const [focus, setFocus] = useState<{ on: "heading" | string; n: number }>({ on: "", n: 0 });
  const [round, setRound] = useState(0); // a new round empties the form
  // What events read right away, without waiting for a render.
  const now = useRef({
    at: 0,
    busy: false,
    waiting: false,
    online: false,
    toReview: false,
    files: [] as File[],
    key: { id: "", sig: "" },
  });
  const store = () => draftStore(`stepform:${name}:${location.pathname}`);
  const root = () => form.current!;
  const sections = () => Array.from(root().querySelectorAll<HTMLElement>("[data-step]"));
  const picker = () => root().querySelector<HTMLInputElement>('input[type="file"]');

  const keep = (list: File[]) => {
    now.current.files = list;
    setFiles(list);
  };
  const lock = (on: boolean) => {
    for (const s of sections()) s.inert = on;
  }; // no edits while it is on its way

  const save = () => {
    const values = readValues(root()),
      list = now.current.files;
    if (!Object.keys(values).length && !list.length) {
      store().clear();
      return setSaved(false);
    }
    setSaved(
      store().save({
        values,
        step: now.current.at,
        ...now.current.key,
        files: list.map((f) => f.name),
        at: Date.now(),
      }),
    );
  };

  const go = (to: number, on: string = "heading") => {
    now.current.at = to;
    setAt(to);
    if (to < last) {
      now.current.waiting = false;
      setMessage({ text: "", extra: "" });
    }
    if (review && to === last)
      setRows(
        sections()
          .slice(0, last)
          .flatMap((s, step) =>
            summary(s, now.current.files).map(([question, answer]) => ({ step, question, answer })),
          ),
      );
    if (on) setFocus((f) => ({ on, n: f.n + 1 }));
  };

  // Marks what is wrong in one step. False, and the focus on the first one, when something is.
  const fine = (i: number) => {
    const section = sections()[i],
      wrong = check(section, now.current.files);
    setErrors((e) => {
      const out = { ...e };
      for (const el of controls(section)) delete out[el.name];
      for (const w of wrong) out[w.el.name] = w.message;
      return out;
    });
    if (!wrong.length) return true;
    const first = wrong[0].el.name;
    if (now.current.at !== i) go(i, first);
    else setFocus((f) => ({ on: first, n: f.n + 1 }));
    return false;
  };

  const deliver = async () => {
    const m = now.current;
    if (m.busy) return;
    for (let i = 0; i <= last; i++) if (!fine(i)) return;
    m.busy = true;
    m.waiting = m.online = false;
    const body = new FormData(root()),
      input = picker();
    if (input) {
      body.delete(input.name);
      for (const f of m.files) body.append(input.name, f);
    }
    for (const [k, v] of Object.entries(extra || {})) body.set(k, v);
    m.key = idFor(m.key, readValues(root()), m.files);
    save();
    body.set("submission_id", m.key.id);
    lock(true);
    setBusy(true);
    setMessage({ text: "", extra: "" });
    setProgress(input && m.files.length ? 0 : null);
    const result = await send(endpoint, body, {
      headers: idempotencyHeader ? { [idempotencyHeader]: m.key.id } : {},
      timeout: timeout * 1000,
      onProgress: input && m.files.length ? setProgress : undefined,
    });
    m.busy = false;
    lock(false);
    setBusy(false);
    setProgress(null);
    if (document.activeElement === document.body)
      root().querySelector<HTMLElement>(".sf-next")!.focus({ preventScroll: true });
    if (result.ok) {
      const values: Values = {};
      body.forEach((v, k) => {
        const text = v instanceof File ? v.name : v;
        values[k] = k in values ? `${values[k]}, ${text}` : text;
      });
      store().clear();
      root().reset(); // or Firefox types the old answers back in after a reload
      setDone({ demo: result.demo, id: m.key.id, values });
      setFocus((f) => ({ on: "done", n: f.n + 1 }));
      return onSent?.(values);
    }
    // The line can also go while it is on its way. Then it is sent again too, with the same id, when the connection returns, or now if it already did.
    m.waiting = ["offline", "network", "timeout"].includes(result.why!);
    if (m.waiting && m.online) return void deliver();
    const fields = Object.entries(result.fields || {});
    const named = fields.filter(([k]) => controls(root()).some((c) => c.name === k));
    if (named.length) {
      const first = controls(root()).find((c) => c.name === named[0][0])!;
      go(
        sections().findIndex((s) => s.contains(first)),
        first.name,
      );
      setErrors(Object.fromEntries(named));
    }
    // A server that complains about a field this form doesn't have is shown as its own words.
    const text = fields.length && !named.length ? fields.map(([, v]) => v).join(". ") : result.message!;
    setMessage({ text, extra: result.why === "offline" || result.why === "fields" ? "" : fallback || "" });
  };

  const reset = () => {
    store().clear();
    now.current = {
      at: 0,
      busy: false,
      waiting: false,
      online: false,
      toReview: false,
      files: [],
      key: { id: "", sig: "" },
    };
    setFiles([]);
    setErrors({});
    setRestored(false);
    setSaved(false);
    setDone(null);
    setRound((r) => r + 1);
    go(0);
  };

  // Brings the draft back once the form is on the page.
  useEffect(() => {
    for (const el of root().querySelectorAll<HTMLInputElement>("input[data-from-today]")) el.min = today();
    setReady(true);
    const draft = store().load();
    if (!draft) return;
    writeValues(root(), draft.values);
    now.current.key = { id: draft.id, sig: draft.sig };
    setRestored(true);
    let step = Math.min(draft.step, last);
    const input = picker();
    // Files are not kept in a draft, so go back to where they are picked and say so.
    if (input && draft.files.length) {
      step = Math.min(
        step,
        sections().findIndex((s) => s.contains(input)),
      );
      setErrors({
        [input.name]: `Pick your files again: ${draft.files.join(", ")}. Files are not kept after a reload`,
      });
    }
    go(step, "");
  }, []);

  // Dates are set again after "Send another" has emptied the form.
  useEffect(() => {
    if (round) for (const el of root().querySelectorAll<HTMLInputElement>("input[data-from-today]")) el.min = today();
  }, [round]);

  useEffect(() => {
    if (!focus.on) return;
    const target =
      focus.on === "done"
        ? root().querySelector<HTMLElement>(".sf-done h3")
        : focus.on === "heading"
          ? sections()[now.current.at].querySelector<HTMLElement>("h3")
          : controls(root()).find((c) => c.name === focus.on);
    target?.focus({ preventScroll: focus.on === "heading" });
    if (root().getBoundingClientRect().top < 0) root().scrollIntoView({ block: "start" });
  }, [focus]);

  useEffect(() => {
    const online = () => {
      now.current.online = true;
      if (now.current.waiting && now.current.at === last) void deliver();
    };
    // A file dropped beside the box would open in the tab and take the visitor away from the form.
    const stay = (e: globalThis.DragEvent) => {
      if (picker() && e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    addEventListener("online", online);
    addEventListener("dragover", stay);
    addEventListener("drop", stay);
    return () => {
      removeEventListener("online", online);
      removeEventListener("dragover", stay);
      removeEventListener("drop", stay);
    };
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const m = now.current;
    if (m.at === last) return void deliver(); // deliver() holds the lock
    if (!fine(m.at)) return;
    const to = m.toReview && review ? last : m.at + 1;
    m.toReview = false;
    go(to);
    save();
  };

  const take = (list: FileList) => {
    const input = picker()!,
      added = addFiles(now.current.files, Array.from(list), input);
    keep(added.files);
    input.value = "";
    setErrors((e) => ({ ...e, [input.name]: added.error }));
    save();
  };

  const input = (e: FormEvent) => {
    const el = e.target as Field;
    if (el.type === "file") return take((el as HTMLInputElement).files!);
    if (errors[el.name] && !check(el.closest(".sf-field")!, now.current.files).length)
      setErrors(({ [el.name]: _, ...rest }) => rest);
    if (now.current.waiting) {
      now.current.waiting = false;
      setMessage({ text: "", extra: "" });
    }
    save();
  };

  const errorId = (field: string) => `${name}-${field}-error`;
  const parts: FieldParts = {
    at,
    bad: (field) => (errors[field] ? { "aria-invalid": true, "aria-describedby": errorId(field) } : {}),
    why: (field) =>
      errors[field] ? (
        <p className="sf-err" id={errorId(field)}>
          {errors[field]}
        </p>
      ) : null,
    fileList: (
      <ul>
        {files.map((f) => (
          <li key={f.name + f.size + f.lastModified}>
            <span>
              {f.name} ({size(f.size)})
            </span>
            <button
              type="button"
              className="sf-link"
              aria-label={`Remove ${f.name}`}
              onClick={() => {
                keep(now.current.files.filter((x) => x !== f));
                save();
                picker()!.focus();
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    ),
    review: (
      <dl>
        {rows.map((r) => (
          <div key={r.step + r.question}>
            <dt>{r.question}</dt>
            <dd>{r.answer}</dd>
            <button
              type="button"
              className="sf-link"
              aria-label={`Change ${r.question}`}
              onClick={() => {
                if (now.current.busy) return;
                now.current.toReview = true;
                go(r.step);
              }}
            >
              Change
            </button>
          </div>
        ))}
      </dl>
    ),
  };

  const over = (e: DragEvent, on: boolean) => {
    const zone = (e.target as Element).closest(".sf-drop");
    if (!zone) return;
    e.preventDefault();
    zone.classList.toggle("sf-over", on);
  };

  return (
    <form
      ref={form}
      className={done ? "sf sf-sent" : "sf"}
      method="post"
      noValidate
      onSubmit={submit}
      onChange={input}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.repeat) e.preventDefault();
      }}
      onDragOver={(e) => over(e, true)}
      onDragLeave={(e) => over(e, false)}
      onDrop={(e) => {
        if (!(e.target as Element).closest(".sf-drop")) return;
        over(e, false);
        take(e.dataTransfer.files);
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <h2 className="sf-title">{title}</h2>
      <div className="sf-progress">
        <p>
          Step {at + 1} of {steps}
        </p>
        <div className="sf-bar">
          {Array.from({ length: steps }, (_, i) => (
            <span key={i} className={i <= at ? "sf-on" : ""} />
          ))}
        </div>
      </div>
      {restored && (
        <p className="sf-restored">
          We kept what you typed last time.
          <button type="button" className="sf-link" onClick={reset}>
            Start over
          </button>
        </p>
      )}
      <Fragment key={round}>{children(parts)}</Fragment>
      {progress !== null && <progress max={1} value={progress} aria-label="Upload progress" />}
      <div className="sf-status" role="status">
        {message.text}
        {message.extra && <strong>{message.extra}</strong>}
      </div>
      <div className="sf-actions">
        {at > 0 && (
          <button type="button" className="sf-back" aria-disabled={busy} onClick={() => now.current.busy || go(at - 1)}>
            Back
          </button>
        )}
        <button
          type="submit"
          className="sf-next"
          disabled={!ready}
          aria-disabled={busy}
          onClick={(e) => {
            if (e.detail > 1) e.preventDefault();
          }}
        >
          {busy
            ? "Sending…"
            : at < last
              ? now.current.toReview
                ? "Back to summary"
                : "Next"
              : message.text
                ? "Try again"
                : sendLabel}
        </button>
      </div>
      {saved && <p className="sf-saved">Saved on this device</p>}
      {done && (
        <div className="sf-done">
          <h3 tabIndex={-1}>{done.demo ? "Demo: nothing was sent" : doneTitle}</h3>
          <p>{done.demo ? "Give the form your own endpoint to send for real. It would get:" : doneMessage}</p>
          {done.demo ? (
            <dl>
              {Object.entries(done.values).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="sf-ref">Reference {reference(done.id)}</p>
          )}
          <button type="button" className="sf-back" onClick={reset}>
            Send another
          </button>
        </div>
      )}
    </form>
  );
}

// ---------- your questions ----------
export default function BookingForm(props: StepFormProps) {
  return (
    <StepShell
      {...props}
      name="booking"
      title="Book a time"
      sendLabel="Ask for this time"
      doneMessage={props.doneMessage ?? "Thanks. We'll email you to confirm the time."}
      steps={4}
      review
    >
      {({ at, bad, why, review }) => (
        <>
          <section data-step="" hidden={at !== 0}>
            <h3 tabIndex={-1}>What would you like to book?</h3>
            <fieldset className="sf-field">
              <legend className="sf-label">Appointment</legend>
              <div className="sf-choices">
                <label className="sf-choice">
                  <input
                    type="radio"
                    name="service"
                    value="First visit, 30 minutes"
                    required
                    data-missing="Pick an appointment"
                    {...bad("service")}
                  />
                  <span>First visit, 30 minutes</span>
                </label>
                <label className="sf-choice">
                  <input type="radio" name="service" value="Full session, 60 minutes" required {...bad("service")} />
                  <span>Full session, 60 minutes</span>
                </label>
                <label className="sf-choice">
                  <input type="radio" name="service" value="Call-out to you, 90 minutes" required {...bad("service")} />
                  <span>Call-out to you, 90 minutes</span>
                </label>
              </div>
              {why("service")}
            </fieldset>
          </section>
          <section data-step="" hidden={at !== 1}>
            <h3 tabIndex={-1}>Pick a day and time</h3>
            <div className="sf-field">
              <label className="sf-label" htmlFor="booking-date">
                Day
              </label>
              <input
                id="booking-date"
                name="date"
                type="date"
                data-from-today=""
                data-closed="0"
                data-closed-message="We're closed on Sundays. Pick another day"
                required
                data-missing="Pick a day"
                {...bad("date")}
              />
              {why("date")}
            </div>
            <fieldset className="sf-field">
              <legend className="sf-label">Time</legend>
              <div className="sf-choices sf-grid">
                <label className="sf-choice">
                  <input type="radio" name="time" value="09:00" required data-missing="Pick a time" {...bad("time")} />
                  <span>9:00 am</span>
                </label>
                <label className="sf-choice">
                  <input type="radio" name="time" value="10:30" required {...bad("time")} />
                  <span>10:30 am</span>
                </label>
                <label className="sf-choice">
                  <input type="radio" name="time" value="13:00" required {...bad("time")} />
                  <span>1:00 pm</span>
                </label>
                <label className="sf-choice">
                  <input type="radio" name="time" value="14:30" required {...bad("time")} />
                  <span>2:30 pm</span>
                </label>
                <label className="sf-choice">
                  <input type="radio" name="time" value="16:00" required {...bad("time")} />
                  <span>4:00 pm</span>
                </label>
              </div>
              {why("time")}
            </fieldset>
          </section>
          <section data-step="" hidden={at !== 2}>
            <h3 tabIndex={-1}>Who is it for?</h3>
            <div className="sf-field">
              <label className="sf-label" htmlFor="booking-name">
                Your name
              </label>
              <input
                id="booking-name"
                name="name"
                autoComplete="name"
                enterKeyHint="next"
                required
                data-missing="Enter your name"
                {...bad("name")}
              />
              {why("name")}
            </div>
            <div className="sf-field">
              <label className="sf-label" htmlFor="booking-email">
                Email
              </label>
              <input
                id="booking-email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                enterKeyHint="next"
                required
                data-missing="Enter your email address"
                {...bad("email")}
              />
              {why("email")}
            </div>
            <div className="sf-field">
              <label className="sf-label" htmlFor="booking-phone">
                Phone
              </label>
              <input
                id="booking-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                enterKeyHint="next"
                required
                data-missing="Enter a phone number in case plans change"
                {...bad("phone")}
              />
              {why("phone")}
            </div>
            <div className="sf-field">
              <label className="sf-label" htmlFor="booking-notes">
                Anything we should know? <span className="sf-opt">(optional)</span>
              </label>
              <textarea id="booking-notes" name="notes" rows={3} maxLength={2000} {...bad("notes")} />
              {why("notes")}
            </div>
          </section>
          <section data-step="" data-review="" hidden={at !== 3}>
            <h3 tabIndex={-1}>Check and send</h3>
            {review}
          </section>
        </>
      )}
    </StepShell>
  );
}

const CSS = `
/* Change these to match your site. */
.sf{--sf-accent:#1f5c4a;--sf-ink:#1d2321;--sf-soft:#58625e;--sf-line:#d6dbd8;--sf-edge:#858f89;--sf-bg:#fff;--sf-tint:#f2f4f2;--sf-bad:#a32b1c;--sf-radius:8px}
.sf{box-sizing:border-box;display:flex;flex-direction:column;gap:20px;width:100%;max-width:480px;margin:0 auto;padding:24px;text-align:left;font-size:16px;line-height:1.5;color:var(--sf-ink);background:var(--sf-bg);border:1px solid var(--sf-line);border-radius:calc(var(--sf-radius) + 8px)}
.sf *,.sf *::before,.sf *::after{box-sizing:border-box}
.sf[hidden],.sf [hidden],.sf-sent>:not(.sf-done){display:none!important}
.sf h2,.sf h3,.sf p,.sf dl,.sf dd,.sf ul,.sf fieldset{margin:0;padding:0;border:0}
.sf .sf-title{font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-.01em;color:inherit}
.sf h3{font-size:18px;line-height:1.3;font-weight:600;color:inherit;outline:0}
.sf-progress{display:grid;gap:8px;font-size:14px;color:var(--sf-soft);font-variant-numeric:tabular-nums}
.sf-bar{display:flex;gap:4px}.sf-bar span{flex:1;height:4px;border-radius:2px;background:var(--sf-line)}.sf-bar .sf-on{background:var(--sf-accent)}
.sf [data-step]{display:grid;gap:16px;min-width:0}
.sf-field{display:grid;gap:6px;min-width:0}
.sf .sf-label{display:block;float:none;width:auto;margin:0;padding:0;font-size:15px;font-weight:500;color:inherit}
.sf fieldset .sf-label{margin-bottom:6px}
.sf-opt{font-weight:400;color:var(--sf-soft)}
.sf input:not([type=radio],[type=checkbox],[type=file]),.sf select,.sf textarea{width:100%;min-height:48px;margin:0;padding:10px 12px;font:inherit;font-size:16px;color:inherit;background:var(--sf-bg);border:1px solid var(--sf-edge);border-radius:var(--sf-radius)}
.sf textarea{resize:vertical}
/* Safari keeps its own small drop-down unless told not to; the arrow is then ours. */
.sf select{-webkit-appearance:none;appearance:none;padding-right:36px;background:var(--sf-bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%2358625e' stroke-width='1.5'%3E%3Cpath d='M1 1.5l5 5 5-5'/%3E%3C/svg%3E") no-repeat right 14px center}
.sf [aria-invalid]:not([type=radio],[type=checkbox],[type=file]){border-color:var(--sf-bad);border-width:2px}
.sf :focus-visible{outline:2px solid var(--sf-accent);outline-offset:2px}.sf h3:focus-visible{outline:0}
.sf-choices{display:grid;gap:8px}.sf-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}
.sf .sf-choice{display:flex;align-items:center;gap:10px;min-height:48px;margin:0;padding:8px 12px;border:1px solid var(--sf-line);border-radius:var(--sf-radius);cursor:pointer}
.sf-choice:has(:checked){border-color:var(--sf-accent);box-shadow:inset 0 0 0 1px var(--sf-accent);background:var(--sf-tint)}
.sf-choice input{flex:none;width:18px;height:18px;margin:0;accent-color:var(--sf-accent)}
.sf .sf-err{font-size:14px;color:var(--sf-bad)}
.sf .sf-drop{position:relative;display:grid;gap:4px;justify-items:center;margin:0;padding:24px 16px;text-align:center;border:1px dashed var(--sf-edge);border-radius:var(--sf-radius);background:var(--sf-tint);cursor:pointer}
.sf-drop input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.sf-drop strong{font-weight:600;color:var(--sf-accent)}.sf-drop span{font-size:14px;color:var(--sf-soft)}
.sf-drop:focus-within{outline:2px solid var(--sf-accent);outline-offset:2px}.sf-drop.sf-over{border-style:solid;border-color:var(--sf-accent)}
.sf ul{list-style:none}.sf li{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;border-bottom:1px solid var(--sf-line);font-size:15px}.sf li span{min-width:0;overflow-wrap:anywhere}
.sf dl>div{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--sf-line)}
.sf dt{grid-column:1;font-size:14px;color:var(--sf-soft)}.sf dd{grid-column:1;overflow-wrap:anywhere;white-space:pre-line}.sf dl .sf-link{grid-column:2;grid-row:1/span 2}
.sf .sf-link{flex:none;width:auto;min-height:44px;margin:0;padding:0 4px;font:inherit;font-size:14px;color:var(--sf-accent);background:none;border:0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.sf .sf-restored{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;column-gap:12px;padding:0 12px;font-size:14px;background:var(--sf-tint);border-radius:var(--sf-radius)}
.sf-status{padding:12px 14px;font-size:15px;background:#fbeeea;border-radius:var(--sf-radius)}.sf-status:empty{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%)}
.sf-status strong{display:block;margin-top:4px}
.sf progress{width:100%;height:8px;accent-color:var(--sf-accent)}
.sf-actions{display:flex;gap:8px}
.sf .sf-next,.sf .sf-back{width:auto;min-height:48px;margin:0;padding:0 20px;font:inherit;font-weight:600;border-radius:var(--sf-radius);cursor:pointer}
.sf .sf-next{flex:1;color:#fff;background:var(--sf-accent);border:1px solid var(--sf-accent)}.sf .sf-next:hover{filter:brightness(1.12)}.sf .sf-next:disabled,.sf .sf-next[aria-disabled=true]{opacity:.65;cursor:progress}
.sf .sf-back{color:var(--sf-ink);background:var(--sf-bg);border:1px solid var(--sf-edge)}.sf .sf-back:hover{background:var(--sf-tint)}
.sf .sf-saved{margin-top:-8px;text-align:center;font-size:13px;color:var(--sf-soft)}
.sf-done{display:grid;gap:12px;justify-items:start}.sf-done dl{width:100%}
.sf .sf-ref{font-variant-numeric:tabular-nums;font-weight:600;letter-spacing:.04em;padding:8px 12px;border:1px dashed var(--sf-edge);border-radius:var(--sf-radius)}
@media(max-width:420px){.sf{padding:20px 16px}}
`;
