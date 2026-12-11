# DialogR website

The product website is a static site in `docs/`, following DialogCreator's
paper, ink, blue, and Inter typography. It requires no build step. GitHub Pages publishes `main /docs` at
<https://roda.github.io/DialogR/>.

- `index.html`: product overview with actual dialog screenshots and declared-data features.
- `download.html`: platform release links, desktop package setup, and WebR.
- `usermanual.html`: searchable, linkable manual; all content also works without
  JavaScript, and print styles include every chapter regardless of search state.
- `css/site.css`: shared responsive layout and print rules.
- `commands.html`: optional command and package reference, separate from the task-based manual.
- `scripts/site.js`: manual search and screenshot enlargement.
- `images/manual/`: captures of the actual application, including statistical output,
  variable pinning and search, the Script Editor, and a presenter–participant Live Script session.
- `images/dialogr.svg`: the existing product icon.
- `fonts/`: Inter Regular and Bold with their SIL Open Font License.

Preview from the repository root:

```sh
python3 -m http.server 4186 --bind 127.0.0.1 --directory docs
```

## Web Analytics

Cloudflare Web Analytics is registered for `roda.github.io`. All four HTML
pages include its module script before `</body>`; the manual generator preserves
the same snippet when rebuilding `usermanual.html` and `commands.html`.
The site token is public and identifies the analytics destination.

To replace the snippet, obtain it from Cloudflare **Web Analytics → roda.github.io
→ Manage site** and update all four pages plus `scripts/manual/build-html.js`.
GitHub Pages continues hosting the site; no DNS change is needed. Filter analytics
by the `/DialogR/` path when viewing this repository's traffic.

## Updating the manual

Edit `scripts/manual/chapters.cjs`, then run
`node scripts/manual/build-html.js` to regenerate the manual and optional R
reference. Serving the generated website requires no build or dependencies.

The illustrated examples use the English R rendition of
[European Social Survey, Round 9, Romania](https://roda.ro/studies/roda-ess9?lang=en)
from the RODA catalogue. The downloaded file is `roda-ess9-v1-en.rds`, with
1,846 cases and 343 source variables. Analysis variables keep their `declared`
classes, value labels, and missing definitions. The source dataset is not
redistributed with this site. Set `DIALOGR_MANUAL_DATA` to its local path when
recapturing. Examples are informed by the accompanying descriptive and
inferential teaching scripts.

`scripts/manual/capture-screenshots.cjs` captures an isolated instance of the
real Electron application using the sibling DialogForge Playwright/Electron
installation. It imports the RODA ESS file, captures dialog choices and
the missing-value editor, and runs six unweighted analyses for result captures.
See `scripts/manual/capture-notes.json` for captured controls and output.
Regenerate the HTML after recapturing images so image dimensions stay current.
Use `DIALOGR_MANUAL_HELPERS_ONLY=1 node scripts/manual/capture-screenshots.cjs`
to capture just the three dialog-workflow illustrations.
Use `DIALOGR_MANUAL_OUTPUTS_ONLY=1 node scripts/manual/capture-screenshots.cjs`
to refresh only the six console output figures and their transcripts. Set
`DIALOGR_MANUAL_CAPTURE_IDS=crosstable` as well to refresh just the contingency table.

The merge chapters use the small invented CSV files in `docs/examples/`, not
ESS respondents. `scripts/manual/capture-merge-dialogs.cjs` opens the current
native application in an isolated profile, imports these files, captures both
new dialogs (including row-order matching), executes each merge, and checks the
resulting data. It uses the matching compiled DialogForge checkout. Run it with:

```sh
node scripts/manual/capture-merge-dialogs.cjs
npm run docs:build
```

Its exact R assertions are recorded in `scripts/manual/merge-capture-notes.json`.
The capture does not change the existing ESS screenshots. Keep the downloadable
examples, instructions, assertions, and resulting figures in agreement.

The current reference displays the product version from `package.json`. Check
these sources when behavior changes:

- `dialogs/dialogs.json` and `menu/menu.json`: coverage, names, menu paths.
- `dialogs/r/*/dialog.json` and `actions.js`: controls, defaults, command builders.
- `settings/settings.json`: package requirements and package-source policy.
- DialogForge `src/base-app/dialogs/source/import/actions.js`: import formats,
  options, and commands.
- DialogForge `src/dialog-runtime/custom-js/summaryBindings.ts`,
  `dialogBindings.ts`, and `dialogStateCallRouter.ts`: summaries and dataset state.
- DDIwR `R/internals.R`, `import_excel()`: supported workbook metadata layout.
- `package.json > product.releaseTags`: platform release destinations.
- `internal/web.env`: configured public browser application destination.

Each product dialog should retain a matching manual section ID. Keep the
filter/group/weight support table in sync with actual command construction.
Do not imply that Reset undoes executed data transformations.

The Split dialog stores its sort preference; its state handler does
not itself execute a sort, so the manual directs explicit sorting to Sort cases.

## Verification performed

Run `node scripts/manual/verify-site.cjs` with the preview server running to
check all four pages at desktop and mobile widths, image loading, local links,
manual search, and screenshot enlargement. The screenshot capture run also
executes frequencies, a contingency table, summaries, both t-tests, and ANOVA.
These checks do not validate every statistical option or platform installer.
