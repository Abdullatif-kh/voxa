# Changelog

One version number covers the site and the model server. It follows [Semantic Versioning](https://semver.org). [VERSIONING.md](VERSIONING.md) has the conditions for each number.

New entries go under **Unreleased** until the next release. How to make a release is in [CONTRIBUTING.md](CONTRIBUTING.md#making-a-release).

## [Unreleased]

### Added
- **The site updates by itself.** Every push to `main` is checked, built and put online by Cloudflare.
- **All the images at once.** Voxa finds the kind of each one from the file, or from how it looks, and asks only when it is not sure. An image chosen twice is added once.
- **A signed report can be edited** by its own doctor. The signed versions before it are kept.
- **A picture for each account**, seen by colleagues in the same hospital only.
- **A clear sign that the model is working**, with its step and the time.
- **Two real models inside the browser.** The brain MRI and chest X-ray models run on the doctor's own computer, with nothing to host. The scan is not sent to a model server. [How the models run](docs/engineering/06-models.md#where-a-model-runs).
- **The report is written beside the scan**, with voice, automatic saving and the signature. The separate page is only for printing.
- **A real picture of every image before it is sent**, an empty place for each series a model still needs, and a way to add files later.
- **How the models are doing:** the hospital sees which model is used most and which one its doctors agree with most.
- **A page for each doctor**, where the admin sees their scans.
- **An account window** in the middle of the page: picture, name, phone, language, password and the way back to the home page.
- Lists say what was found, and where.
- **A recommended model.** Voxa recommends one model for each scan and says why. Models that cannot read the scan say what is missing. [The rules and their sources](docs/engineering/06-models.md).
- **Numbers or names.** Each hospital decides how its health files are known. With numbers only, no name is stored.
- **An owner's page** on its own address, opened with Google: hospitals, doctors, plans, and a way to pause a hospital.
- **In the viewer:** an orange line under the slider shows which slices hold a finding, measurements can be undone, and the view can be saved as a picture.
- A privacy policy, common questions, and a payment page that says the plans are not active yet.
- Email codes can be sent with Resend.
- **The person comes first.** A new scan starts by choosing its health file, so no scan is left without one. Only the hospital adds and changes health files.
- **Reports and notes by voice**, in Arabic or English, in Chrome and Edge.
- **The demo reads your own uploads** with real open models. `npm run models` starts them on your computer.
- **A chest X-ray model**, TorchXRayVision, with 18 findings in both languages.
- A way back on every page.

### Changed
- The owner signs in with Google without a Google secret. Voxa checks Google's signature instead.
- **Accounts open at once on a site without email.** The code is asked for again as soon as an email service is set up.
- The privacy policy says how the password, the email and the phone are protected.
- **One step instead of two.** The opinion and the report were two tabs. Now the doctor's answer writes the report, on the same page.
- **Every screen size shows everything.** The scan, its controls, the opinion and the report fit on one screen from a tablet up, and each part of the home page fits its own.
- The viewer has fewer buttons: one for the mouse tool, one for the view, and one for CT windows.
- "Fast", "Careful" and "Specialists" are now "Read once", "Read 8 times" and "Drawn by doctors".
- Simpler Arabic everywhere, closer to how people speak.
- The exam, the part of the body, the kind of image and the model are chosen with one press. The lists that had to be opened are gone.
- A model is shown by its name. What it is best for, and what it needs, appears when the mouse rests on it.
- The logo is the same in both languages.
- A new footer, and "Frequently asked questions" for everyone, not only doctors.
- Scans that nobody answered yet are "waiting for the doctor".
- CT and X-ray scans say which part of the body they show.
- A cleaner home page. The opinion beside the scan is dark like the rest of it, and scrolls inside its own frame.
- IBM Plex Sans Arabic for Arabic text.
- Doctors' emails and phone numbers are stored encrypted. Accounts made with an earlier version have to sign up again.
- A new first line on the home page, and clearer Arabic across the site.
- The demo has names: Dr. Mohammed at the Saudi Oncology Hospital, with invented people.
- The new scan page shows recent readings instead of open samples.
- Technical details about models moved from the home page to their own page.

### Removed
- The account page. Its settings open over the page the doctor is on.
- Changing the plan inside the hospital's page.

### Fixed
- An image with an unclear name could be given the wrong kind, and the same image could be used for two kinds.
- A long hospital name was cut off under the account name.
- A scan with missing series said that no model was connected. It now names the series that are missing.
- A question about deleting names appeared after any click on the hospital page.
- Scores out of 100 were shown the wrong way round in Arabic.
- `npm run dev` could wait forever after preparing the local database.

## [1.0.0-rc.1] - 2026-12-22

The first version of Voxa.

### Added
- **A scan viewer in the browser** for DICOM, NIfTI, PNG and JPEG: contrast, measurements, three planes, 3D, comparison, and the keys doctors already know. It works without any model.
- **Marks that can be hidden** with one button, and a short note on every tool.
- **A second opinion** from a model the hospital connects. The doctor agrees, disagrees, or asks another version.
- **Reports** that take over the doctor's measurements, need a health file, and are locked once signed.
- **Hospitals** with their own doctors, models, plan and activity list. Doctors can also sign up alone.
- **A model server** with two open models and a template for your own.
- **A demo without an account**, with real, open scans.
- Arabic and English, on phones, tablets and computers.
