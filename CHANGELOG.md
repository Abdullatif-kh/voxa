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

### Changed
- A cleaner home page. The opinion beside the scan is dark like the rest of it, and scrolls inside its own frame.
- IBM Plex Sans Arabic for Arabic text.
- Technical details about models moved from the home page to their own page.

### Removed
- Changing the plan inside the hospital's page.

### Fixed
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
