# Which version number is right?

Voxa follows [Semantic Versioning 2.0.0](https://semver.org). A version has three numbers, `MAJOR.MINOR.PATCH`, and the change decides which one goes up. How much work it was does not matter.

## The three questions

Look at everything that changed since the last release and ask in this order. **Stop at the first yes.**

| | Question | If yes | From 1.4.2 to |
|---|---|---|---|
| 1 | Does something that worked before stop working, or must a hospital do something new by hand to keep it working? | **MAJOR** | `2.0.0` |
| 2 | Can people do something new, or is something marked as going away? | **MINOR** | `1.5.0` |
| 3 | Is something repaired, faster or clearer, with nothing new to learn? | **PATCH** | `1.4.3` |
| | None of them: only documentation, tests or comments | No release needed | `1.4.2` |

One release has one number, and the biggest change in it decides. Ten repairs and one new feature are a MINOR.

## What counts as "worked before"

These are the promises Voxa makes. Breaking any of them is a MAJOR:

- **The model API:** the requests `/v1/health` and `/v1/analyze`, the answer sent back, and the key. A model server that a hospital connected must go on working with a newer site of the same MAJOR.
- **Stored data:** health files, scans, opinions and signed reports. A new table or column that comes with a normal migration is fine. Data that is lost, or must be converted by hand, is not.
- **Signed reports:** a report that was signed reads the same after an update.
- **Files it opens:** a scan that opened before still opens.
- **The viewer's habits:** the keys and the mouse actions doctors have learned.
- **Settings:** the names and the meaning of `ENCRYPTION_KEY`, `EMAIL_FROM`, `VOXA_MODEL`, `VOXA_KEY` and `VOXA_WEIGHTS`.

Everything else is internal and may change in any version: the layout of the pages, the site's own `/api` requests, folders and function names.

## Examples

| Change | Number |
|---|---|
| A field in the model's answer gets another name | MAJOR |
| The key `M` no longer hides the marks | MAJOR |
| `VOXA_KEY` gets another name | MAJOR |
| A third open model can be connected | MINOR |
| The model's answer may carry a new, optional field | MINOR |
| The viewer opens a kind of DICOM file it refused before | MINOR |
| A length was measured wrongly | PATCH, and the changelog says which reports to check |
| A security hole is closed and nothing else changes | PATCH |
| A spelling mistake in the README | No release |

## Rules that always apply

1. A number goes up **by one**, and the numbers to its right return to zero: after `1.4.2` comes `1.4.3`, `1.5.0` or `2.0.0`, never `1.7.0`.
2. They are whole numbers, not decimals: after `1.9.0` comes `1.10.0`.
3. **A published version is never changed.** If it has a mistake, publish the next PATCH. A migration that was published is never edited either: add a new one.
4. The site and the model server carry the same number. The number a connected model reports is the model's own and is not part of this.
5. Every version has an entry in [CHANGELOG.md](CHANGELOG.md). A MAJOR also says what the hospital must do.
6. **Anything that changes a measurement, a mark or a report is named in the changelog**, however small. A doctor must be able to see it.
7. **Not sure between two?** Take the bigger one.

## Test versions

To let others try something before it is finished, add `-rc.1` ("release candidate") to the number it will have: `1.5.0-rc.1`, then `1.5.0-rc.2`, and finally `1.5.0`. GitHub marks these as pre-releases.

## If you develop your own version

- **You send the change to us** (a pull request): do not touch the number. Say in the pull request which question you answered with yes. We set the number when we release.
- **You publish your own edition:** take the number your change would get, and add your name: `1.5.0-sara.1`, then `1.5.0-sara.2`. Everyone sees what it is based on, and it can never be confused with an official version.
- **It has become a different product:** give it its own name and logo, and start at `1.0.0`. The MIT licence allows it. Keep the licence text.

## Let the tool do it

```bash
node tools/version.mjs patch         # 1.4.2 -> 1.4.3
node tools/version.mjs minor         # 1.4.2 -> 1.5.0
node tools/version.mjs major         # 1.4.2 -> 2.0.0
node tools/version.mjs 1.5.0-rc.1    # a test version
node tools/version.mjs               # check that every file agrees
```

It writes the number everywhere and refuses one that breaks the rules above. GitHub runs the check on every change. The remaining steps are in [Making a release](CONTRIBUTING.md#making-a-release).
