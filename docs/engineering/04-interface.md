# 4. Interface

## Rules

1. **One goal per screen, one main button.** Everything else is quieter.
2. **Start with the scan, not a form.** The first screen is one box, like a chat assistant.
3. **Details stay folded.** Contrast, layers and technical notes open when asked for.
4. **Say it the way a doctor would.** "No model connected yet", not "endpoint error".
5. **The same place every time.** Cases on the side, the scan in the middle, the opinion next to it.
6. **Nothing is lost.** A new opinion never replaces an old one.

## Screens

```mermaid
flowchart TD
  home[Home] --> demo[Private demo]
  home --> signup[Sign up] --> verify[Email code] --> start
  home --> signin[Sign in] --> start
  invite[Invitation link] --> start
  demo --> start
  start["New scan"] --> case["Case: scan and opinion"]
  case --> report[Report]
  start --> patients[Patients] --> patient[Patient file] --> case
  start --> hospital["Hospital: doctors, models, plan, activity"]
  start --> account[Account]
```

| Screen | Goal | Main button | Requirements |
|---|---|---|---|
| New scan | Give Voxa a scan | Read this scan | FR-07, FR-08, FR-10, FR-21 |
| Case | Compare your view with the model's | Write the report | FR-09 to FR-13, FR-22, FR-26 |
| Report | Finish and sign | Sign | FR-14, FR-15, FR-27 |
| Patients | Find a file | Search | FR-23 |
| Patient file | See the history | Open a scan | FR-23, FR-24, FR-28, FR-29 |
| Hospital: doctors | Give a doctor an account | Add a doctor | FR-03, FR-04 |
| Hospital: models | Connect a model | Connect a model | FR-17, FR-18 |
| Hospital: plan | Choose a plan | Choose | FR-06 |
| Hospital: activity | See who did what | None | FR-19, FR-28 |

## From requirement to code

This table is the check that nothing was forgotten. The tests for each line are in the [test plan](05-test-plan.md).

| Requirement | Screen | Code |
|---|---|---|
| FR-01, FR-02 | Sign up, Email code | `pages/api/auth/signup.ts`, `lib/codes.ts` |
| FR-03, FR-04 | Hospital: doctors, Invitation | `pages/api/invites`, `pages/api/members`, `pages/api/auth/join.ts` |
| FR-05 | Sign in, Account | `pages/api/auth`, `pages/api/account.ts` |
| FR-06 | Hospital: plan | `pages/api/plan.ts`, `lib/plans.ts` |
| FR-07, FR-08 | New scan | `client/intake.ts`, `pages/api/cases` |
| FR-09 | Case | `client/viewer.ts` |
| FR-10 to FR-13 | Case | `lib/cases.ts`, `pages/api/runs` |
| FR-14, FR-15, FR-27 | Report | `client/draft.ts`, `pages/api/cases/[id]/report.ts` |
| FR-16 | Side list, Case | `pages/api/cases/[id]/index.ts` |
| FR-17, FR-18 | Hospital: models | `lib/models.ts`, `pages/api/models` |
| FR-19, FR-28 | Hospital: activity | `lib/db.ts` |
| FR-20 | Home | `lib/demo.ts` |
| FR-21 to FR-26, FR-29 | Case, Patients, Patient file | `lib/cases.ts`, `pages/api/patients` |
