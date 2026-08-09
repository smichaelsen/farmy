# Sprout Hollow release quality gate

Every release must be played from a fresh save to the Garden Party. A feature is not done when it merely renders: its cue, hit target, feedback, save state, and next step must all work together.

## Child-first play review

At every new mechanic, verify without relying on explanatory documentation:

1. The next useful action is visually obvious.
2. The highlighted object is the object that actually receives the click or tap.
3. The action causes immediate world feedback and updates the visible reward.
4. The new reward or building changes what the player can do, not only a number.
5. The next nearby goal is visible without exposing the full progression.
6. A finished player receives a clear celebration and a repeatable playful action.

If a reviewer has to explain the intended interaction, the interaction fails this gate.

## Visual matrix

Capture and inspect these states at 320×568, 390×844, 768×1024, 999×574, and 1366×768:

- first open and first soil-patch cue
- growing and harvest-ready crop
- Rainbell Fountain unlocked and used
- Sunny Oven unlocked and used
- Cloud Bridge with moonberry empty, growing, and ready
- Grand Treehouse and Garden Party
- reset confirmation dialog

For every image, check that the action cue touches its target, Pip's bubble belongs to Pip, important text is not clipped, current resources remain visible, the dock does not cover the world action, and no horizontal overflow occurs. Short desktop layouts must fit without an accidental page scroll.

## Behavioral gate

- Complete the progression using only visible controls; never seed completion as the sole test.
- Confirm every visible target is hit-testable at its center with the expected element on top.
- Reload during growth and verify the crop resumes and becomes ready.
- Load a malformed/old save and verify recovery to a playable, non-negative state.
- Reset during delayed feedback and verify no old celebration or timer returns.
- Exercise the main path with keyboard only, including the reset dialog focus loop and Escape.
- With reduced motion enabled, verify progress remains truthful and no essential feedback disappears.
- Check the browser console after each milestone and on the deployed build.

## Release decision

A release is blocked by any misleading cue, intercepted target, hidden required resource, contradictory milestone, unrecoverable save, broken keyboard path, console error, or unexplained dead end. At least one independent visual/gameplay review must be incorporated before publishing a substantial interaction change.
