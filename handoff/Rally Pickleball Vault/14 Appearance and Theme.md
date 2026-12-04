# Appearance and Theme

## Black and blue dark mode

The optional dark palette uses a black canvas, charcoal panels, blue actions and pale text. Solid actions use the same `#1D5BFF` blue as light mode, with white labels. Text-only blue accents use a lighter tint for readable contrast on dark surfaces. The existing white/blue light palette remains available.

Use the moon/sun button in the top bar. Larger screens also show a Dark/Light label. The welcome screen has the same control at the top. Its accessible name is **Dark mode**, with a pressed state indicating whether dark mode is active.

The preference is stored in this browser, survives reload and synchronizes across tabs on the same origin. It does not change league settings, membership, games or other users' preferences. Toggling the theme does not rerender the form or discard typed values. Light is the default when no preference was saved.

## Exceptions are intentional

- QR codes retain a white panel for scanning.
- Print output remains white with dark text.
- Participant-selected avatar colors remain distinct; theme blue is not used to overwrite personal color choices.
- Browser-native controls use the corresponding color scheme, but exact native appearance varies by browser/platform.

## Validation

Run `npm run e2e:theme` from the repository root. It covers preference persistence, cross-tab synchronization, narrow headers, retained form entries, dark text/background contrast, QR panel color and dialogs. Also rerun the existing browser journeys after any layout changes.

**Theme originally deployed December 1, 2026 as application release `298c8ee`; the owner subsequently requested blue instead of orange.** Live mobile checks at 320px and 393px verified light/dark switching, preference persistence, layout and cached theme assets without writing league data. Production backup and data-preservation smoke checks passed. The local theme, usability and existing role browser suites passed before deployment, including 96 computed AA text contrast pairs. Physical-device appearance remains a manual check.

## Blue palette release

Deployed December 1, 2026 as `72b1556`. Dark-mode action fills now match light mode exactly (`#1D5BFF`), with white labels and lighter blue text-only accents for contrast. Theme and desktop browser suites passed, including 96 computed AA text-contrast pairs. Public-site checks at 320/393/1024/1440 pixels confirmed the exact blue action fill, compact/wide layouts, preserved drafts and version-6 cached assets without league writes. Backups and data-preservation smoke passed.

See [[07 Testing and Evidence]] and [[13 Documentation Maintenance]].
