# App Router patterns

This example assumes the project has enabled Cache Components in Next.js 16. Keep public caching and private access checks in distinct functions.

```tsx
import { cacheLife, cacheTag } from "next/cache";
import { Suspense } from "react";

async function PublicPlans() {
  "use cache";
  cacheLife("hours");
  cacheTag("published-plans");
  const plans = await listPublishedPlans();
  return <PlanCards plans={plans} />;
}

async function CurrentSubscription() {
  const viewer = await requireViewer();
  const subscription = await readSubscriptionFor(viewer.accountId);
  return <SubscriptionView subscription={subscription} />;
}

export default function PlansPage() {
  return (
    <main>
      <h1>Plans</h1>
      <PublicPlans />
      <Suspense fallback={<SubscriptionPlaceholder />}>
        <CurrentSubscription />
      </Suspense>
    </main>
  );
}
```

```ts
"use server";

import { updateTag } from "next/cache";

export async function publishPlan(form: FormData) {
  const viewer = await requireViewer();
  const planId = parsePlanId(form.get("id"));
  await publishPlanAs(viewer, planId);
  updateTag("published-plans");
}
```

`publishPlanAs` must check the viewer's permission for that plan at write time. An authenticated webhook that updates the same cache can use `revalidateTag("published-plans", "max")` in its Route Handler instead.

| Route unit | Purpose | Failure to test |
| --- | --- | --- |
| `photos/[id]/page.tsx` | Standalone photo on direct load | Not found and unauthorized |
| `@modal/(.)photos/[id]/page.tsx` | Photo modal on client navigation from the shared layout | Close restores focus to the opener |
| `@modal/default.tsx` | Unmatched slot on reload | Direct URL renders the standalone view |
| `@modal/page.tsx` and `@modal/[...rest]/page.tsx` | Null slot at root and on other routes | Modal does not stay open after navigation |
| `error.tsx` above a leaf | Unexpected failure and local recovery | Failed request does not blank the whole shell |

- [ ] Verify the slot and interception conventions against the actual segment tree; slot folders do not count as URL segments.
- [ ] Choose a tag key and freshness policy by data owner. Never use one invalidation tag as proof of tenant separation.
- [ ] Check the production asset, status and redirect at hard-load URLs. Use authorization tests that call mutations directly.

Sources: [Next.js Cache Components](https://nextjs.org/docs/app/getting-started/cache-components), [Intercepting Routes](https://nextjs.org/docs/app/api-reference/file-conventions/intercepting-routes), [Next.js issue on interception with Cache Components](https://github.com/vercel/next.js/issues/86444).
