# 133bpm Livestream Project

133bpm is an experimental livestream project, playing with the UX of how a livestream works. The aim is that on the page, a viewer sees only what's in the frame of the host's camera, but they can click on particular objects in that frame, and take control of them remotely.

Our first test feature was the horn, now commented out.

Our first real feature is the character. In the frame, the host will show a screen that has the rendering from /character displaying. A guest can click on the portion of the frame containing the screen and take control of the character. From that point, audio from their mic is sent to all viewers, and the character's mouth moves to their audio.

Future features will be lights that a viewer can control, and robotic motors that make puppets possible.

## Technical Summary

Two-device video/audio calling over a LiveKit room, deployed as a static
site on Netlify with one serverless function for token minting.


## Local development

The app needs the token endpoint to mint LiveKit JWTs. Locally, run the
equivalent of the netlify function in a second terminal:

```sh
npm run token   # serves /api/token on :8787, reads .env
```

Then `npm run dev` as usual — vite proxies `/api/*` to it (see
`vite.config.ts`). Deployed, Netlify serves the same path via the
`/api/*` redirect in `netlify.toml`.
