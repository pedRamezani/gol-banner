# Settings and links

Read this before changing `src/ui/settings.ts`, a default, or anything that is written to the address.

- **All settings are in the part of the address after the `#`.** Servers never see it, which is why there is
  one preview picture for all links.
- **Links leave out every value that equals its default.** Changing a value in `DEFAULTS` therefore changes
  banners that people have already shared. A nicer first visit belongs in `startSettings`.
- **Every value is checked when it is read.** `decodeSettings` replaces what it cannot use by the default, so
  old and broken links still open.
- **A link shows the same banner everywhere.** A phone starts with "Tape only" on a first visit, but never
  changes a link.
- **The theme is not in the link.** It belongs to the person who looks, not to the banner.
- **There is no `og:url`.** Some apps link to it instead of the shared address, which loses the settings.
- Links between the two pages carry the settings along: give them `data-carry`.
- `&view=banner` hides everything but the banner. New elements on the page are hidden there without being
  named, as long as they are not inside the stage.
- In a frame, the banner is only see-through if page and frame have the same `color-scheme`. The embed code
  sets it, so keep both sides in step.
