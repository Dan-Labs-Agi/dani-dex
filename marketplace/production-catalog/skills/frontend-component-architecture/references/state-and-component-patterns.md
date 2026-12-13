# State and component patterns

| State | Owner | Reset or invalidation |
| --- | --- | --- |
| Project records | Server; TanStack Query caches `["projects", workspaceId, filters]` | Refetch on agreed policy, invalidate affected keys after mutations |
| Status filter and page | Typed URL state, for example `nuqs` adapters | Reset page in the same URL update that changes filters |
| Open menu and hovered row | Local component or headless primitive | Close on dismissal, not on background fetch |
| Unsaved editor changes | Editor draft | Reset explicitly on discard or confirmed save |
| Totals from visible rows | Render-time derivation | Derive from current rows, never synchronize with an effect |

```tsx
<Tabs value={section} onValueChange={setSection}>
  <Tabs.List aria-label="Project details">
    <Tabs.Trigger value="overview">Overview</Tabs.Trigger>
    <Tabs.Trigger value="activity">Activity</Tabs.Trigger>
  </Tabs.List>
  <Tabs.Panel value="overview"><Overview /></Tabs.Panel>
  <Tabs.Panel value="activity"><Activity /></Tabs.Panel>
</Tabs>
```

Back this styled API with a headless tabs implementation. For remote panels, use manual activation if selection cannot display instantly. Preserve focus and the roles and relationships supplied by the primitive.

For a per-row star action, render pending values from the mutation queue rather than replacing the whole list cache:

```tsx
const pendingStars = useMutationState({
  filters: { mutationKey: ["project-star", workspaceId], status: "pending" },
  select: (mutation) => mutation.state.variables as StarChange,
});
const projectsForDisplay = projects.map((project) => {
  const change = pendingStars.findLast((value) => value.id === project.id);
  return change ? { ...project, starred: change.starred } : project;
});
```

Set `StarChange` to an explicit desired value, not a blind toggle. Permit one pending write per row or serialize writes by row and use a version or sequence on the server. Return the invalidation promise from the settled handler to keep the optimistic value until refetch completes. On error, show an actionable message; the optimistic overlay drops without undoing another row's work.

| State | Render | Recovery |
| --- | --- | --- |
| First load | Reserved skeleton, named busy region | Retry after failure |
| Empty | Explain why it is empty | Clear filters or create the first item |
| Error with no data | Plain error and targeted retry | Keep route and filters |
| Partial or stale | Usable rows and a local status | Retry the failed region |
| Offline | Cached rows with age, or standalone offline state | Retry on reconnection; never promise writes were saved |
| Ready | Data and available actions | Keep layout stable during refresh |

- [ ] Check that a second mounted instance does not read the first instance's context.
- [ ] Test hydration from a shared URL, update filters and page together, and reload to verify the exact state.

Further reading: [React state ownership](https://react.dev/learn/sharing-state-between-components), [TanStack Query optimistic updates](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates), [nuqs](https://nuqs.dev/), [WAI-ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/).
