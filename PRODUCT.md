# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: static HTML, CSS and JavaScript modules with no external dependencies, because the hackathon brief requires a fresh deployable static site and local first-party JSON.

## Users

Inferred from the implementation brief: a student hackathon judge or evaluator who needs to verify a working Arctic field-station resilience console quickly, plus a student operator persona monitoring power, weather, supplies and expedition notes during uncertain connectivity.

## Product Purpose

Inferred from the implementation brief: demonstrate a complete Arcticathon submission that turns seven deterministic days of Arctic station telemetry into an operable resilience console. Success means every explicit technical requirement is visible, testable and verified in the browser.

## Positioning

The console uses a bundled first-party JSON endpoint instead of a remote service, so the whole demonstration remains deterministic, offline-friendly and reproducible while still exercising the browser fetch API.

## Operating Context

Static local hosting, headless browser verification, hash-based routing and seven fixed expedition days from 2027-01-24 through 2027-01-30. The project is local only in this preparation bundle and must not be pushed or published by this implementation lane.

## Capabilities and Constraints

Confirmed requirements: three linked pages, a nested day route, at least five reusable components, Shell children, StatusCard props, SensorList nested in StatusCard, Nav, SupplyTable, DaySlider, PowerGauge, a browser fetch of `./data/station.json`, deterministic time travel, an interactive supply reorder and rationing simulator, an in-page self-test panel, high-contrast polar visual craft, keyboard focus visibility and reduced-motion support.

No external API keys, accounts, frameworks, fonts, images or runtime packages. All visible telemetry is synthetic demonstration data and must be labeled as such.

## Evidence on Hand

The implementation brief and `../93_nov25_new_hackathons_high_ev.md` lines describing the Arcticathon requirements. No real station feed, no judge feedback and no deployment URL exist in this lane.

## Product Principles

1. Every requirement must be provable from the running page, not only claimed in documentation.
2. Deterministic local data is more trustworthy for the demo than a fragile external service.
3. Power, weather, supplies and the expedition log must reinforce the Arctic theme in operational detail.
4. The interface is an Operate surface first, so familiar controls and scanability outrank decoration.

## Accessibility & Inclusion

WCAG AA contrast is required, with visible keyboard focus, semantic controls and reduced-motion support.
