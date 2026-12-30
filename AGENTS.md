# GoL Banner

A static site that turns a message into a working Game of Life machine and exports it as GIF, video,
PNG or RLE. Vanilla TypeScript and Vite, no framework.

- Commands, folders and deployment are in the [README](README.md).
- Before a commit: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and
  `npm run test:e2e` when a page changed. CI runs all of them.
- Links that people have shared must go on showing the same banner. Read
  [settings and links](docs/agents/links.md) before you touch a setting or its default.

Read the page for what you are about to change:

| Before you change…                                           | Read                                             |
| ------------------------------------------------------------ | ------------------------------------------------ |
| `src/ticker`, `src/life`, loop lengths, speeds               | [The Life machine](docs/agents/machine.md)       |
| `src/render`, `src/worker`, exports, playback                | [Rendering and export](docs/agents/rendering.md) |
| `src/styles`, `src/ui`, the HTML pages, any text on the page | [Interface and design](docs/agents/interface.md) |
| Settings, defaults, the address, embeds                      | [Settings and links](docs/agents/links.md)       |
| Tests, or anything that needs a browser to check             | [Testing](docs/agents/testing.md)                |
| Commits, pull requests, licences of new parts                | [Git and licence](docs/agents/git.md)            |
