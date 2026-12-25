# 4. Revisions instead of locks for review

**Status:** accepted

## Context
Corrections save while a person types. The same document can be open in two tabs, and answers can be lost on the way.

## Decision
Every save, approval, rejection, and reopening sends the revision it was based on. The update only succeeds if the row still has that revision. On a conflict the app loads the latest version and compares: if the lost save had arrived after all, it continues; otherwise it shows both values and lets the person choose.

Approval checks the rules again on the server and needs the exact list of warnings that the person confirmed.

## Consequences
- No silent overwrite and no lock that stays behind in a closed tab.
- The client needs a small state machine for saving, which is tested without a browser.
