# 3. System design

## The parts

```mermaid
flowchart LR
  browser["Browser<br/>viewer, file cleaning, 3D,<br/>light models"]
  subgraph cloudflare [Cloudflare]
    worker["Astro on Workers<br/>pages and API"]
    d1[("D1<br/>accounts, patients, cases")]
    r2[("R2<br/>scans, results")]
  end
  gpu["Model server, for heavy models<br/>Python, FastAPI, GPU"]

  browser <--> worker
  worker <--> d1
  worker <--> r2
  worker -- "signed links to the scan" --> gpu
  gpu -- "result, one-time token" --> worker
```

The website and the model are separate on purpose. The website is small, always on and costs almost nothing. The GPU is expensive, so it sleeps until a scan arrives. A hospital can host the model on its own machine.

| Decision | Why | What it costs |
|---|---|---|
| Astro with plain TypeScript, no UI framework | Pages arrive ready to read, with little JavaScript | Interactive parts are written by hand |
| D1 (SQLite) | The data is relational, and it needs no server | One write at a time, fine at this size |
| Results come back by callback | A model can take minutes, longer than a web request should stay open | The page has to ask if the answer is ready |
| Light models run in the doctor's browser | No server to pay for, and the scan goes to no model server. See [where a model runs](06-models.md#where-a-model-runs) | The first use downloads the model. The page has to stay open, and the brain model needs a computer |
| DICOM is rewritten in the browser | Only pixels and sizes leave the computer. What is not sent cannot leak | The browser has to open every kind of compression itself. Rare ones are refused with a clear message |
| Voxa recommends a model with written rules, not with another model | A doctor can read the reason, and the same scan always gets the same answer. See [choosing a model](06-models.md) | The rules know only what a model says about itself and what doctors answered |
| The owner's page has its own address and its own sign-in | A stolen hospital password never opens it, and the hospital site does not show that it exists | One more address to set up |
| Recorded results for the open samples | The demo opens at once, and the numbers are real | They cannot be used for a real upload, by design. Uploads in the demo are read live |
| A doctor's email is stored as a keyed hash and an encrypted copy | The hash finds the account, and a stolen copy of the database shows no address | If `ENCRYPTION_KEY` is lost, nobody can sign in |
| Voice uses the browser's own speech recognition | It is free, knows Arabic, and needs no server | It works in Chrome and Edge only, and the sound goes to Google or Microsoft. A model such as Whisper on the hospital's own server should replace it |

## Classes

