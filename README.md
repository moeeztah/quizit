# QuizIT

Offline multiple-choice exam study PWA. Pure static HTML/CSS/vanilla JS — no
backend, no build step, no API keys, no analytics. Reads local JSON question
banks and works fully offline after the first load.

## Run locally

Service workers require `http://` (not `file://`), so serve the folder with
any static file server. From this directory:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser. On first load it registers
the service worker, which caches the app shell and every question bank listed
in `tests/index.json` for offline use.

## Add a new test

1. Create a new JSON file in `/tests/` following this schema:

   ```json
   {
     "title": "Bank title shown on the home screen",
     "questions": [
       {
         "q": "Question text",
         "options": ["Option A", "Option B", "Option C", "Option D"],
         "answer": [2],
         "explanation": "Optional explanation shown after answering."
       }
     ]
   }
   ```

   - `answer` is an array of **0-based indices** into `options`. One index =
     single-select (radio buttons). Multiple indices = "select all that
     apply" (checkboxes) — the question is only marked correct if the
     selected set exactly matches `answer`.
   - `explanation` is optional.

2. Add one line to `tests/index.json`:

   ```json
   { "id": "my-bank-id", "title": "My Bank Title", "file": "my-bank.json" }
   ```

3. Reload the app. The new bank appears on the home screen and gets
   precached by the service worker on the next install (bump `CACHE_NAME` in
   `sw.js` if you want existing installs to pick up the new file immediately).

## Deploy for free (so you can install it on your phone)

The service worker requires HTTPS — both options below provide it
automatically, no credit card needed.

### Option A — GitHub Pages

1. Push this folder to a GitHub repo.
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to "Deploy from a branch",
   pick your branch (e.g. `main`) and root folder `/`.
4. Save. GitHub gives you a URL like `https://<user>.github.io/<repo>/`.
5. Open that URL on your phone and use "Add to Home Screen" (Safari: Share →
   Add to Home Screen; Chrome/Android: menu → Install app).

### Option B — Cloudflare Pages

1. Push this folder to a GitHub (or GitLab) repo.
2. Go to the Cloudflare dashboard → **Workers & Pages → Create → Pages →
   Connect to Git**.
3. Pick the repo. Build settings: **Framework preset: None**, **Build
   command: (leave empty)**, **Build output directory: /** (project root).
4. Click **Save and Deploy**. Cloudflare gives you a URL like
   `https://<project>.pages.dev`.
5. Open it on your phone and "Add to Home Screen" the same way as above.

## Offline / cost notes

Everything runs locally in the browser — no servers, no API keys, no paid
services, no runtime network calls once the PWA is installed and cached.
