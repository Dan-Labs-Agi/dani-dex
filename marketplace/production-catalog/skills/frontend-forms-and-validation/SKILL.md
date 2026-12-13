---
name: frontend-forms-and-validation
description: Build or repair accessible forms, multi-step flows, and complex fields when users need reliable validation, draft recovery, or safe submission retries.
---

# Frontend forms and validation

## Workflow

1. Define the accepted submission with a schema such as Zod. Distinguish missing, blank, zero, unchecked, and repeated values. Normalize at the boundary and validate again on the server after authorization. Map field errors to stable paths; keep unknown failures at form scope.
2. Use native HTML and FormData for simple forms. Use React Hook Form where conditional inputs, arrays, or selective validation justify it. Reconcile transformed schema output with input types. Use `Controller` only for controlled widgets; do not register them twice. Give dynamic rows stable keys and define whether hidden branch values are cleared or retained.
3. Label every input. Use `fieldset` and `legend` for related fields. Preserve hint IDs when adding an error to `aria-describedby`. Set `aria-invalid` only when the current value is invalid. After submit, reveal the first invalid step and focus the first invalid field after it mounts; if no visible field can explain failure, focus an error summary.
4. Validate lightly while editing and fully at submit. Step controls validate that step; final submission validates every applicable field. Use one persistent live region for pending and success messages and avoid announcing the same error twice.
5. Assign a logical submission an idempotency key. Keep it for retries after an unknown result, not for a changed payload. Require server enforcement and a way to retrieve or replay the result. Disable repeat activation while pending without removing the current focus target. Optimistically display only reversible changes; roll them back and keep inputs on rejection.
6. Store a versioned, scoped draft only with permission and only for allowed fields. Set an expiry and offer resume or discard. Do not store credentials, payment details, sensitive files, or private fields in browser storage. Keep the draft on transient errors; clear on confirmed success or explicit discard.

## Verification

- [ ] Submit valid, empty, and malformed values by keyboard. Test focus and spoken status with one screen reader.
- [ ] Test repeated fields, removed rows, back navigation, resumed drafts, and a server error in a previous step.
- [ ] Test double activation, bad connection, lost response after commit, retry with the same key, and server rejection. Check that no duplicate write occurs and that values survive.

See [form accessibility and validation](references/form-accessibility-and-validation.md) for input wiring and submit cases.
