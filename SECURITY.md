# Security policy

## Reporting a vulnerability

Use the private GitHub Security Advisory form at [Report a vulnerability](https://github.com/draarivpatel-ui/arctic-station-console/security/advisories/new). Do not open a public issue, pull request or discussion with exploit details.

Never include a live secret, token, cookie, private key, victim hostname or proprietary payload in a report. Use synthetic values and redacted transcripts.

## Supported versions

| Version | Status |
| --- | --- |
| latest `main` | Supported |

Security fixes are applied to the latest state of the default branch.

## Scope

This policy covers the static Arctic Station Console browser application, including deterministic station telemetry, route handling, supply simulation, power calculations, local rendering and the bundled JSON data endpoint.

In scope:

- A cross-site scripting or HTML injection path through station data, supply names, expedition log content, route fragments or rendered calculations.
- A validation or serialization flaw that bypasses deterministic telemetry constraints, corrupts another expedition day, or executes attacker-controlled code.
- A supply reorder, rationing or reserve calculation flaw that misrepresents a safety-critical power or food boundary beyond the documented rounding model.
- A fetch or static asset flaw that sends local session data to an external origin or loads attacker-controlled application code.

Out of scope:

- Browser vulnerabilities, operating system compromise or physical access to the machine.
- Damage caused by modified copies of the static application that do not come from this repository.
- Behavior caused solely by a user typing or pasting content into their own local browser session, unless it crosses a documented application boundary.

## Coordinated disclosure

- Acknowledgment: within 3 business days.
- Initial triage: within 14 calendar days.
- Fix or mitigation target: within 90 calendar days for confirmed reports.
- Coordinated public disclosure: up to 90 days by default, adjusted by mutual agreement when exploitation or user risk requires a different date.
