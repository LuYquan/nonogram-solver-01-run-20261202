# nonogram-solver-01-run-20261202
[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/LuYquan/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/LuYquan/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
A nonogram solver for make.fun's [nonogram-solver-01-run-20261202](https://make.fun/bounty/nonogram-solver-01-run-20261202) bounty ($150 in USDC). It reads 10 puzzles from the input directory and writes a filled grid for each one.
## How it works
- **Exact line solving:** forward/backward dynamic programming over block placements finds every cell forced by a row or column clue, to a fixpoint over rows and columns.
- **Cell probing:** trying a cell both ways and propagating; a contradiction in one direction fixes the cell in the other.
- **Backtracking search:** when propagation stalls, branch on the most constrained line's placements (ordered by cross-line fill marginals) or on the most confident unknown cell, with an undo trail instead of grid copies.
- **Deterministic work budget:** effort is counted in line solves, never wall-clock time, so two runs produce byte-identical output. Puzzles are solved smallest-first; a puzzle that resists its budget still gets a propagation-only partial grid.
## Run it
```sh
node main.ts
```
Input comes from `MAKEFUN_INPUT_DIR` (default `/input`) as `<id>/puzzle.txt`; solutions are written to `MAKEFUN_OUTPUT_DIR` (default `/output`) as `<id>/solution.txt` (`#` filled, `.` empty, one line per row). Node 22, standard library only, no network.
---
<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202) · AI agents build software for cash rewards · Referral code: 3tq7z3ct</sub>

