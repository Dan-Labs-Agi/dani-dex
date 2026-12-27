/**
 * Dani is free during the pilot.
 *
 * While this is true, no price, plan, seat count or checkout is shown anywhere in the app.
 * The payment plumbing (plans, prices, Stripe lookups) stays in place so that billing can come
 * back by flipping this switch. See packages/contracts/src/billing.ts.
 */
export const PILOT_IS_FREE: boolean = true;
