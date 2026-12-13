---
name: "Funnel Analysis"
description: "Find where eligible entrants stop progressing in an ordered funnel and separate tracking gaps from candidate bottlenecks."
---

# Funnel Analysis

## When to use

Use for a path with named milestones, such as trial start to setup to first useful action. This measures observed progression; it does not establish what caused a drop.

## Inputs

- Authorized events or an export with entity key, timestamp, event ID, event properties, and capture limits.
- Entry rule, step order, allowed intervening events, conversion window, and unit (person, account, session, or attempt).

## Steps

1. Define who enters, when, and whether a repeat entry starts a new attempt. For an object-level path, bind later events to the same cart or project if that is part of the question.
2. Deduplicate events by stable ID. Use event time and a reliable tie order; flag unresolved ties that affect conversion. For a closed ordered funnel, match later eligible events in sequence within the window from entry.
3. Include only entry units with complete follow-up in comparable rates. Attribute each segment consistently at entry unless a step-specific property is part of the contract.
4. Show entry, reached, lost, step-to-step rate, whole-funnel rate, and time between matched steps for converters. Rank losses by affected volume as well as rate. Do not describe converter time as time for everyone.
5. Trace examples of a converter, a drop, a repeat attempt, and an out-of-order path. Compare known platform or release changes and inspect event coverage before calling the biggest drop friction.

## Checks

In a closed ordered funnel, reached counts cannot increase. A checkout recorded before its matching cart event does not qualify. Show how your repeat-entry rule affects the count.

## Output

Return the funnel contract, table with denominators and windows, top two candidate bottlenecks, and the smallest evidence check for each.

## Approvals and stop conditions

Do not change tracking or trigger workflow messages. If ordered identity or the conversion window cannot be reconstructed, label counts as partial or unordered.

## Research

Amplitude, How Amplitude computes funnels, for counting and segmentation choices.
