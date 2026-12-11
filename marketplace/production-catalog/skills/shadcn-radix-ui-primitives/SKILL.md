---
name: shadcn-radix-ui-primitives
description: Build or repair shadcn, Radix, or Base UI dialogs, menus, comboboxes, tabs, and overlays when composition, focus, keyboard behavior, or portal layering is at risk.
---

# Accessible UI primitives

1. Inspect the installed primitives, generated shadcn wrappers, and their package versions. Identify whether each wrapper uses Radix or Base UI; do not combine their composition props or assume their dismiss layers interoperate. Prefer the existing primitive family inside nested overlays.
2. Choose semantics by behavior. A blocking decision is a Dialog or alert dialog; a Sheet is often a dialog with edge placement. A Popover is positioned supplementary content, a DropdownMenu is a list of commands, a Combobox edits or selects a value, and Tabs switch nearby panels. Use a labeled Dialog around a command palette and use a status or Toast for transient feedback, not required decisions.
3. Preserve the primitive's role, IDs, forwarded refs, event handlers, and supplied trigger props. Render a real button for actions and an anchor for navigation. With Radix `asChild` or Base UI's render API, supply a compatible single child that forwards all required props. Never nest interactive elements to obtain styling.
4. Plan focus before opening: trapping for a modal, initial focus based on purpose, and return to the opener or a logical successor if it disappears. Preserve Escape, outside-click rules, item navigation, and manual activation where a tab panel is slow. Verify keyboard shortcuts do not fire in composing or editable fields unless appropriate.
5. Plan the actual portal container, stacking context, inert regions, and scroll locks. Give overlays an ordered layer scale; do not fix modal clicks with a higher z-index. Test a nested popup inside its owning modal and a second overlay in a separate sibling.
6. Customize visually through data attributes and owned style slots. Do not hide the accessible title, remove the focus ring, replace the live region, or announce a toast and inline status twice.

## Verify

- [ ] Open and close by pointer, keyboard and Escape. Check Tab/Shift+Tab, arrows, typeahead, and focus restoration.
- [ ] Exercise nested popups, viewport collision, scroll lock, dark mode, high contrast, and reduced motion.
- [ ] Check empty, loading, disabled and failed actions, accessible names and announcements, and screen reader behavior.

See [primitive composition and accessibility](references/primitive-composition-and-a11y.md).
