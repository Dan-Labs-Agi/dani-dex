# Form accessibility and validation

Keep hint and error IDs distinct. This fragment expects the form owner to focus the first invalid control after error rendering and to keep a mounted status region.

```tsx
<label htmlFor="invite-email">Work email</label>
<input
  id="invite-email"
  name="email"
  type="email"
  autoComplete="email"
  required
  aria-invalid={emailError ? true : undefined}
  aria-describedby={emailError ? "email-hint email-error" : "email-hint"}
/>
<p id="email-hint">Use the address that will receive the invitation.</p>
{emailError && <p id="email-error">{emailError}</p>}
<p role="status">{submissionStatus}</p>
```

Native constraints work without JavaScript. Use `noValidate` only when replacing their feedback with a complete accessible submit path. Enable server-side validation even when native constraints run.

```ts
import { z } from "zod";

const invite = z.object({
  email: z.string().trim().pipe(z.email()),
  roles: z.array(z.enum(["reader", "editor"])).min(1),
  notify: z.boolean(),
});

function parseInvite(form: FormData) {
  return invite.safeParse({
    email: form.get("email"),
    roles: form.getAll("role"),
    notify: form.get("notify") === "on",
  });
}
```

This checkbox uses its default `on` value. File inputs need independent size and type checks on the server. Disabled fields are not submitted. Cross-field rules should attach to the field the user can correct. For asynchronous availability checks, discard obsolete results and recheck at submit.

| Outcome | Form response | Key and draft |
| --- | --- | --- |
| Validation rejection | Map field errors and focus the first one | Preserve input; modified payload uses a new key |
| Timeout, result unknown | Offer retry or check submission status | Reuse key and exact payload; keep draft |
| Confirmed duplicate retry | Render the original successful result | Clear corresponding draft |
| Version or edit conflict | Explain the conflict and offer review | Keep draft; require deliberate resubmission |
| Confirmed success | Show the next step and announce success | Clear draft and pending state |

- [ ] On the server, scope keys by actor and operation, bind each key to a payload fingerprint, and persist the result atomically with the write or use a durable equivalent. Reject a different payload for an existing key.
- [ ] Test password-manager and autofill behavior, paste, browser Back, permission failure, and draft expiry where applicable.

Further reading: [WAI form notifications](https://www.w3.org/WAI/tutorials/forms/notifications/), [React Hook Form](https://react-hook-form.com/docs), [Zod](https://zod.dev/).
