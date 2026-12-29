# Multi-step form template that saves a draft and cannot be sent twice by accident

Contact and booking forms in steps, in plain HTML or React. A reload, a lost connection or a double click does not lose or repeat what a visitor sent.

- **What it is:** complete forms, one file each, with no libraries. You connect your own server.
- **Free here:** a contact form (2 steps) and a booking request form (4 steps), each in HTML and in React with TypeScript, plus a small example server.
- **Install:** copy one block out of the `.html` file, or import the `.tsx` file.
- **Paid, $19 once:** a quote request form, a file upload form, and a script that tests your form in a real browser after you change it.
- **Where:** https://anvolworks.com/kits/step-forms/?ref=github-multi-step-form-save-draft&from=github

![Three states of the contact form: answers kept after a reload, sending while offline, and sent](docs/kept-offline-sent.png)

Left: after a reload, the answers are back. Middle: sent while offline, so it waits. Right: the connection returned and it was sent once.

## Try it

```bash
git clone https://github.com/ChrisWu132/multi-step-form-save-draft.git
```

Open `free/contact.html` or `free/booking.html` in a browser. Type something, then reload the page.

## Use it

**Plain HTML.** Copy everything between `copy from here` and `copy to here` into your page. On the `<form>` tag, put your address in place of `demo`:

```html
<form class="sf" action="https://your-site.com/api/contact" ...>
```

**React or Next.js.** Copy `free/contact-form.tsx` or `free/booking-form.tsx` into your components:

```tsx
import ContactForm from "@/components/contact-form";

<ContactForm endpoint="/api/contact" />
```

Until you set an address, the form sends nothing and shows what it would have sent.

**With Claude Code, Codex or Cursor**, put the files in your project and say:

> Read GUIDE.md and add the booking form to my site.

## Your server

The form posts ordinary `multipart/form-data`: one field for each answer, and a `submission_id`. Nothing goes through us. Two rules make it safe to retry:

1. Answer with a success status only after you have saved it.
2. If you already have that `submission_id`, save nothing and answer with success.

```ts
// app/api/contact/route.ts (Next.js)
export async function POST(request: Request) {
  const form = await request.formData();
  const id = String(form.get("submission_id"));
  if (!(await alreadySaved(id))) await save(id, form);
  return Response.json({ ok: true });
}
```

To try the whole path on your machine, run `node free/receiver.mjs` and use `http://localhost:8787` as the address. It saves each submission in `./inbox`.

The browser cannot promise "never twice" alone: a connection can break after the server has saved and before it answers. That is what the id is for.

## What happens when something goes wrong

| The visitor | The form |
|---|---|
| Reloads or closes the tab halfway | Brings back the answers and the step, for 7 days, in that browser |
| Presses Send with no connection | Says so, keeps everything, and sends when the connection returns if the page is still open |
| Loses the connection while it is being sent | Sends it again by itself when the connection returns, with the same `submission_id` |
| Hits a server error or a timeout | Says what happened and offers to try again |
| Double-clicks, or presses Enter twice | Sends once |
| Tries again after a broken connection | Uses the same `submission_id`, so your server can drop the repeat |
| Leaves a box empty | Puts a sentence next to the box and moves the cursor there |

On a shared computer, the next person can see a draft that was not sent. "Start over" clears it.

## When something else is better

- **People should book a real free slot in your calendar:** use a booking service such as Cal.com. This form only asks for a time.
- **You use React with shadcn and will write the sending code yourself:** RigidUI has a free multi-step wrapper.
- **You need branching questions or many question types:** look at [SurveyJS](https://github.com/surveyjs/survey-library).
- **You do not want to run a server:** use a hosted form builder.

[GUIDE.md](GUIDE.md) is written for a coding agent and covers changing questions, words, colors and closed days. It also names the paid files, which are not in this repository.

## License

You may use the files in any number of your own and your clients' projects, commercial or not. You may not resell or republish them as a template. This is not an open source license: see [LICENSE.txt](LICENSE.txt).

Made by Anvol, Inc. Questions: open an issue, or chris@anvol.dev.