The code and the database use the same words. Screens use them too, except `Patient`: see [the words we chose](04-interface.md#the-words-we-chose).

```mermaid
classDiagram
  class Hospital {
    name
    kind: hospital | individual
    plan
    files_by: number | name
    paused_at
  }
  class User {
    name
    email
    role: admin | doctor
    status: pending | active | suspended
  }
  class Patient {
    code
    name
    external_id
  }
  class Case {
    title
    task
    body
    slice_mm
    link(patient)
  }
  class File {
    role
    size
  }
  class Model {
    name
    version
    variants
    fits
    checkHealth()
  }
  class Run {
    variant
    source: live | recorded
    status
  }
  class Opinion {
    verdict: agree | partly | disagree
    note
  }
  class Report {
    body
    signed_at
    sign()
  }
  Hospital "1" *-- "1..*" User
  Hospital "1" *-- "*" Patient
  Hospital "1" *-- "*" Model
  Patient "0..1" o-- "*" Case
  User "1" --> "*" Case : owns
  Case "1" *-- "*" File
  Case "1" *-- "*" Run
  Case "1" *-- "0..1" Report
  Run "*" --> "0..1" Model : asked
  Run "1" *-- "0..1" Opinion
```

## Database

```mermaid
erDiagram
  hospitals ||--|{ users : has
  hospitals ||--o{ patients : has
  hospitals ||--o{ models : has
  hospitals ||--o{ invites : sends
  hospitals ||--o{ activity : records
  users ||--o{ sessions : opens
  users ||--o{ codes : receives
  users ||--o{ cases : owns
  patients |o--o{ cases : gathers
  cases ||--o{ files : holds
  cases ||--o{ runs : asks
  cases ||--o| reports : ends_in
  cases ||--o{ report_versions : keeps
  runs ||--o| opinions : answered_by

  patients {
    text id PK
    text hospital_id FK
    text code "unique in the hospital"
    text name "empty when the hospital uses numbers only"
    text external_id "for a later hospital link"
  }
  cases {
    text id PK
    text hospital_id FK
    text doctor_id FK
    text patient_id FK "chosen before the upload"
    text task
    text sample
  }
  runs {
    text id PK
    text case_id FK
    text model_id
    text variant
    text source
    text status
  }
  reports {
    text case_id PK
    text body
    text signed_by
    int signed_at
  }
  report_versions {
    int id PK
    text case_id FK
    text body
    text signed_by
    int signed_at
  }
```

Full definition: [`migrations`](../../migrations). The first version had no column for a person's name. The second one added it, because each hospital now decides for itself. The site owner's sessions are in a table of their own, and an owner's session opens no hospital page.

## Sequence: reading a scan

```mermaid
sequenceDiagram
  actor D as Doctor
  participant B as Browser
  participant V as Voxa
  participant S as Storage
  participant M as Model server

  D->>B: Drops the files
  B->>B: Reads them, keeps only pixels and sizes
  B->>D: Shows the kind of scan it found
  D->>B: Read this scan
  B->>V: Create the case, send the clean files
  V->>S: Save
  V->>M: Scan links, version, one-time token
  M-->>V: Accepted
  M->>V: Download through signed links
  M->>M: Reads the scan
  M->>V: Result and token
  V->>V: Check the shape of the answer
  V->>S: Save, and cancel the token
  loop while running
    B->>V: Is it ready?
  end
  B->>D: Scan and opinion, side by side
  D->>V: Agree, partly or disagree
```

When the model runs in the browser, there is no model server in this picture. Voxa saves the run as **running**, the browser reads the scan and sends the answer to `PUT /api/runs/<id>/result`, and Voxa checks it the same way.

## Sequence: linking a health file and signing

```mermaid
sequenceDiagram
  actor D as Doctor
  participant V as Voxa
  participant DB as Database

  D->>V: Types a file number or a name
  V->>DB: Search in this hospital only
  DB-->>D: Matching files, or "create a new file"
  D->>V: Confirms
  V->>DB: Find or create the health file, link the case
  D->>V: Signs the report
  alt No health file linked
    V-->>D: Asks for the file number
  else Linked
    V->>DB: Save, sign and lock
    V-->>D: Signed report
  end
```

## States of a case

```mermaid
stateDiagram-v2
  [*] --> Waiting: scan saved
  Waiting --> Reading: a model is asked
  Reading --> Answered: result arrives
  Reading --> Failed: error, or 30 minutes pass
  Failed --> Reading: try again
  Waiting --> Signed: read without a model
  Answered --> Reading: another version
  Answered --> Decided: doctor agrees or disagrees
  Decided --> Reading: another version
  Decided --> Signed: file linked, report signed
  Answered --> Signed: file linked, report signed
  Signed --> Signed: its doctor signs a new version
  Signed --> [*]: locked
```

## Who can touch what

| | Own case | Colleague's case, same hospital | Another hospital |
|---|---|---|---|
| **Doctor** | Read, change, sign | Read | Nothing |
| **Admin** | Read, change, sign | Read | Nothing |
| **Model server** | Download the files of one run, for 30 minutes | Nothing | Nothing |

One function, [`getCase`](../../src/lib/cases.ts), decides this for every page and API route.

## The scan viewer

A radiologist should not have to learn it. It behaves like the programs hospitals already use.

| Habit | In Voxa |
|---|---|
| Left button | The chosen tool. Window and level by default |
| Right button, or `Ctrl` and wheel | Zoom |
| Middle button | Move |
| Wheel, arrows, Page Up and Down | Slices |
| `1` to `5` on a CT | Soft tissue, lung, liver, bone, brain |
| Double-click on a plane | Enlarge it, and go back |
| Two fingers on a phone | Zoom and move |

**From DICOM to pixels.** The browser groups the files by series, sorts slices by their real position in space (not by file name or number), opens the compression, applies slope and intercept, and builds one volume in millimetres. CT values stay in Hounsfield units. Then it writes a new NIfTI file, or a 16-bit PNG for a single picture. That new file is the only thing sent.

**Large scans.** Files over 20 MB are sent in parts, up to 1 GB.

**Known limits**

- Colour images, video and enhanced multi-frame files with a rare compression are refused with a message.
- On an X-ray without a calibrated pixel size, lengths come from the detector, so an object far from it looks larger than it is.
- Slices of a tilted scan are stacked without correcting the tilt.
- In JPEG Lossless files, the last corner pixel of some slices can be wrong. Every other pixel is exact.

## Protecting the person

| Risk | What Voxa does |
|---|---|
| The person's name leaves the hospital inside a DICOM file | The browser builds a new file from the pixels alone |
| The name is in the file name | The file name is dropped, and the server makes its own |
| A scan lands in the wrong file | The doctor sees "new" or "existing" before confirming, and signing needs a linked file |
| Someone looks through health files | Each visit is in the activity log |
| A signed report changes later | Only its own doctor can, by signing again. The version before is kept, and the change is in the activity log |
| The model is wrong | The opinion is never final. The doctor answers it, and both stay in the case |
| The person asks to be forgotten | An admin deletes the file, its scans and results together |
| Text burned into the picture itself | Voxa cannot see it. The upload screen asks the doctor to check |
