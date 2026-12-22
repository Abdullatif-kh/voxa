# 3. System design

## The parts

```mermaid
flowchart LR
  browser["Browser<br/>viewer, file cleaning, 3D"]
  subgraph cloudflare [Cloudflare]
    worker["Astro on Workers<br/>pages and API"]
    d1[("D1<br/>accounts, patients, cases")]
    r2[("R2<br/>scans, results")]
  end
  gpu["Model server<br/>Python, FastAPI, GPU"]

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
| DICOM is rewritten in the browser | Only pixels and sizes leave the computer. What is not sent cannot leak | Compressed DICOM is refused with a clear message |
| Recorded results for the open samples | The demo is instant and needs no GPU, and the numbers are real | They cannot be used for a real upload, by design |

## Classes

The words used in the code, in the database and on the screens are the same.

```mermaid
classDiagram
  class Hospital {
    name
    kind: hospital | individual
    plan
  }
  class User {
    name
    email
    role: admin | doctor
    status: pending | active | suspended
  }
  class Patient {
    code
    external_id
  }
  class Case {
    title
    task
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
  runs ||--o| opinions : answered_by

  patients {
    text id PK
    text hospital_id FK
    text code "unique in the hospital"
    text external_id "for a later hospital link"
  }
  cases {
    text id PK
    text hospital_id FK
    text doctor_id FK
    text patient_id FK "empty until linked"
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
```

Full definition: [`migrations/0001_init.sql`](../../migrations/0001_init.sql). There is no column for a patient's name.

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

## Sequence: linking a patient and signing

```mermaid
sequenceDiagram
  actor D as Doctor
  participant V as Voxa
  participant DB as Database

  D->>V: Types a file number
  V->>DB: Search in this hospital only
  DB-->>D: Matching files, or "create a new file"
  D->>V: Confirms
  V->>DB: Find or create the patient, link the case
  D->>V: Signs the report
  alt No patient linked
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
  Answered --> Reading: another version
  Answered --> Decided: doctor agrees or disagrees
  Decided --> Reading: another version
  Decided --> Signed: patient linked, report signed
  Answered --> Signed: patient linked, report signed
  Signed --> [*]: locked
```

## Who can touch what

| | Own case | Colleague's case, same hospital | Another hospital |
|---|---|---|---|
| **Doctor** | Read, change, sign | Read | Nothing |
| **Admin** | Read, change, sign | Read | Nothing |
| **Model server** | Download the files of one run, for 30 minutes | Nothing | Nothing |

One function, [`getCase`](../../src/lib/cases.ts), decides this for every page and API route.

## Protecting the patient

| Risk | What Voxa does |
|---|---|
| The patient's name leaves the hospital inside a DICOM file | The browser builds a new file from the pixels alone |
| The name is in the file name | The file name is dropped, and the server makes its own |
| A scan lands in the wrong file | The doctor sees "new" or "existing" before confirming, and signing needs a linked patient |
| Someone looks through patient files | Each visit is in the activity log |
| A signed report changes later | The database refuses it, not only the button |
| The model is wrong | The opinion is never final. The doctor answers it, and both stay in the case |
| The patient asks to be forgotten | An admin deletes the file, its scans and results together |
| Text burned into the picture itself | Voxa cannot see it. The upload screen asks the doctor to check |
