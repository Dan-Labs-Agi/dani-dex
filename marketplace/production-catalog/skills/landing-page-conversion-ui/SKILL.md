---
name: landing-page-conversion-ui
description: Build or audit a SaaS or product landing page when visitors need clearer value, product proof, pricing, or a faster path to trial, purchase, or demo.
---

# Landing page conversion UI

## Workflow

1. Define the audience, acquisition intent, one conversion event, and one claim the product can prove. Write the hero from the user's outcome, who it is for, and what clicking does. Put the main CTA and useful product proof in the first screen when possible.
2. Show a real product result. Use an accessible static asset with an optional interactive demonstration so the proof works before JavaScript. State what is live, sampled, or staged. Place verified, permissioned social proof near the objection it answers. Never invent logos, quotes, urgency, or usage numbers.
3. Lay out the mobile reading order first. Repeat the primary action at decision points, not every section. Give pricing the same units and billing assumptions across tiers. Show renewal terms, limits, and exclusions before purchase. Make a feature matrix navigable by keyboard and readable without horizontal page scroll; use table headers when relationships are tabular.
4. Serve useful HTML immediately. Set a sub-second first contentful paint target under a stated test profile. Keep the hero fast: size responsive images, prioritize only the likely LCP image, reserve space, use system or subset fonts, and defer proof widgets and noncritical tags. Never hide content behind hydration or entrance animations.
5. Provide a unique title and description, canonical URL, Open Graph image and text, and truthful JSON-LD for the page's content. Treat rich results as eligibility, not a guarantee. Keep staging pages excluded from indexing and verify production renders the intended metadata.
6. Measure the primary CTA and confirmed conversion separately. Deduplicate confirmed events and respect consent. Define a guardrail such as error rate or page speed before testing a design change. Report observed results without attributing a win before the evidence supports it.

## Verification

- [ ] Check narrow and wide screens, slow network, no JavaScript, keyboard, and zoom. Verify the product proof and main action are available in the expected fallback.
- [ ] Compare cold-load FCP against the sub-second target for the defined profile, plus LCP, CLS, and initial bytes. Record misses instead of claiming the target from one favorable run.
- [ ] Inspect production HTML and social previews. Verify metadata, live CTA destination, event deduplication, and price and proof accuracy.

See [conversion and metadata checklist](references/conversion-and-metadata-checklist.md) for concrete page and budget patterns.
