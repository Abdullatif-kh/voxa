# 2. Use cases

Who can do what, before any screen is drawn. Each use case points to the requirements it covers.

## Use case diagram

```mermaid
flowchart LR
  visitor([Visitor])
  doctor([Doctor])
  admin([Hospital admin])
  engineer([Model engineer])
  model([Model server])
  person([The person<br/>in the scan])

  subgraph voxa [Voxa]
    demo(Try the demo)
    signup(Sign up a hospital or a doctor)
    upload(Upload a scan)
    link(Link the scan to a health file)
    ask(Ask a model for its opinion)
    again(Ask again with another version)
    answer(Agree or disagree)
    sign(Sign the report)
    file(Open a health file)
    team(Manage doctors)
    connect(Connect a model)
    erase(Delete a health file)
    watch(See the activity log)
  end

  visitor --- demo & signup
  doctor --- upload & link & answer & sign & file
  upload -. includes .-> ask
  again -. extends .-> ask
  sign -. includes .-> link
  admin --- team & connect & erase & watch
  engineer --- connect
  ask --- model
  erase --- person
```

An admin is also a doctor, so an admin can do everything a doctor can.
The person in the scan never signs in. They appear here because every use case that touches their data must protect them.

## UC-1: Read a scan

| | |
|---|---|
| **Actor** | Doctor |
| **Goal** | Get a second opinion on a scan and record a decision |
| **Before** | The doctor is signed in |
| **After** | The case holds the scan, the model's opinion and the doctor's answer |
| **Covers** | FR-07 to FR-13, FR-21 |

**Main path**

1. The doctor drops the files on the start screen.
2. The browser reads them, removes personal details, and works out the kind of scan.
3. The doctor checks the guess and presses **Read this scan**.
4. The model answers. The doctor sees the scan and the opinion side by side.
5. The doctor chooses *agree*, *partly* or *disagree*, and can write a note.

**Other paths**

- 2a. The file cannot be read. Voxa says why and what to try, and nothing is uploaded.
- 3a. No model is connected for this kind of scan. The scan is still saved, and the doctor can view it, measure it and write the report. Voxa never invents an opinion.
- 4a. The model server is asleep or fails. The case shows the failure in plain words with **Try again**.
- 4b. The doctor wants another view. They pick another version, and both opinions stay in the case.

## UC-2: Link a scan to a health file

| | |
|---|---|
| **Actor** | Doctor |
| **Goal** | Put the scan in the right person's file |
| **Before** | The case exists and is not signed |
| **After** | The scan appears in the health file, for every doctor in the hospital |
| **Covers** | FR-21, FR-22, FR-26, FR-27 |

**Main path**

1. In the case, the doctor presses **Add health file** and types a file number, or a name in a hospital that uses names.
2. Voxa shows matching files as they type.
3. The doctor picks one. The scan joins that file.

**Other paths**

- 2a. No file matches. The button changes to **Create a new file**, so the doctor knows it is new.
- 3a. The wrong file was picked. The doctor changes it, as long as the report is not signed.

**Why the scan comes first.** A form in front of the upload costs time on every scan, and a doctor who only wants a quick opinion would leave. The link becomes required at the moment it matters: when the report is signed.

## UC-3: Sign a report

| | |
|---|---|
| **Actor** | Doctor of the case |
| **Goal** | A final report under the doctor's name |
| **Before** | The scan is linked to a health file |
| **After** | The report and the whole case are locked |
| **Covers** | FR-14, FR-15, FR-27 |

**Main path**

1. The doctor opens the report. A draft is already written from the opinion, the doctor's answer and the doctor's measurements.
2. The doctor edits it and presses **Sign**.
3. Voxa asks once more, then locks the case. The report can be printed or saved as PDF.

**Other paths**

- 2a. The scan has no health file. Voxa asks for the file in the same place, then continues.
- 2b. A `[blank]` from the draft is still in the text. Voxa points to it and does not sign.

## UC-4: Follow a person over time

| | |
|---|---|
| **Actor** | Any doctor in the hospital |
| **Goal** | See everything about one person in one place |
| **After** | The visit to the file is in the activity log |
| **Covers** | FR-23, FR-24, FR-28 |

1. The doctor searches for the file number or the name, and opens the file.
2. All scans appear from newest to oldest, with the doctor, the opinion and the report of each.
3. Opening a colleague's case shows it for reading only.

## UC-5: Give a doctor an account

| | |
|---|---|
| **Actor** | Hospital admin |
| **Goal** | A new doctor can sign in under the hospital |
| **Covers** | FR-03, FR-04 |

1. The admin types a name and an email.
2. Voxa creates a private link that works once, for seven days.
3. The doctor opens it, chooses a password, and starts.

- 1a. The plan has no free places. Voxa says so and points to the plans.
- 3a. The link expired. The page asks the doctor to request a new one.

## UC-6: Connect a model

| | |
|---|---|
| **Actor** | Hospital admin, with a model engineer |
| **Goal** | The hospital's own model answers its doctors |
| **Covers** | FR-17, NFR-09 |

1. The engineer starts the model server on any computer with a GPU.
2. The admin pastes its address and key.
3. Voxa asks the server what it reads and which versions it has, then saves it.

- 3a. No answer, a wrong key, or an unknown format: each has its own message, and nothing is saved.

## UC-7: Try the demo

| | |
|---|---|
| **Actor** | Visitor |
| **Goal** | Understand the product without an account |
| **Covers** | FR-20 |

1. The visitor presses **Try it now**.
2. Voxa builds a private hospital with open scans, only for this visitor.
3. Everything works except uploading and connecting a model. The space is deleted after 24 hours.
