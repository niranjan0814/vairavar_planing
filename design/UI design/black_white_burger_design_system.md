---
name: "Black & White Burger — Design System"
description: "Mobile-first staff scheduling and time clock design system for Black & White Burger in France, built around high-contrast monochrome surfaces, warm amber primary actions, and generous touch targets."
---

## Overview

Black & White Burger is a fast-paced French burger restaurant whose staff scheduling and time clock web app prioritizes speed, clarity, and effortless one-handed use on mobile devices. The aesthetic is **Clean & High-Contrast Modern**: crisp white and light grey (`#F5F5F5`) surfaces paired with deep black (`#111111`) typography and brand anchors, punctuated by high-visibility amber (`#F59E0B`) primary action buttons with black text. Every interactive control uses generous touch targets (minimum `48px`–`56px` height) so kitchen and counter staff can clock in, check shifts, or log in quickly between services.

## Colors

The palette preserves the exact brand and functional colors:

- **Primary (Amber `#F59E0B`):** Reserved for primary calls to action (`Se connecter`, clock-in/out actions) with `#111111` black text for unmistakable visibility and >= 4.5:1 contrast.
- **Secondary (Black `#111111`):** Brand anchor, logo mark, high-contrast headers, and secondary solid actions with `#FFFFFF` text.
- **Surfaces (`#FFFFFF` & `#F5F5F5`):** Clean white page and card backgrounds paired with light grey (`#F5F5F5`) input fills and subtle container surfaces.
- **Status (`#15803D` & `#DC2626`):** Functional green (`#15803D`) exclusively for success states and active clock-ins; functional red (`#DC2626`) exclusively for validation errors and alerts.

```yaml
colors:
  primary: "#F59E0B"
  on-primary: "#111111"
  primary-hover: "#EE9800"
  primary-container: "#FFEEDE"
  on-primary-container: "#472A00"
  secondary: "#111111"
  on-secondary: "#FFFFFF"
  surface: "#FFFFFF"
  on-surface: "#111111"
  surface-container: "#F5F5F5"
  on-surface-container: "#111111"
  surface-container-high: "#E5E2E1"
  on-surface-variant: "#484646"
  outline: "#797676"
  outline-variant: "#E0E3E3"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#C5FFCA"
  on-success-container: "#003916"
  error: "#DC2626"
  on-error: "#FFFFFF"
  error-container: "#FFEDEA"
  on-error-container: "#690005"
```

## Typography

**Inter** is used across all typographic roles for maximum legibility on mobile screens, clear numeric alignment (`tabular-nums` for shift times and hours), and strong weight contrast between headings, labels, and body copy.

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
```

## Layout & Spacing

The layout uses a **Mobile-First Fluid Single-Column Grid** (`390px` target viewport, centered up to `440px` on wider screens) built on an `8px` spacing scale with a `4px` half-step. Touch targets (buttons, inputs, interactive rows) maintain a minimum `48px`–`56px` height with generous `16px`–`24px` vertical breathing room between form groups.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 20px
```

## Elevation & Depth

Hierarchy relies on **tonal surface separation and crisp 1px low-contrast borders** (`outline-variant: #E0E3E3`) rather than heavy drop shadows. Primary surfaces sit on `#FFFFFF`, inputs and secondary blocks sit on `#F5F5F5` (`surface-container`), and focused or active states use a crisp `#111111` ring.

## Shapes

Corners are modern and approachable without feeling overly playful: `12px` (`md`) for buttons and input fields, `16px` (`lg`) for cards and modals, and `full` (`9999px`) for status badges and pills.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are immediate and tactile. Button presses and focus rings respond within `120ms`, while status banners or panels enter smoothly in `200ms`. Only `transform`, `opacity`, and color properties are animated.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Language:** All UI text, labels, placeholders, and feedback messages are in natural, idiomatic **French**.
- **Tone:** Direct, clear, and respectful—concise operational language suited for restaurant staff (e.g., `"Se connecter"`, `"Mot de passe oublié ?"`).
- **Capitalisation:** Sentence case for headings, labels, and buttons.
- **Formatting:** 24-hour time format (`09:30`, `14:00`) and French date conventions (`lun. 24 déc.`) for all scheduling and time-clock screens.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
