# @slaag/i18n

Message catalogues for every Slaag surface (AC-X1): `messages/af.json` (base) and `messages/en.json`, configured by the inlang project in `project.inlang`. Each app compiles them with Paraglide JS into its own `src/paraglide` (git-ignored) and imports `m` from there.

- Keys are snake_case; back-office keys start with `bo_`. Error keys the server sends (`error.upload.checksum_mismatch`) have messages named with underscores (`error_upload_checksum_mismatch`).
- Every key needs both languages with the same `{placeholders}`; `tools/i18n-check` enforces that and rejects hard-coded text in the apps' `.tsx`.
- The message-format plugin loads from `node_modules`, so compiling needs no network.
