<div align="center">

<img src="docs/images/home.webp" alt="Voxa home page" width="100%">

# Voxa

**Advanced AI examination for medical scans. The model gives its opinion. The doctor approves the report.**

Choose the person, open their CT, MRI, mammogram or X-ray in the browser, measure it, ask a model, agree or disagree, and sign the report.

**[Try it online](https://voxa.abdullatifkh.com)** · [See it](#see-it) · [What really runs](#what-really-runs) · [Run it](#run-it) · [Connect a model](#connect-a-model) · [How it was engineered](docs/engineering/README.md) · [Brand book](brand/voxa-brand-book.pdf)

</div>

> [!IMPORTANT]
> Voxa is a university project and a prototype. It is not a medical device, and it must not be used to diagnose or treat anyone.

## See it

**A real DICOM viewer in the browser.** Three linked planes, CT windows, thick slices, 3D and measurements in millimetres. The mouse works the way radiologists already know from their hospital software.

<img src="docs/images/chest.webp" alt="A chest CT in three linked planes, with the nodules marked" width="100%">

**An opinion, never a decision.** The model marks what it sees. One button hides the marks. The doctor agrees or disagrees, and that answer writes the report. The doctor edits it and signs it.

<img src="docs/images/brain.webp" alt="A brain MRI with a tumour marked by the model, and the opinion beside it" width="100%">

| Mammogram: the model's score, with the radiologist's outline | Lower back MRI: discs graded by doctors |
|---|---|
| <img src="docs/images/breast.webp" alt="Two mammogram views"> | <img src="docs/images/spine.webp" alt="A side view of the lower back"> |
| **Report: drafted, edited and signed, with every version kept** | **Hospital: doctors, models, plan and activity** |
| <img src="docs/images/report.webp" alt="A report draft"> | <img src="docs/images/plan.webp" alt="The hospital's plan page"> |

**English and Arabic, on any screen.** Arabic is a true right-to-left design, not a translation on top.

<img src="docs/images/phone.webp" alt="Four phone screens in English and Arabic" width="100%">

## What really runs

The models are real, and they read the scan you upload.

| Model | Exam | Where it runs | Cost |
|---|---|---|---|
| BraTS SegResNet | Brain MRI | **In the visitor's browser**, on a computer | Free |
| TorchXRayVision | Chest X-ray | **In the visitor's browser** | Free |
| Mammoscreen | Mammogram | On a server. It is 244 MB, too heavy for a browser | [Hosting](#connect-a-model) |
| Your own | What you choose | On a server | [Hosting](#connect-a-model) |

The first two were converted to ONNX, and their steps were written again in TypeScript. Tests compare every step around the network with the original Python. The website itself fits in Cloudflare's free plan, so anyone can open Voxa and try a real model at no cost.

The open samples in the demo show saved results, so they open at once. An upload is always read live.

## What it does

- **Opens real scans.** DICOM folders (plain, RLE, JPEG, JPEG Lossless, JPEG-LS, JPEG 2000), NIfTI, PNG and JPEG.
- **Removes names before upload.** The browser rebuilds the scan from its pixels. The original DICOM never leaves the computer.
- **Works without AI.** A doctor can open, measure and report on a scan with no model connected.
- **Reads brain MRI and chest X-rays with no server.** The model runs on the doctor's own computer.
- **Takes any model, and recommends the right one.** One Python file connects your own. For each scan Voxa puts the best fit first and [says why](docs/engineering/06-models.md).
- **Belongs to the hospital.** Admins add the health files, invite doctors, connect models and see the activity. Doctors choose a file and read. No hospital can see another.
- **Writes what the doctor says.** Reports and notes can be spoken in Arabic or English, in Chrome and Edge.
- **Encrypts doctors' contacts.** Emails, phone numbers and model keys are stored encrypted, and passwords are hashed.
- **Keeps the history.** Every scan of one person is in one health file, found by a number, or by a name if the hospital chooses so.

## How it works

```mermaid
flowchart LR
  browser["Browser<br/>opens DICOM, removes names,<br/>draws, measures, and runs light models"]
  subgraph cloudflare [Cloudflare]
    worker["Astro on Workers<br/>pages and API"]
    d1[("D1<br/>accounts, cases")]
    r2[("R2<br/>scans, results")]
  end
  gpu["Your model server, for heavy models<br/>FastAPI, on any GPU"]
  browser <--> worker
  worker <--> d1 & r2
  worker -- "links that stop after 30 minutes" --> gpu
  gpu -- "result, one-time token" --> worker
```

| Part | Built with |
|---|---|
| Website and API | Astro, TypeScript, Tailwind CSS. No UI framework |
| Viewer | Written for Voxa on Canvas, with Three.js for the 3D view |
| Data | Cloudflare D1 (SQLite) and R2 |
| Models in the browser | ONNX Runtime Web, in a worker |
| Model server | Python, FastAPI, PyTorch, MONAI |
| Tests | Vitest and pytest |

The full path from the problem to the code is written down: [requirements](docs/engineering/01-requirements.md), [use cases](docs/engineering/02-use-cases.md), [system design with UML](docs/engineering/03-design.md), [interface](docs/engineering/04-interface.md), [test plan](docs/engineering/05-test-plan.md) and [choosing a model](docs/engineering/06-models.md).

### Why nobody here is called a patient

The Arabic screens say **الأصحاء**, "the healthy", and the English ones say **People**. A person who comes for a scan is more than an illness, so the software speaks about them the way we wish for them. [Read about the choice](docs/engineering/04-interface.md#the-words-we-chose).

## Run it

You need [Node.js](https://nodejs.org) 22.23.4 or newer.

```bash
git clone https://github.com/Abdullatif-kh/voxa.git
cd voxa
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Put a key of your own in `.dev.vars`. The file shows the command that makes one. Then open http://localhost:4321 and press **Try it now**.

On your own computer no email is sent, so the code appears on the page.

```bash
npm test             # scans, measurements, reports
npm run test:api     # the whole site, while npm run dev is running
```

The demo reads your own brain MRI and chest X-rays at once. For mammograms, install the model server's requirements as below, then keep `npm run models` running in a second terminal **before** you press **Try it now**.

## Connect a model

The brain and chest models need none of this. This is for heavy models and your own.

```bash
cd models
pip install -r requirements.txt
VOXA_MODEL=mammoscreen VOXA_KEY=choose-a-long-key uvicorn voxa_models.server:app
```

Then open **Hospital → Models → Connect a model**, and paste the address and the key.

| Open model | Reads | Answers with | Licence |
|---|---|---|---|
| [Mammoscreen](https://huggingface.co/ianpan/mammoscreen) | Mammogram, two views | Cancer score and breast density. No location | Apache-2.0 |
| [BraTS SegResNet](https://huggingface.co/MONAI/brats_mri_segmentation) | Brain MRI, four aligned series | The tumour in three parts, with volumes | Apache-2.0 |
| [TorchXRayVision](https://github.com/mlmed/torchxrayvision) | Chest X-ray from the front | A score for each of 18 findings. No location | Apache-2.0 |
| [Your own](models/README.md#add-your-model) | What you choose | Scores, measurements, grades or marks | Yours |

| Where it can run | Good for | Price, December 2026 |
|---|---|---|
| Your own computer | Trying it | Free |
| [Modal](models/modal_app.py) | A few scans a day. The GPU stops by itself | About $0.54 an hour (T4) |
| RunPod | Scans all day | From about $0.27 an hour (A5000) |
| [Docker](models/Dockerfile), inside the hospital | Real people's scans | Your server |

## Put it online

```bash
npx cf auth login
npm run deploy
```

Copy [`.env.deploy.example`](.env.deploy.example) to `.env.deploy` first, and fill in your addresses. The first deploy creates the database and the storage. Then create the tables with `npx cf d1 migrations apply <database id>`, and add your `ENCRYPTION_KEY` as a secret.

### Update by itself

Connect the repository to the Worker in Cloudflare, under Settings, Builds. After that, every push to `main` is checked, built and put online. A push that fails a check never reaches the site.

| Setting | Value |
|---|---|
| Build command | `npx tsc --noEmit -p . && npm test && npm run build` |
| Deploy command | `npx cf d1 migrations apply <database id> && npx cf deploy --prebuilt` |
| Build variables | The same names as `.env.deploy`, such as `VOXA_DOMAIN` |

### What each part needs

- **Email codes** are sent by Cloudflare Email Service, or by [Resend](https://resend.com) if you set `VOXA_EMAIL_SERVICE=resend` and add `RESEND_KEY` as a secret. Without either, accounts open at once, and a forgotten password cannot be reset.
- **The owner's page** opens on its own address with one Google account. Create an OAuth client in Google Cloud with the return address `https://<owner address>/`, and put its ID in `VOXA_GOOGLE_CLIENT_ID`. Its secret is not needed. On your own computer the page is at http://admin.localhost:4321.

- **Models for the demo** are optional. Put their addresses in `VOXA_DEMO_MODELS`, and their key in `DEMO_MODEL_KEY` as a secret.

> [!WARNING]
> Keep a safe copy of `ENCRYPTION_KEY`. Emails are found and read with it, so without it nobody can sign in.

## What comes next

- **A better model for speech.** Voice now uses the speech recognition inside Chrome, which is Google's, and Edge, which is Microsoft's. A hospital should not send a doctor's voice to another company, and not every browser has it. Voxa should move to a model such as [Whisper](https://github.com/openai/whisper), or a better one for Arabic medical words, on the hospital's own server.
- **Models for chest CT and the lower back.** Both can be opened, measured and reported on today, but no open model for them is connected yet. [The candidates](docs/engineering/06-models.md#open-models-we-looked-at).

## Where the scans come from

Every sample is a real, de-identified scan that was published for research. Brain and breast results were produced by the models above and saved. Chest and lower back were read by doctors.

| Sample | Data set | Licence |
|---|---|---|
| Brain MRI | [Medical Segmentation Decathlon](http://medicaldecathlon.com), Task01 | CC BY-SA 4.0 |
| Chest CT | [LIDC-IDRI](https://www.cancerimagingarchive.net/collection/lidc-idri/) | CC BY 3.0 |
| Mammogram | [CBIS-DDSM](https://www.cancerimagingarchive.net/collection/cbis-ddsm/) | CC BY 3.0 |
| Lower back MRI | [SPIDER](https://zenodo.org/records/10159290) | CC BY 4.0 |

## What it cannot do yet

- Connect directly to hospital systems (PACS, HL7, FHIR).
- Charge money. The plans show how Voxa would look as a product.
- Open colour images or video.
- See a name that is burned into the picture itself. The doctor is asked to check.

## Contributing

Corrections, new models and the opinion of people who read scans are all welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how, [VERSIONING.md](VERSIONING.md) which version number a change gets, and [CHANGELOG.md](CHANGELOG.md) what changed.

## Licence

The code is under the [MIT licence](LICENSE). The sample scans and the models keep their own licences.

## Authors

- **Abdullatif Al-Khanbashi**
- **Taha Alshatiri**
- **Abdulkarim Aljandabi**
- **Kayed Alharthi**
