# Provider picker: the two Dani routes and the bare model id

Model 1 and Model 2 are the two Dani routes. Their ids carry the endpoint, `custom:dani-free:dani-free-auto` and
`custom:dani-free-cloud:dani-free-auto`, which is what keeps the rows distinct when the harness reports one model id for
both. Other parts of the app still key a route by the bare model id. These are known and deliberately not fixed yet;
each line names the file and what it would cost.

- **Usage windows.** `src/renderer/src/features/usage/plan-limit-rows.ts:22`, and `spentUsageWindow` in the picker,
  key a window by provider, account and model. Both routes report `dani-auto`, so Model 1 and Model 2 share one usage
  counter and one limit chip.
- **Option lookup by provider and id.** `findModelOption` in `packages/ui/src/components/provider-model-options.ts`,
  used by the picker's `selectedModel`, `selectedFixed` and effort paths, returns the first option with that id. Correct
  while the stored value carries its endpoint; a bare id resolves to whichever route is listed first.
- **Backend model cache.** Keyed by baseUrl fingerprint rather than endpoint id, so a lookup by endpoint id misses and
  the endpoint looks like it lists no models, even when the cache holds them.
- **Defaults the app picks for itself.** `src/backend/agent/providers/model-choice.ts:36` and `:89`, `model-tools.ts:34`,
  `custom-endpoints.ts:569` and `background-model.ts:13` match on the provider's bare default id, so a fallback can land
  on the other route's option. The defaults that get written to an agent are fixed in
  `src/backend/agent/providers/default-model.ts`, which keeps the agent's endpoint in the id.
