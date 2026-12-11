# Refactor and audit rubric

| Area | Evidence to collect | Good first cut |
| --- | --- | --- |
| Coupling | A state change and the components or requests it invalidates | Move state to its owner; keep existing inputs |
| CSS specificity | Winning rule and the override chain | Move defaults into a lower-priority layer, remove paired overrides together |
| Bundle cost | Production route graph and transferred bytes | Remove the reachable import or split noncritical UI at its owner |
| A11y | Actual focus order, names and assistive technology result | Correct semantics and focus before polish |
| Regression risk | Journeys and states lacking a baseline | Add behavior checks and stable screenshots before migration |

Keep the boundary small and make the calling code independent of the implementation. Both views below receive one authoritative snapshot from the same owner.

```tsx
type ProjectSummaryProps = {
  summary: ProjectSummary;
  onOpenDetails: (projectId: string) => void;
};

export function ProjectSummarySurface(props: ProjectSummaryProps) {
  const useNewSummary = useFeatureFlag("project-summary-v2");
  return useNewSummary
    ? <ProjectSummaryView {...props} />
    : <LegacyProjectSummaryView {...props} />;
}
```

Do not fetch or write state in both variants. Keep stable selection and route ownership above this seam. Use the same test fixtures to compare both renderers, and remove the seam if no other policy needs it after cutover.

| Severity | Claim | Required evidence |
| --- | --- | --- |
| Blocking | User cannot finish a required task or loses data | Exact reproduction or reachable failing test |
| Major | Common task degrades; important input path excluded | Affected audience and trace or before/after proof |
| Minor | Local polish or maintainability issue | Concrete location and practical cost |
| Unverified | Plausible but not reproduced | What would confirm or rule it out |

- [ ] Request a focused result: ranked findings, affected users, evidence, fix order, and what remains unknown.
- [ ] Verify trusted rollback before increasing rollout. Delete the old implementation, test fixtures unique to it, and obsolete styles only after proving replacement coverage.
- [ ] Keep independent design improvements out of a parity change, or document their expected visual differences explicitly.

Sources: [Vercel web design guidelines skill](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines), [Martin Fowler on gradual displacement](https://martinfowler.com/bliki/StranglerFigApplication.html), [Playwright screenshot comparisons](https://playwright.dev/docs/test-snapshots).
