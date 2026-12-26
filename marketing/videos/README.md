# Ingleezy videos

Short vertical films (1080 x 1920) that teach one piece of English through a small story told in Arabic. Everything is drawn in code and spoken by voices that run on your own machine, so there are no footage, music or voice fees.

| File | What it holds |
| --- | --- |
| `scripts/films.py` | the words of every film, line by line |
| `voice.py` | records the lines, checks each one with Whisper, writes the timings |
| `kit.js` | people, captions, transitions, end card |
| `films/<name>.js` | the scenes of one film |
| `render.cjs` | draws the frames |
| `sound.py` | makes the music and effects, joins sound and picture |

## Make a film

```
pip install sherpa-onnx soundfile numpy      # plus ffmpeg, node and playwright
export MODELS=/path/to/models                # see below
python3 voice.py houston
node render.cjs houston --sheet              # one still per line: build/houston/sheet.jpg
node render.cjs houston && python3 sound.py houston
```

The finished film is `build/houston/houston.mp4`. To redo single lines: `python3 voice.py houston:a5,c3`.

`MODELS` needs three folders, unpacked from the [sherpa-onnx releases](https://github.com/k2-fsa/sherpa-onnx/releases): `st3` (Supertonic 3, the Arabic narrator), `kok` (Kokoro multi-lang v1.0, the English speakers) and `wh` (Whisper turbo, the check).

## House rules

- One idea per film, told as a story by one narrator. The English is the only thing in red.
- No clips from studio films or TV. Quote the line and draw the scene.
- The post text ends by saying that the voiceover is AI.
- A native speaker has to read the Arabic. Nobody has yet, for any of these films.

## Style samples

`styles/` holds five other ways of drawing the films (clay, paper, words, cinema, sketch), each over the first
13 seconds of `can-i-bark-here`. They exist so one can be picked for all the films.

```sh
python3 styles/sound.py                        # once, after can-i-bark-here has a voice
node styles/render.cjs clay                    # build/styles/clay.mp4
node styles/render.cjs clay --stills 2.6,4.9   # a contact sheet
```

`neon`, `pixel`, `camera` and `sunset` are drawn in code; the last two also use the photographs below.

Four more styles are built on photographs (`collage`, `pop`, `poster`, `oldfilm`; `styles/photo.js` prints the
cut-outs). They read `build/photos/` (`car-big.png`, `dog2-big.png` with transparent backgrounds, `dog1-full.jpg`,
`dog2-full.jpg`, `paper.jpg`), which is not in the repo: the dog photographs are stand-ins whose licence is not
confirmed, so replace them before anything is published.

`clay` needs three.js outside this repo: `THREE=/path/to/node_modules/three node styles/render.cjs clay`.
The fonts in `styles/fonts/` carry their licences beside them.
