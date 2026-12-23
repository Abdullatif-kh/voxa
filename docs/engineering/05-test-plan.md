# 5. Test plan

Three kinds of checks. The first two run by themselves. The third needs eyes.

| Layer | Where | What it proves | Run it |
|---|---|---|---|
| Unit | [`tests/unit`](../../tests/unit) | Scans are rebuilt correctly, measurements are right, saved results follow the contract, wrong version numbers are refused | `npm test` |
| Whole site | [`tests/api`](../../tests/api) | Accounts, privacy between hospitals, uploads, signing, models | `npm run dev`, then `npm run test:api` |
| Model server | [`models/tests`](../../models/tests) | The Python side of the contract, and the brain model's orientation | `python -m pytest` in `models` |
| Browser | Checklist below | Layout, reading, touch, both languages | By hand |

The tests build their own small DICOM files, so the repository holds no private scan.

## Each requirement and its check

| Requirement | Check | Layer |
|---|---|---|
| FR-01, FR-02 | Sign-up, a wrong code, the right code. Nothing opens before the email is confirmed. Run it again with `VOXA_NO_EMAIL=1` for a site without email | Site |
| FR-03 | A doctor joins by invitation, and the link works once | Site |
| FR-04 | A doctor cannot do what an admin does | Site |
| FR-05 | A new password signs out the old devices. A wrong password and an unknown email look the same | Site |
| FR-06, FR-16, FR-19, FR-28 | Payment message, search, rename, delete, activity log | Browser |
| FR-07 | DICOM order, spacing, position and window. Files that are cut short are refused | Unit |
| FR-08 | No name, number or free text from the original stays in the new file | Unit |
| FR-09, FR-31 | Length, angle, area and value, on pixels that are not square | Unit |
| FR-09, FR-32, FR-33 | Marks on and off, keys, planes, compare, MIP, play, 3D, button notes | Browser |
| FR-10 to FR-13 | A connected model answers, fails, and sends nonsense. The doctor answers it | Site |
| FR-36 | The body part, the series, the slice distance and the doctors' answers, each with its reason | Unit |
| FR-38 | Every step before and after the network gives the same numbers as the Python code | Unit |
| FR-38 | Only the scan's doctor can bring the answer, once, and never for a model with a server | Site |
| FR-38 | A real brain MRI and a real chest X-ray, read in Chrome with the production build | Browser |
| FR-39 | One series, then the other three, before and after the upload | Browser |
| FR-14 | The draft leaves out a model the doctor disagreed with, and includes measurements | Unit |
| FR-15, FR-27 | Nothing changes after signing, except a new version by the same doctor. The first one is kept | Site |
| FR-40 | Four brain series are told apart by their names, then by how they look. The same image twice is added once | Unit |
| FR-40 | Four files at once, with clear names and with names that say nothing | Browser |
| FR-41 | A picture is seen by the same hospital only, and only a small, real picture is accepted | Site |
| FR-17 | Wrong key, private address, and a key that never appears on a page | Site |
| FR-18 | How often doctors agree | Browser |
| FR-20 | The demo is private, takes scans, and cannot connect models | Site |
| FR-21 to FR-23 | No scan without a health file of the same hospital. Only an admin adds and changes files | Site |
| FR-26 | The number inside the scan is shown when it differs | Browser |
| FR-37 | Where the spoken words go, and the spaces around them | Unit |
| FR-37 | Speaking Arabic and English into a report | Browser, by hand |
| FR-25 | With numbers only, no name is stored. Going back to numbers deletes the names | Site |
| FR-34 | Only the owner's Google account, only for this sign-in | Unit |
| FR-34, FR-35 | Neither address opens the pages of the other. A paused hospital cannot sign in until it is opened again | Site |
| FR-24, NFR-06 | Another hospital gets "not found" on every route | Site |
| FR-29 | Deleting a health file | Browser |
| FR-30 | CT, MRI and X-ray are recognised, and a report is written with no model | Unit |
| NFR-07 | Callback links work once. Guessed scan links are refused | Site |
| NFR-09 | The same shapes on both sides of the Model API | Site, Model server |

## Browser checklist

Every page, at 360, 390, 768, 820, 1024, 1180, 1366 × 650 and 1917 × 877 pixels, in English and Arabic:

- [ ] Nothing is wider than the screen
- [ ] From 1024 pixels wide, a case fits the screen without scrolling the page
- [ ] No text under 14 px, and no button under 40 px on a phone
- [ ] No error in the console
- [ ] Arabic reads from the right, and scans, numbers and codes keep their direction
- [ ] The main button is easy to find

With a real CT folder:

- [ ] The number of slices, the pixel size and the values match another DICOM viewer
- [ ] A measurement is still there after the page is opened again
- [ ] The report prints on white paper, without buttons

## Compared with another reader

One chest CT of 87 DICOM files (LIDC-IDRI, case 0078) was opened in Voxa and in [pydicom](https://pydicom.github.io). All 87 slices had the same values. Twelve of its slices were then compressed again in four ways:

| Compression | Result |
|---|---|
| RLE | Identical |
| JPEG 2000, lossless | Identical |
| JPEG-LS, lossless | Identical |
| JPEG Lossless | Identical, except the last corner pixel in 2 of the 12 slices |
