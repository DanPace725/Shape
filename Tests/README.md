# Weighted evidence scoring mock tests

Five synthetic assessments use the same scoring code as the SHAPE app. Category averages use scores above zero. Each report shows how many gifts contributed to each category average.

| Mock assessment | Answers | Gifts scored | Check |
| --- | ---: | ---: | --- |
| [Feedback carries more weight than interest](01-feedback-weight.md) | 92 / 92 | 23 / 23 | Passed |
| [Mixed answers change the ranking](02-ranking-change.md) | 92 / 92 | 23 / 23 | Passed |
| [Unknown, skipped, and zero answers](03-unknown-and-zero.md) | 27 / 92 | 3 / 23 | Passed |
| [Equal scores share a rank](04-exact-ties.md) | 92 / 92 | 23 / 23 | Passed |
| [Score limits and nearby low scores](05-score-limits.md) | 92 / 92 | 23 / 23 | Passed |

The reports above verify version 2, including all 625 complete response combinations. The runner also verifies version 3 against all 1,296 complete response combinations and checks skipped and unsure answers, coverage, category averages, ties, and ranking. The weights are provisional. Scores describe current evidence reported by the participant and can guide discussion.

To regenerate these reports, run `node Tests/run-weighted-evidence.mjs` from the repository root.
