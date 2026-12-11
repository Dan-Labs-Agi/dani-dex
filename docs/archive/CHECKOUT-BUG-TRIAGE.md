# Checkout Button Bug Triage

**Reported:** Customer says checkout button does nothing on mobile Safari after the 1.2 update.

**Status:** Confirmed — button has `type="button"` instead of `type="submit"`.

## Root Cause

In `scripts/e2e/browser/browser-card-electron.ts:73`, the checkout submit button is:

```html
<button type="button">Pay</button>
```

`type="button"` does **not** submit the form. On mobile Safari, tapping this button appears functional but sends no form data, which is why the checkout fails silently.

## Why It Broke in 1.2

The button type was likely changed from `submit` to `button` in a recent update to prevent accidental submission, but this broke the actual checkout flow on mobile devices.

## Fix

Change line 73 from:
```html
<button type="button">Pay</button>
```
to:
```html
<button type="submit">Pay</button>
```

## Proposed Failing Test

Add a test that verifies the checkout button has `type="submit"`:

```javascript
test('checkout button has type=submit so it submits the form', async () => {
  await host.open('https://checkout.openbot.test/checkout');
  const button = await page.$('button');
  const type = await page.evaluate((btn) => btn.getAttribute('type'), button);
  assert.equal(type, 'submit', 
    'Checkout button must have type="submit" to submit the form');
});
```

After the fix runs this test — it should pass, confirming the button now properly submits the checkout form on both desktop and mobile Safari.