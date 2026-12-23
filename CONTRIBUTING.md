# Contributing

Thank you for looking here. Every improvement is welcome: a corrected sentence, a better Arabic word, a scan that does not open, a new model, or a doctor's opinion on what gets in the way.

## Where to start

- **Ask or report:** [open an issue](https://github.com/Abdullatif-kh/voxa/issues). Say which page, which browser and what you expected.
- **You read scans for a living:** tell us which habit from your usual viewer is missing. That is worth more than code.
- **Connect another model:** [models/README.md](models/README.md#add-your-model) shows the one file you write.

**Never attach a real person's scan**, a name, a file number or a screenshot that shows them, not even in a private branch. Use the open samples, or say what kind of file it is: the machine, the transfer syntax and the number of images.

Found a security problem? Open an issue that says only that you found one, without the details, and we will ask you for them in private.

For something large, open an issue first, so that nobody works for nothing.

## Run it

[Run it](README.md#run-it) in the README has the steps. The documents under [docs/engineering](docs/engineering) explain why things are the way they are.

## Send a change

1. Fork the repository and create a branch: `git switch -c short-name-of-the-change`.
2. Change one thing per pull request.
3. Run the checks:

   ```bash
   npm run check              # types and build
   npm test                   # scans, measurements, reports
   npm run test:api           # the whole site, while npm run dev is running
   node tools/version.mjs     # version numbers agree
   cd models && python -m pytest tests    # only for the model server
   ```

4. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md). Leave the version number alone: it changes only with a release. [VERSIONING.md](VERSIONING.md) has the conditions with examples.
5. Open the pull request and say what changes for the doctor. For a page, add a screenshot in English and in Arabic, on a phone and on a computer.

GitHub runs the same checks.

## The rules of the house

- **The viewer works without any model.** An opinion is always an extra, and the doctor decides.
- **Marks can always be hidden**, and the picture underneath is never changed.
- **Few things on the screen.** Before you add a button, ask which one it replaces. Every button in the viewer has a short note.
- **Both languages.** Every text has its Arabic and its English, and the page works from right to left.
- **Words.** We do not write "patient" on the screens. The reason is in [The words we chose](docs/engineering/04-interface.md#the-words-we-chose).
- **No text under 14 px**, and nothing that only works with a mouse.
- **DICOM files never leave the browser.** Voxa rebuilds the scan without the name inside it. A name is stored only in a hospital that chose names, and a model server never receives it.
- **Scans and models need a licence** that allows this use. Name the source in the README and on the credits page.
- **Never commit** keys, passwords, `.dev.vars` or personal data.

## Making a release

For maintainers. [VERSIONING.md](VERSIONING.md) says which number is right.

1. `node tools/version.mjs minor` (or `patch`, or `major`) writes the next number everywhere. The steps below take 1.5.0 as the example.
2. In `CHANGELOG.md`, rename **Unreleased** to `[1.5.0] - date` and add a new empty **Unreleased**.
3. `node tools/version.mjs` must say "everything agrees". Commit and push, and wait for the checks.
4. `git tag v1.5.0 && git push origin v1.5.0`. GitHub then publishes the release with the notes from the changelog.
5. Apply new migrations, then `npm run deploy`.

By sending a change you agree that it is published under the [MIT licence](LICENSE).
