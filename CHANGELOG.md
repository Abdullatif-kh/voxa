# Changelog

One version number covers the site and the model server. It follows [Semantic Versioning](https://semver.org). [VERSIONING.md](VERSIONING.md) has the conditions for each number.

New entries go under **Unreleased** until the next release. How to make a release is in [CONTRIBUTING.md](CONTRIBUTING.md#making-a-release).

## [Unreleased]

### Added
- **A model menu beside the main button.** Voxa recommends one model for each scan and says why. Models that cannot read the scan say what is missing. [The rules and their sources](docs/engineering/06-models.md).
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
- A cleaner home page. The opinion beside the scan is dark like the rest of it, and scrolls inside its own frame.
- IBM Plex Sans Arabic for Arabic text.
- Doctors' emails and phone numbers are stored encrypted. Accounts made with an earlier version have to sign up again.
- A new first line on the home page, and clearer Arabic across the site.
- The demo has names: Dr. Mohammed at the Saudi Oncology Hospital, with invented people.
- The new scan page shows recent readings instead of open samples, and a clear model menu.
- Technical details about models moved from the home page to their own page.

### Removed
- Changing the plan inside the hospital's page.

### Fixed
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
