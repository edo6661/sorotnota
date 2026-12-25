# 3. Quota is claimed before the AI call

**Status:** accepted

## Context
Anyone can use the demo without an account, and each AI call costs money. A check followed by a call can be passed by many requests at once, and a crash after the call hides what was spent.

## Decision
One conditional update per limit (workspace, network address, day) claims a unit. The first unit is claimed in the transaction that stores the upload and its job; every further call claims its own unit before it is sent. If any limit is reached, nothing is claimed.

## Consequences
- The daily cost has a hard upper bound, also with parallel requests and crashes.
- A crash can waste a unit. That is the cheaper mistake.
- Samples have stored results, so they stay free and work when the AI service is down.
