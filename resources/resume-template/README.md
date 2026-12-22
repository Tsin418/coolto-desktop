# Resume template source snapshot

This directory pins the current Web renderer implementation that corresponds to
the runtime assets under:

```text
src/desktop/renderer/src/resume/template/
```

**Contributors only need `npm run check:resume-template`** (part of
`npm run check`). Two of the repositories named below are private, so
`npm run sync:resume-template` works only for maintainers who have them next to
this one.

The three authorities are intentionally separate:

- `cv-agent-be` (private): persisted `Resume.structured` semantics, layout manifest,
  and profile hashes. The fonts are this repository's own, see
  `THIRD_PARTY_NOTICES.md`;
- `cv-agent-app` (private): canonical Web DOM/CSS renderer and DOM measurement;
- this App: an independent local Pi Agent and renderer that must preserve both
  contracts.

Do not edit copied files directly. Maintainers refresh them with:

```bash
npm run sync:resume-template
```

Verify drift with:

```bash
npm run check:resume-template
```

The check validates font checksums from the manifest and verifies every copied
source against `source-lock.json`. Where the private repositories are present,
it also compares the App manifest with them and fails when an upstream source
changed.

Files ending in `.source` are read-only references. They are not compiled into
the App. The App renderer will use normal HTML/Vue rather than importing the
uni-app component directly, but it must preserve the same canonical DOM classes,
CSS-variable mapping, font rules, section/item/bullet IDs, and measurement
algorithm.

The persisted JSON shape is represented in `src/resume/types.ts`. The App and
Web store that snake_case `ResumeStructure` directly, the App in its local data;
no App-only translation format is allowed.
