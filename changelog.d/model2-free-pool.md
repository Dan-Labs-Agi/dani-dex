### Added

- Model 2 now has a pool behind it: five free.ai accounts tried in order, with the free gateway first so a demo never depends on one account. A route is left for the next when it is rate limited, out of quota, gone, slow, or answers with nothing. A stream is only committed once it has said something, so a dead route never reaches a half-written answer. The keys live in the account Worker's secrets and never reach the app or a response.
