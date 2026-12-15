# MockTest

A static mock exam and MCQ quiz builder built with Astro. All data lives in the browser (localStorage), so no server is needed.

## Features
- Categories with a name, code, icon and colour; every quiz belongs to one category
- Create, edit, duplicate, export and import quizzes (JSON); draft and published states
- Eight question formats: single choice, multiple choice, true/false, short answer, fill in the blanks, matching, ordering, essay
- Enable or disable formats per quiz; the add-question form uses the first enabled format
- Bulk import from plain text (see the format guide in the editor)
- Take tests one question at a time: navigation, mark for review, countdown timer with auto-submit, confirm before submitting
- Settings with switches: format on/off, shuffle question order, shuffle answer options, show explanations
- Show results per quiz: at the end of the test, or on the go. On the go, feedback appears automatically once a question is answered, and the question locks when the student moves on.
- Scoring: each auto-graded question is worth one point; essays are reviewed manually
- Results with correct answers, explanations, percentage and pass mark
- Test history and analytics (average, best, pass rate, accuracy by question type)
- Sync across devices with one backup file: automatic in desktop Chrome/Edge, or download/restore by hand elsewhere

## Develop
```bash
npm install
npm run dev
```

## Build
```bash
npm run build      # outputs to dist/
npm run preview
```

## Test
End-to-end tests use Playwright and run against the built site.
```bash
npx playwright install chromium   # first time only
npm test                          # builds, then runs the suite
```
On a machine with Chrome installed, point the tests at it with `CHROME_PATH=/usr/bin/google-chrome npm test`.

CI (`.github/workflows/ci.yml`) runs the same build and tests on every push and pull request. The deploy workflow calls CI first, so a failing test blocks deployment.

## Sync across devices
The app still has no server or database. To keep a PC and a phone in step, **Settings → Sync across devices** can move all data (quizzes, categories and results) through a single JSON backup:

1. Put a file such as `mocktest-backup.json` in a folder your cloud drive already syncs (Dropbox, Google Drive, iCloud, Syncthing, …).
2. On desktop Chrome or Edge, choose that file with **Choose sync file…**. The app then reads it before the first render and writes every change back to it automatically. The chosen handle is remembered between visits; if the browser asks for permission again, press **Sync now**.
3. On a device without the File System Access API (e.g. a phone), use **Download backup** on one device and **Restore backup** on the other, picking the same file from the cloud folder.

Restoring merges rather than replaces: records are matched by `id` and the newest `updatedAt` wins, results are combined by id, and deletions are carried in the backup as tombstones so an older copy on the other device cannot bring them back. To move data without a cloud folder, download the backup and send the file to the other device.

## Deploy to GitHub Pages
1. In `astro.config.mjs`, set `site` to `https://<your-username>.github.io` and `base` to `/<your-repo-name>`.
2. In the repository settings, under Pages, choose **GitHub Actions** as the source.
3. Push to `main`. The workflow in `.github/workflows/deploy.yml` builds and publishes the site.

Each screen is a real path: `/` (dashboard of categories), `category/?id=…` (a category's quizzes), `new/?category=…`, `edit/?id=…`, `take/?id=…`, `result/?id=…`, `history/` and `settings/`. Each path is a built page, so direct links and reloads work on GitHub Pages without extra configuration.

## Known limits
- Data is per browser unless a sync file is connected. Clearing site data removes quizzes and results.
- An in-progress test is kept in this tab's sessionStorage and survives a reload; closing the tab discards it.
- Essay questions are not auto-marked.
