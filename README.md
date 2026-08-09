# Sprout Hollow

A tiny, cheerful build-and-grow strategy game designed for children and first-time management-game players.

Plant sunberries, collect sun drops, and turn a small floating meadow into a lively home. New buildings teach themselves through visible changes: water speeds crops, an oven improves harvests, and a bridge opens a moonberry island. Progress is saved automatically in the browser. There are no accounts, ads, purchases, penalties, or stressful timers.

## Play locally

No build step or dependencies are required.

```sh
python3 -m http.server 4173
```

Then open <http://localhost:4173>.

## Design principles

- Visual teaching through highlights, animation, and character reactions
- One friendly resource economy with forgiving decisions
- Short early loops and gradually introduced buildings
- World changes that make progress immediately visible
- Responsive, keyboard-accessible controls and reduced-motion support

## Quality process

Releases are played through end to end and visually inspected across a viewport-and-game-state matrix. Interaction cues are checked against their real hit targets, saves are tested through interruption and corruption, and the deployed build receives a final smoke test. The complete, repeatable gate is in [QUALITY.md](QUALITY.md).

## License

[MIT](LICENSE)
