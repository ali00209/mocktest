# MockTest

A static mock exam and MCQ quiz builder built with Astro. All data lives in the browser (localStorage), so no server is needed.

## Features
- Categories with a name and code; every quiz belongs to one category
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

## Deploy to GitHub Pages
1. In `astro.config.mjs`, set `site` to `https://<your-username>.github.io` and `base` to `/<your-repo-name>`.
2. In the repository settings, under Pages, choose **GitHub Actions** as the source.
3. Push to `main`. The workflow in `.github/workflows/deploy.yml` builds and publishes the site.

Each screen is a real path: `/` (dashboard), `new/`, `edit/?id=…`, `take/?id=…`, `result/?id=…`, `history/`. Each path is a built page, so direct links and reloads work on GitHub Pages without extra configuration.

## Known limits
- Data is per browser. Clearing site data removes quizzes and results.
- An in-progress test is not saved if the page is reloaded.
- Essay questions are not auto-marked.
