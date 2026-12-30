# Testing

Read this before writing or running tests, or when a test fails for no clear reason.

- **The browser tests build the site and serve it on port 4199.** The port is fixed and nothing is reused, so only
  one run at a time works. A development server on another port does not get in the way.
- **`BROWSER_PATH` uses an installed Chromium browser** instead of Playwright's download, for example
  `BROWSER_PATH="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" npm run test:e2e`.
- **Every browser test runs twice,** as `desktop` and as `phone`. On the phone only one group of settings is open:
  call `openTab` first. "Message" is the name of a tab and of a field there, so ask for the `textbox`.
- **Simulations take time.** Wait with `ready(page)`, not for a fixed time. The longest message runs close to its
  limit of 20 seconds and fails on a busy computer. Run it alone before looking for a bug.
- **Text is slightly wider on the Linux machines of CI.** A layout that only just fits here fails there, so leave some
  room.
- **Brave adds noise to colours that a page reads back from a canvas,** so compare their opacity or use exports.
- **Colours change with a short transition.** Poll for a computed style instead of reading it once.
- **Not covered:** Firefox, Safari, real phones, the on-screen keyboard, and real full screen, which Brave refuses under
  automation. Say so in the pull request if a change touches them.
