# 5. Money as whole hundredths

**Status:** accepted

## Context
Indonesian documents write `1.500.000` and American ones `1,500.00`. Floating-point numbers make sums differ by a cent and create false warnings.

## Decision
Amounts are integers in hundredths in the database, the API, and the browser. One parser reads both notations, with or without a currency symbol. The same validation module runs in the browser and on the server.

A numeric date that can be read two ways, such as `03/04/2026`, is never guessed. The person chooses.

## Consequences
- Totals are compared exactly.
- Exports write plain decimals, so other programs read them without knowing the locale.
