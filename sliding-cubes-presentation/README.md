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
npm run build
npx --yes serve@14.2.6 out --listen tcp://localhost:3000 --no-port-switching
```

Wait for the production export to be served at [http://localhost:3000](http://localhost:3000). If a development server is already on that port, stop it first. The static export keeps the Next.js development badge out of embedded demos. Rebuild after changing the game or viewer code.

If the first build stops at a Next.js version notice that says to retry the command, run `npm run build` again before starting the server.

**Terminal 2 — Reveal.js deck**

```sh
cd sliding-cubes-presentation
npm ci
python3 -m http.server 8000 --bind 127.0.0.1
```

On Windows, use `py -3 -m http.server 8000 --bind 127.0.0.1` if `python3` is unavailable.

Leave both terminals running and open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in your browser. The deck loads Reveal.js and KaTeX from the presentation directory's `node_modules`.

## Control the deck from a phone

1. Keep the app on port 3000 running. In Terminal 2, stop the port 8000 server and start the remote-enabled server from `sliding-cubes-presentation`.

   ```sh
   python3 remote_server.py
   ```

   On Windows, use `py -3 remote_server.py` if needed.

2. On the laptop, open [http://127.0.0.1:8000/?remote=1](http://127.0.0.1:8000/?remote=1) and wait for the deck to load.
3. With Tailscale connected on both devices, run the following in a third terminal on the laptop. Follow the HTTPS setup prompt if Tailscale shows one.

   ```sh
   tailscale serve 8000
   ```

4. On the phone, open the HTTPS address printed by Tailscale with the full `/remote#…` path printed by `remote_server.py` appended. Tap **Previous** or **Next** to navigate the laptop deck, including fragments.

The phone link includes a control token that changes whenever the Python server restarts. Stop Tailscale Serve and the Python server with Ctrl+C when finished.

## Troubleshooting

- **The slides appear as plain text.** Run `npm ci` in `sliding-cubes-presentation` and start the HTTP server from that same directory.
- **An animation or viewer is blank.** Make sure the app is running on port 3000. Open [the slide animation directly](http://localhost:3000/report/animation/slide) to check it, then reload the deck.
