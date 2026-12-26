# Ingleezy videos

Short vertical films (1080 x 1920) that teach one piece of English through a small story told in Arabic. Everything is drawn in code and spoken by voices that run on your own machine, so there are no footage, music or voice fees.

| File | What it holds |
| --- | --- |
| `scripts/films.py` | the words of every film, line by line |
| `voice.py` | records the lines, checks each one with Whisper, writes the timings |
| `kit.js` | shapes, text, timing, the end card |
| `looks/<look>.js` | how one look draws photographs, English words and Arabic captions |
| `films/<name>.js` | the scenes of one film; its `look:` line says which look it uses |
| `render.cjs` | draws the frames |
| `sound.py` | makes the music and effects, joins sound and picture |

## Four looks, one per topic

| Topic | Look | Films |
| --- | --- | --- |
| Culture | `collage`: torn photographs, tape and a highlighter on crumpled paper | break-a-leg, nine-lives, coffee |
| Famous quotes | `titles`: huge slanted type on red, black and cream | already-taken, fear-itself |
| Funny mix-ups | `camera`: a 3D room seen by a security camera | can-i-bark-here, how-are-you |
| Film and TV lines | `neon`: glowing signs on a dark wall | houston, may-the-force, how-you-doin |

What ties them together: the English word being taught is always red, the Arabic captions sit at the same
height, and every film ends on the same card.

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

- One idea per film, told as a story by one narrator. Red marks the English word being taught.
- No clips from studio films or TV. Quote the line and draw the scene.
- The post text ends by saying that the voiceover is AI.
- A native speaker has to read the Arabic. Nobody has yet, for any of these films.

## Pictures and 3D models

The looks read `build/photos/` and `build/world.js`, which are not in the repo.

- Furniture and room textures: Poly Haven (CC0), rendered to cut-outs. People, dog, column, skeleton and
  cake: Quaternius and Kenney (CC0). Toy car, teacup, lantern and old camera: Khronos
  sample models (CC0).
- Cat and coffee cup: the scikit-image sample photographs (CC0 / public domain).
- Camel and coffee pot: Hikaya's own drawings.
- The map in `looks/map.js`: Natural Earth (public domain).

`THREE_DIR=<folder with three and esbuild installed> ./build-world.sh` builds the 3D room for the `camera` look.

## Older style samples

`styles/` holds the samples the four looks were picked from, each over the first 13 seconds of
`can-i-bark-here`. `node styles/render.cjs neon` draws one. The dog photographs some of them used have no
confirmed licence, so those samples are not for publishing.
The fonts in `styles/fonts/` carry their licences beside them.
