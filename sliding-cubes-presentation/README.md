# Sliding Cubes presentation

The Reveal.js deck runs on port 8000. The embedded animations and interactive viewers come from the Sliding Cubes app on port 3000. Run both servers on the computer that opens the slides.

## Requirements

- Node.js 24 and npm
- Python 3 (the `python3` command, or `py -3` on Windows)

## Start from a fresh checkout

Use the repository's `presentation` branch. Run the following in two separate terminals, each starting at the repository root.

**Terminal 1 — Sliding Cubes app**

```sh
cd sliding-cubes
npm ci
npm run dev -- --port 3000 --hostname localhost
```

Wait for the app to report that it is ready at [http://localhost:3000](http://localhost:3000).

**Terminal 2 — Reveal.js deck**

```sh
cd sliding-cubes-presentation
npm ci
python3 -m http.server 8000 --bind 127.0.0.1
```

On Windows, use `py -3 -m http.server 8000 --bind 127.0.0.1` if `python3` is unavailable.

Leave both terminals running and open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in your browser. The deck loads Reveal.js and KaTeX from the presentation directory's `node_modules`.

## Troubleshooting

- **The slides appear as plain text.** Run `npm ci` in `sliding-cubes-presentation` and start the HTTP server from that same directory.
- **An animation or viewer is blank.** Make sure the app is running on port 3000. Open [the slide animation directly](http://localhost:3000/report/animation/slide) to check it, then reload the deck.
