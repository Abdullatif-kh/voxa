# 1. Requirements

## The problem

Research groups publish good imaging models, but a model is only a file. A doctor cannot open it, and a hospital cannot give it to its staff. Someone has to build the accounts, the upload, the viewer, the report and the record of who did what.

Voxa is that missing part. A hospital connects a model, invites its doctors, and each doctor reads scans with a second opinion beside them. **The model gives an opinion. The doctor decides.**

## Who uses it

| Person | Knows | Needs |
|---|---|---|
| **Visitor** | Nothing about Voxa yet | To see it work in one click, without an account |
| **Doctor** | Medicine, not software | To drop in a scan, understand the answer, and record their own reading |
| **Hospital admin** | Their team | To add doctors, remove them, choose a plan and see activity |
| **Site owner** | Every hospital that signed up, and none of their scans | To see how Voxa is used, change a plan, and pause a hospital |
| **Model engineer** | Python and GPUs | To connect a model without touching the website |

A doctor may never have used an AI tool. The product must work like the chat assistants people already know: one box to start, a list of past work on the side, and a way to ask again with a different model.

## Functional requirements

Priority: **M** must have, **S** should have.

### Accounts and hospitals

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | A person can sign up a hospital, or sign up as an individual doctor, with name, email, phone and password | M |
| FR-02 | A new account must confirm its email with a 6-digit code before it can be used. On a site without an email service, accounts open at once | M |
| FR-03 | An admin can create doctor accounts by sending an invitation link | M |
| FR-04 | An admin can change a member's role, suspend them and restore them | M |
| FR-05 | People can sign in, sign out, and change their name, password and language | M |
| FR-06 | Visitors can compare three plans. When someone completes a payment, Voxa says that the plans are not active and nothing was charged | S |
| FR-34 | The site owner has a page on a separate address, opened only with the owner's Google account | M |
| FR-35 | The owner sees the number of hospitals, doctors, scans and reports, can change a plan and can pause a hospital, and never sees scans, health files or reports | M |

### Reading a scan

| ID | Requirement | Priority |
|---|---|---|
| FR-07 | A doctor can upload DICOM, NIfTI, PNG or JPEG, after choosing whose scan it is | M |
| FR-08 | Names and ID numbers are removed from DICOM files in the browser, before upload | M |
| FR-09 | A doctor can scroll slices, zoom, move and change the window with the same mouse habits as hospital viewers, and show or hide each region | M |
| FR-10 | A doctor can choose which model and which version reads the scan, before the upload or later | M |
| FR-36 | Voxa recommends one model for the scan and says why in one line. A model that cannot read the scan is shown with the reason and cannot be chosen | M |
| FR-38 | Brain MRI and chest X-rays can be read with no model server, by a model that runs in the doctor's browser | M |
| FR-39 | Before the upload the doctor sees a picture of every image. Voxa names the series a model still needs, and they can be added then or later | M |
| FR-11 | The model's opinion shows measurements, scores and regions in plain words | M |
| FR-12 | A doctor can run the same scan again with another version, and compare the answers | M |
| FR-13 | A doctor can agree, partly agree or disagree, and write their own reading | M |
| FR-14 | Voxa drafts a report from the opinion. The doctor edits and signs it beside the scan, then prints it or saves it as PDF | M |
| FR-15 | A signed report changes only when its own doctor signs a new version. Every signed version is kept | M |
| FR-40 | Several images can be chosen at once, and Voxa finds the kind of each one. It asks only when the files do not say it | M |
| FR-41 | A doctor can change their name, phone, picture, language and password in one window, over any page | S |
| FR-37 | A doctor can write the note and the report by voice, in Arabic or English | S |
| FR-16 | A doctor can find, rename and delete their past cases | M |
| FR-30 | A doctor can open a full CT, MRI or X-ray study, not only the exams a model reads, and finish a report with no model at all | M |
| FR-31 | A doctor can measure length, angle, area and the value at a point. Measurements are saved with the case and copied into the report | M |
| FR-32 | A volume can be seen in three linked planes, as thick slices (MIP), as solid shapes, and beside its other series | S |
| FR-33 | Every viewer button says what it does when the mouse rests on it, with its key | M |

### People and their files

| ID | Requirement | Priority |
|---|---|---|
| FR-21 | A doctor chooses the health file first, then uploads. No scan is ever without a person | M |
| FR-22 | Only an admin adds and changes health files. Doctors find them by number, or by name if the hospital uses names | M |
| FR-23 | A health file gathers every scan, opinion and report of one person, for all doctors of the same hospital | M |
| FR-24 | A colleague can read a case in the health file, but only its own doctor can change or sign it | M |
| FR-25 | The hospital decides if its health files use numbers only, or names as well. With numbers only, Voxa stores no name, and going back to numbers deletes the stored names | M |
| FR-26 | If the number written inside the scan differs from the chosen file, Voxa shows it before the upload, so a scan does not land in the wrong file | M |
| FR-27 | After a report is signed, the link between the scan and its health file is locked too | M |
| FR-28 | Opening a health file is recorded in the activity log | M |
| FR-29 | An admin can delete a health file with all its scans, when the person asks for it | M |

### Models and administration

| ID | Requirement | Priority |
|---|---|---|
| FR-17 | An admin can connect a model by its address and key, and test the connection | M |
| FR-18 | The admin sees how often doctors agree with each model version | S |
| FR-19 | Every sign-in, upload, run, signature and admin change is recorded in an activity log | M |
| FR-20 | A visitor can use the full product in a private demo space, without signing up | M |

## Non-functional requirements

| ID | Quality | Target | How it is checked |
|---|---|---|---|
| NFR-01 | Easy to use | A first-time doctor goes from sign-in to an opinion in 3 actions | Walkthrough test |
| NFR-02 | Works on any screen | No sideways scrolling from 360 px up. Touch targets are at least 44 px | Browser test at 3 sizes |
| NFR-03 | Readable | No text under 14 px. Contrast of at least 4.5:1 | Browser test |
| NFR-04 | Two languages | Every page in English and Arabic, with a true right-to-left layout | Browser test |
| NFR-05 | Fast | Pages show their content without waiting for JavaScript. The 3D view loads only when needed | Bundle size check |
| NFR-06 | Private by hospital | No request can read another hospital's data | API test |
| NFR-07 | Secrets are safe | Passwords are hashed. Doctors' emails and phones, and model keys, are encrypted. Session tokens are stored only as hashes | Unit and API test |
| NFR-08 | Honest | Voxa never shows invented results for a real upload. Recorded results are labelled | API test |
| NFR-09 | Open to any model | A new model needs one Python file and no change to the website | Contract test |
| NFR-10 | Low cost to start | Runs on Cloudflare without a server to manage. The GPU is separate and can sleep | Deployment guide |
| NFR-11 | Calm screens | One goal and one main button per screen. Details stay folded until asked for | Design review |

## Outside the scope

- Diagnosis without a doctor. Voxa is not a medical device and has no regulatory clearance.
- Real payments.
- A direct link to hospital systems (PACS, HL7, FHIR). Each hospital needs its own integration, so this is a later phase. The `patients` table already has a place for the outside system's ID.
- Training models.

## Acceptance

The build is accepted when every **M** requirement has a passing check in the [test plan](05-test-plan.md).
