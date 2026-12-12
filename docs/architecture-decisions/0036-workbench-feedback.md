# 0036 · Keep visual and sound effects optional

**Adopted in the local workbench · 12 December 2026**

## Problem

Chat must stay usable during browser graphics failures, tab switches and device preference changes. Frequent model tokens, run events and tool approvals have different meanings. Playing a sound for every update would be noisy and could suggest a tool succeeded.

## Decision

Use shared CSS for controls, contrast, focus and motion. React mounts a separate WebGL 2 module on the active Chat welcome screen. The canvas uses a procedural mesh with depth testing. A local image covers module loading, unavailable graphics and context loss. The render loop stops on intersection loss or tab hiding and releases graphics resources on unmount.

An explicit user gesture opens a Web Audio context. Brief synthesized tones acknowledge trusted button and summary clicks. Audio starts muted after a reload. Only the motion preference is persisted, with the operating system's reduced-motion setting taking precedence. Effects have no authority over approvals, retries, tool selection or run status.

## Alternatives and consequences

A prerecorded video would add a media payload and could not respond to pointer position. A scene framework would simplify future asset work, at the cost of more startup or lazy code for one object. The chosen shader requires browser testing and graphics maintenance. Devices without WebGL retain the static visual. The scene caps drawing dimensions at 960 by 620 and requests at most about 30 draws per second.

## Verification

The production build enforces a lazy 3 KiB gzip limit for the scene. Edge tests cover sound consent, manual and system motion settings, missing graphics, keyboard focus, draft retention and responsive layout. Hardware-specific power and performance remain unmeasured.
