# Table and virtualization patterns

Server-side filtering, sorting and pagination must agree. Do not install client row models that imply work across data the client does not have.

```tsx
const table = useReactTable({
  columns,
  data: page.rows,
  getRowId: (row) => row.id,
  getCoreRowModel: getCoreRowModel(),
  rowCount: page.total,
  manualFiltering: true,
  manualSorting: true,
  manualPagination: true,
  state: { columnFilters, sorting, pagination },
  onColumnFiltersChange: changeFiltersAndResetPage,
  onSortingChange: changeSortAndResetPage,
  onPaginationChange: setPagination,
});
```

If using cursors, model next and previous controls from server cursors; an unknown total cannot produce a meaningful last-page button. Preserve sort order across requests using a unique tie-breaker. Snapshot all-matching bulk selection and display whether the job uses a live query or a fixed snapshot.

```tsx
const rows = table.getRowModel().rows;
const virtual = useVirtualizer({
  count: rows.length,
  getScrollElement: () => viewportRef.current,
  estimateSize: () => 44,
  getItemKey: (index) => rows[index]!.id,
  overscan: 8,
});
```

Use `virtual.getTotalSize()` for the scroll extent, and `virtual.getVirtualItems()` for rendered ranges. For variable rows, add the virtual index as `data-index` and use `virtual.measureElement` as the ref. In an ARIA grid, expose logical row indices and total count when known; keep the active row mounted or scroll it into range before transferring focus. Test announcements in the actual DOM, not only the visual layout.

| Operation | State to display | Recovery |
| --- | --- | --- |
| URL filter changes | Filter and loading indicator; old results labeled stale if kept | Reset cursor and ignore obsolete results |
| Select all matching | Matching total and exclusions | Clear or reconfirm selection when filter changes |
| Bulk update partial failure | Separate completed and failed counts | Retry failed IDs only |
| Server export | Scope, format, progress and expiry | Cancel or retry without submitting twice |

- [ ] Use `aria-sort` on the active header, an accessible sort button, and row-scoped selection names.
- [ ] Test variable row heights, resize, keyboard focus away from the viewport and pinned overlay clipping.
- [ ] Compare page counts, selected IDs, export scope and an actual spreadsheet's treatment of untrusted values.

Sources: [TanStack Table pagination](https://tanstack.com/table/v8/docs/guide/pagination), [TanStack Virtual API](https://tanstack.com/virtual/latest/docs/api/virtualizer), [WAI-ARIA grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/).
