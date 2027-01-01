<div align="center">
  <img src="public/brand/main-logo.svg" alt="SSP" width="380" />
  <h1>SSP — Smart Study Planner</h1>
  <p><strong>A study planner for Egyptian secondary-school students: the ministry curriculum, split into daily sessions, with early warnings and quiz results going to the guardian when guardian reporting is in the student's plan, and to the student otherwise.</strong></p>
  <p><a href="https://study-psi-ashen.vercel.app/">Live app</a> · <a href="#run-it-locally">Run it locally</a> · <a href="#deploy">Deploy</a></p>
</div>

---

## What it is

SSP turns an official school year into a plan a student can actually follow. It ships the Ministry of Education book indexes for **216 textbooks** across three systems (general, Al-Azhar, baccalaureate) and six grades, maps every lesson to the pages it occupies, and spreads the year over the days the student actually has. The student sees one session a day, not a syllabus. Teachers only review and add questions; they are not linked to students.

It is built for Arabic first, RTL by default, and it works on a phone as an installable app.

<div align="center">
  <img src="docs/screenshots/entry.png" alt="Sign-up, step 1" width="260" />
  <img src="docs/screenshots/signup-plans.png" alt="Choosing a plan" width="260" />
</div>

## Features

**For the student**
- A four-step sign-up that asks the questions that decide the curriculum: stage, language track, education system, stream or baccalaureate track, and second language.
- The year's curriculum from the ministry book indexes, split into daily sessions by study hours and rest days, with automatic replanning and spaced review (3/7/21 days) from real completions.
- A focus timer, study streak, end-of-session quiz, lesson weakness signals, early warning, and a 7-day rescue plan.
- A mistake notebook with review flashcards, mixed exam simulation, placement diagnostic, lesson search, mastery map, and offline question packs for the week.
- Daily quest, weekly challenge and review, shareable progress card, printable week, calendar export, lesson notes, and a study buddy check-in with a local streak and no backend.
- Reminders at the student's own time, one a day, with a window rather than a nag.
- A two-week (14-day) trial that starts without an activation code.

**For the guardian**
- Quiz results, early warnings, and a weekly digest when guardian reporting is in the student's plan; otherwise they belong to the student.

**For the teacher and the admin**
- Student monitoring: KPIs, search by name, phone or student ID, and filters by plan and account state.
- A full student profile: personal data, subjects and progress, curriculum tree, plans, revision rounds.
- Activation codes, plan changes, device limits, and an audit log of every privileged action.
- A weekly measurement view built on twelve product events and one funnel, answering a single question: where do students stop.

## Stack

| Layer | Choice |
|---|---|
| UI | React 18 + TypeScript, Vite, Tailwind CSS |
| Data | Firebase (Firestore, Auth, Storage) with security rules tested in the emulator |
| Server | Vercel serverless functions in `api/` |
| Email | Resend |
| PWA | Self-hosted Cairo font, build-stamped service worker, installable on Android and iOS |

## Run it locally

```bash
npm install
cp .env.example .env.local     # fill in the Firebase values
npm run dev                    # http://localhost:5173
```

Checks:

```bash
npm test          # unit tests (node --test)
npm run build     # production build
```

Firestore rules have their own suite against the emulator; see `rules-tests/`.

## Environment variables

All of these are documented with their purpose in [`.env.example`](.env.example).

| Variable | Where | What it is |
|---|---|---|
| `VITE_FIREBASE_*` | browser | Firebase web config (api key, auth domain, project id, …) |
| `VITE_RECAPTCHA_SITE_KEY` | browser | reCAPTCHA v3 site key used during sign-up |
| `RECAPTCHA_SECRET_KEY` | server | the matching secret, used by `api/verify-captcha` |
| `RESEND_API_KEY` | server | sending key for the registration notification |
| `CRON_SECRET` | server | bearer token the reminder endpoint requires |
| `NOTIFY_TO`, `NOTIFY_FROM` | server | who the registration notification goes to and from |

## Deploy

The app deploys to **Vercel** from `main`; every push builds and publishes `study-psi-ashen.vercel.app`. Firestore rules deploy with `firebase deploy --only firestore:rules`.

The overnight work of 2026-12-21 is summarized, with its data fields, rules to deploy, emulator/CI checks, manual device checks, and open decisions, in [docs/OVERNIGHT-2026-12-21.md](docs/OVERNIGHT-2026-12-21.md) (Arabic). It is local work until it is pushed, reviewed, and deployed.

Two things worth knowing:

- **Cron.** `api/send-reminders` has to be called every 15 minutes: it sends each student at their own time and accepts a reminder for up to 180 minutes after it. Vercel's Hobby plan only allows daily cron jobs, so the real schedule is `.github/workflows/reminders.yml` (GitHub Actions, every 15 minutes). It needs one repository secret, `SSP_CRON_SECRET`, with the same value as `CRON_SECRET` on Vercel, and the workflow file has to be on `main`. The daily entry in `vercel.json` stays as a backstop: `lastSentOn` makes the endpoint idempotent, so an extra run never sends twice. Every successful run writes `cronHeartbeat/reminders` in Firestore, which is how a dead schedule shows up instead of looking like students with nothing to study.
- **Service worker.** It never calls `skipWaiting()` on install. A new build waits until the student accepts the update, so an open page is never left asking for chunks that no longer exist.

## Project structure

```
src/
  components/     auth, student, admin, plans, brand
  data/           ministry curriculum, academic stages, paths
  lib/            firebase, analytics, events, funnel, plans, reminders
api/              serverless functions (reminders, reCAPTCHA, notify)
scripts/          build-time helpers (curriculum builder, postbuild stamping)
tests/            unit tests
rules-tests/      Firestore rules against the emulator
```

## License

MIT — see [LICENSE](LICENSE).
