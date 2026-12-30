# Rendering and export

Read this before changing `src/render`, `src/worker`, `src/ui/player.ts`, `src/ui/replay.ts` or
`src/ui/exports.ts`.

- **A dot is lit if any cell under it is alive**, as when zooming out in Golly. Averaging would blur the
  lettering.
- **The worker simulates and encodes, the page only draws.** It works in short slices and looks for newer
  messages between them, because a new setting abandons the run before it.
- **Playback goes from frame to frame, but a paused position can be any generation.** `replay.ts`
  simulates the generations in between on the main thread. The worst case measured was 64 ms for a jump
  and 1 to 3 ms for a step.
- **GIF, video and preview share their frames and delays.** Change them in `plan.ts`, never in one format
  alone.
- **A transparent GIF wipes every frame** (disposal method 2). With a background it does not, which keeps
  the file small.
- **Videos have even sizes**, because colour is stored for every second pixel only. Colours are converted
  in `video.ts`, not by the browser, so that every browser gives the same ones.
- **H.264 first, VP9 as the fallback.** Some encoders only fail while they work, so the fallback has to be
  able to start then as well.
- **The size warning for GIFs uses the limits that X documents.** The page names no site, on purpose.
- **Whole device pixels per dot** where that nearly fills the room. Otherwise the banner is drawn larger and
  scaled down by the browser. Scaling up looks uneven.
