# Changelog

One version number covers the site and the model server. It follows [Semantic Versioning](https://semver.org). [VERSIONING.md](VERSIONING.md) has the conditions for each number.

New entries go under **Unreleased** until the next release. How to make a release is in [CONTRIBUTING.md](CONTRIBUTING.md#making-a-release).

## [Unreleased]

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
