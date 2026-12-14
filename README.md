# JUNOX

A Roland Juno-60 that you can play in the browser, written in TypeScript.

**[Play it](https://dzannotti.github.io/junox/)**

![The JUNOX panel](docs/junox.png)

## What it does

- Six voices. Each one has a DCO with saw, pulse and sub oscillator, a four-pole resonant filter, and an envelope.
- Noise, high-pass filter, LFO with delay, bender, and the stereo chorus: I, II, or both together.
- The 112 factory patches, in banks A and B.
- A scope in the display, sound recording, and links that share a patch.

The sound engine models the circuit of the synthesizer, block by block. It is plain TypeScript with no audio library, and it runs in an AudioWorklet.

## Play

| Input | How |
|---|---|
| MIDI keyboard | Connect it, then click **MIDI** and allow access. Notes and pitch bend work on all channels. |
| Computer keyboard | `A` to `;` are the white keys from middle C. The row above has the black keys. **Octave** moves them. |
| Mouse or touch | Click the keys, or slide over them. |

Web MIDI needs a browser that supports it, such as Chrome, Edge or Firefox. If a note stays on, click **Panic**.

## Develop

You need Node 26.

```sh
npm install
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run check` | Run the type check, the linter and the tests |
| `npm run build` | Build the page into `dist` |

Each pull request runs the checks. Each merge to `master` also publishes the page to GitHub Pages.

## Code

| Path | Content |
|---|---|
| `src/engine` | The synthesizer, one file for each circuit block. It does not use the browser, so the tests run it in Node. |
| `src/ui` | The panel, the keyboard, MIDI and the AudioWorklet |

The signal path, with the file names:

```
controls -> patch -> panel
                       |
     dco -> vcf -> vca, with envelope      (voice, six times)
                       |
     decimator -> high-pass -> level -> chorus -> out
```

`knobs.ts` converts a slider position to the 8-bit value that a patch stores. `panel.ts` converts that value to volts, hertz and seconds.

## Licence

[GPL-3.0](LICENSE). Roland and Juno-60 are trademarks of Roland Corporation, which has no connection with this project.
