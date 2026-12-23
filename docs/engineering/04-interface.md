# 4. Interface

## Rules

1. **One goal per screen, one main button.** Everything else is quieter.
2. **Start with the scan, not a form.** The first screen is one box, like a chat assistant.
3. **Details stay folded.** Contrast, layers and technical notes open when asked for.
4. **Say it the way a doctor would.** "No model connected yet", not "endpoint error".
5. **The same place every time.** Cases on the side, the scan in the middle, the opinion next to it.
6. **Nothing is lost.** A new opinion never replaces an old one.
7. **Choices are in sight.** A doctor presses the exam or the model, and never opens a list to find it.
8. **Everything is on the screen.** The scan, its controls, the opinion and the report fit together on a laptop, whatever its height.
9. **Voxa asks only what it cannot find out.** Choices appear when it is not sure, or when the doctor wants to correct it.
10. **The logo never changes.** Voxa is a brand, so it is written the same way in every language.

## The words we chose

Voxa does not call anyone a patient. The Arabic screens say **الأصحاء**, "the healthy", and the English ones say **People**. Each person has a **health file**.

This was a human decision, not a technical one. A person who comes for a scan is more than an illness, and many scans show nothing wrong. The software should speak about people the way we wish for them.

Two limits keep this safe:

- The word never describes a result. A report shows the health file and what the doctor found, so nobody can read "healthy" as a diagnosis.
- The code and the database keep `patient`, because DICOM and FHIR use that word, and a hospital system has to connect to it one day.

## Screens

```mermaid
flowchart TD
  home[Home] --> demo[Private demo]
  home --> signup[Sign up] --> verify[Email code] --> start
  home --> signin[Sign in] --> start
  invite[Invitation link] --> start
  demo --> start
  start["New scan: person, then files"] --> case["Case: scan and opinion"]
  case --> report[Print view]
  start --> people[People] --> file[Health file] --> case
  start --> hospital["Hospital: doctors, models, plan, activity"] --> doctor["One doctor's scans"]
  start --> account["Account window: picture, name, language, password"]
  home --> plans[Payment] --> signup
  owner["Owner's page, on its own address"]
```

| Screen | Goal | Main button | Requirements |
|---|---|---|---|
| New scan | Choose the person, then give Voxa their scan | Read this scan | FR-07, FR-08, FR-10, FR-21, FR-26, FR-36, FR-40 |
| Case | Answer the model. The answer becomes the report beside the scan | Sign the report | FR-09 to FR-15, FR-27, FR-30 to FR-33, FR-37 to FR-39 |
| Print view | Print, or save as PDF | Print | FR-14 |
| People | Find a file | Search | FR-22, FR-23 |
| Health file | See the history | Open a scan | FR-23, FR-24, FR-28, FR-29 |
| Hospital: doctors | Give a doctor an account | Add a doctor | FR-03, FR-04 |
| One doctor | See their scans | Open a scan | FR-24 |
| Hospital: models | Connect a model, and see how each is doing | Connect a model | FR-17, FR-18 |
| Hospital: privacy | Choose numbers or names | None | FR-25 |
| Hospital: plan | Compare the plans | Choose | FR-06 |
| Hospital: activity | See who did what | None | FR-19, FR-28 |
| Owner | See how Voxa is used | None | FR-34, FR-35 |

## From requirement to code

This table is the check that nothing was forgotten. The tests for each line are in the [test plan](05-test-plan.md).

| Requirement | Screen | Code |
|---|---|---|
| FR-01, FR-02 | Sign up, Email code | `pages/api/auth/signup.ts`, `lib/codes.ts` |
| FR-03, FR-04 | Hospital: doctors, Invitation | `pages/api/invites`, `pages/api/members`, `pages/api/auth/join.ts` |
| FR-05 | Sign in, Account menu | `pages/api/auth`, `pages/api/account.ts` |
| FR-06 | Plans, Payment | `pages/checkout.astro`, `lib/plans.ts` |
| FR-07, FR-08 | New scan | `client/intake.ts`, `pages/api/cases` |
| FR-09, FR-31, FR-32, FR-33 | Case | `client/viewer.ts`, `client/marks.ts`, `client/tips.ts` |
| FR-30 | New scan, Case | `client/intake.ts`, `client/codecs.ts`, `lib/tasks.ts` |
| FR-10 to FR-13 | Case | `lib/cases.ts`, `pages/api/runs` |
| FR-36 | New scan, Case | `lib/recommend.ts`, `client/choices.ts` |
| FR-38 | Case | `client/reader.ts`, `client/reader.worker.ts`, `lib/reading.ts`, `lib/open-models.ts` |
| FR-39, FR-40 | New scan, Case | `client/series.ts`, `client/preview.ts`, `client/intake.ts`, `lib/sequence.ts` |
| FR-41 | Every screen | `components/Settings.astro`, `pages/api/account` |
| FR-14, FR-15, FR-27 | Case, Print view | `lib/summary.ts`, `pages/api/cases/[id]/report.ts` |
| FR-16 | Side list, Case | `pages/api/cases/[id]/index.ts` |
| FR-17, FR-18 | Hospital: models | `lib/models.ts`, `pages/api/models` |
| FR-19, FR-28 | Hospital: activity | `lib/db.ts` |
| FR-20 | Home | `lib/demo.ts` |
| FR-37 | Case | `client/voice.ts` |
| FR-21 to FR-26, FR-29 | New scan, People, Health file, Hospital: privacy | `client/people.ts`, `lib/cases.ts`, `pages/api/patients`, `pages/api/hospital.ts` |
| FR-34, FR-35 | Owner | `lib/owner.ts`, `pages/owner`, `pages/api/owner`, `middleware.ts` |
