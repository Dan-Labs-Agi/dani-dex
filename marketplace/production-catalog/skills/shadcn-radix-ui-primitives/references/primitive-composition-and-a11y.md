# Primitive composition and accessibility

Use the correct primitive before choosing how it looks.

| Pattern | Keyboard and focus contract | Mistake |
| --- | --- | --- |
| Dialog / Sheet | Contain focus if modal; Escape closes when permitted; restore meaningful focus | Click through the overlay or lose focus on row removal |
| DropdownMenu | Arrow navigation, typeahead, Enter activates | Use menu roles for ordinary site navigation |
| Combobox | Keep input focus where required; arrows change active option; Enter selects | Hide the name or move focus into a virtualized option |
| Command palette | Label modal, label search, announce result count or no results | Register an unconditional global shortcut |
| Tabs | Roving focus; Enter/Space when activation is manual | Automatic activation forces a slow fetch |
| Toast | Announce status without moving focus; keep critical errors available | Action is available for only two seconds |
| Popover | Decide modal behavior and dismissal explicitly | Treat it as an unnamed modal by default |

Example using Radix's package API. A shadcn wrapper can provide the same composition if it forwards these props.

```tsx
import * as Dialog from "@radix-ui/react-dialog";

<Dialog.Root>
  <Dialog.Trigger asChild>
    <button type="button">Edit team name</button>
  </Dialog.Trigger>
  <Dialog.Portal>
    <Dialog.Overlay className="modal-overlay" />
    <Dialog.Content className="modal-content">
      <Dialog.Title>Edit team name</Dialog.Title>
      <Dialog.Description>Change the name shown to members.</Dialog.Description>
      <TeamNameForm />
      <Dialog.Close asChild>
        <button type="button">Cancel</button>
      </Dialog.Close>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
```

When mixing families is unavoidable, inspect the real DOM: the listbox portal can land outside the modal's interactive scope. If the primitive supports it, render that portal into a node within the dialog and retest pointer events, keyboard navigation and clipping. A visual stacking fix does not change inertness.

- [ ] Verify trigger, dialog title, description, close control, and error text with a screen reader.
- [ ] Test when a menu command opens a second layer. Decide which overlay restores focus and which remains open.
- [ ] After any generated component update, retest wrapper props and component family instead of assuming the rendered DOM is unchanged.

Sources: [Radix composition](https://www.radix-ui.com/primitives/docs/guides/composition), [Base UI Combobox](https://base-ui.com/react/components/combobox), [WAI-ARIA patterns](https://www.w3.org/WAI/ARIA/apg/patterns/), [shadcn mixed-portal issue](https://github.com/shadcn-ui/ui/issues/9712).
