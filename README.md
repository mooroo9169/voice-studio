# Voice Studio

Voice Studio turns text into natural speech, narrates long scripts paragraph by paragraph, and transcribes recordings, for the members of your workspace.

Inspired by https://elevenlabs.io

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Browse English and Spanish voices, filter by language and use, play samples and star favourites.
- Generate speech from up to 5,000 characters with a chosen voice and speed, then play or download the MP3.
- Search, sort and page through your past generations, replay, download, reuse or delete them.
- Upload audio or video up to 25 MB and get an editable, timestamped transcript as text or SRT captions.
- Build narration projects from ordered paragraphs, render only what changed, and download the whole project as one MP3.
- See your monthly character allowance; admins set the default and per-member limits and see everyone's usage.

Left out: accounts and sign-in, which your Gateway handles; voice agents; music, sound effects and video; voice cloning and design; dubbing; plans and billing; the developer API; expressive tags and team sharing.

## Setup

- Install: `pnpm install`.
- Run: `pnpm dev`. The Workers AI binding is remote even in development, so it uses your Cloudflare account.
- Test: `pnpm test` runs the unit tests. `checks/` holds the browser and request suites oss.new runs against the packaged release, with a local stand-in for the speech models.
- Deploy: `pnpm run deploy`. The deploy creates the D1 database and the `audio` R2 bucket and binds Workers AI.

There are no secrets or settings. R2 must be enabled on the Cloudflare account once. Each member gets 100,000 characters a month until an admin changes it on the Usage page.

## Limitations

- Speech uses the Workers AI speech models; Workers AI usage is billed to your Cloudflare account.
- Long generations encode MP3 inside the Worker and can use several seconds of CPU; a Workers paid plan is needed.
- Transcripts have no speaker labels, and video files are passed to the speech-to-text model as they are, so some containers may fail to transcribe.
- The release checks run against a local model stand-in; real model output and a live deployment were not tested here.
