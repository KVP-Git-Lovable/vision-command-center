# Phase 1 relay verification — 10 December 2026

## Verdict
Connection endurance and stopped-camera display passed. The full Phase 1 verification is not yet a clean pass: a healthy static-scene camera intermittently appears Delayed, actual automotive plant recordings were unavailable, and the on-site test remains pending.

## Setup
- Isolated workspace: Relay One-Hour Test.
- Ten industrial stock clips from Mixkit standing in for cameras, not recordings supplied by the automotive customer. Camera labels are test labels and do not establish the subjects or zones in the footage.
- One-hour measurement window: 02:09:33–03:09:33 UTC.
- Local relay and development server, not the published deployment or plant network.
- Five-second sampling with scene-change skipping and a 60-second static-scene heartbeat.
- No detections assigned: every accepted frame was recorded as unconfigured. This is a connection/health test, not an AI detection test.

## One-hour results
Database counts for the exact measurement window agree with relay completion counts.

| Camera label | Accepted/stored checks | Largest completion gap (seconds) |
| --- | ---: | ---: |
| Assembly Line 1 | 162 | 60.93 |
| Battery Assembly | 649 | 21.54 |
| Dispatch Dock | 701 | 16.27 |
| Emergency Exit A | 719 | 9.22 |
| Emergency Exit B | 719 | 10.88 |
| Forklift Lane A | 709 | 16.08 |
| Paint Shop | 718 | 15.54 |
| Press Shop | 719 | 10.56 |
| Robot Cell A | 718 | 11.38 |
| Weld Shop | 719 | 11.47 |

- Total: 6,533 accepted and stored checks across all ten cameras.
- Ten source starts; no source restart, ingest-error or ffmpeg-error events during the one-hour window.
- Reported server processing latency: mean approximately 1.50 seconds, maximum 7.04 seconds. This excludes detection and is not an end-to-end incident notice measurement.
- Recorded AI cost: zero; no incidents created.
- All ten cameras showed Online in the initial signed-in browser check. Continuous all-ten-Online display throughout the hour was not established.
- Lower frame count for Assembly Line 1 is consistent with scene-change skipping; completion counts alone do not measure 95% of planned checks or the 15-second incident target.

## Stopped-camera check
Weld Shop's clip was stopped at 03:09:33 UTC; its final stored frame was at 03:09:33.215 UTC. The signed-in Sites & Cameras check at the ten-minute boundary confirmed its Offline label and Last frame 10m ago.

The original relay ended shortly after the hour, so the remaining nine sources were restarted for this follow-up. This was not a single uninterrupted 70-minute run. Eight other cameras showed Online and Assembly Line 1 showed Delayed in the browser snapshot; the assertion that all remaining nine were Online failed.

The current health rule marks a five-second camera Delayed after 30 seconds, but the relay deliberately allows a 60-second static-scene heartbeat. Consequently a healthy static camera can display Delayed between heartbeats. This must be reconciled and retested before a clean Phase 1 pass.

The persisted Weld Shop status still read Online in the subsequent database query, while the screen derived Offline from the last-frame timestamp. The unattended scheduled health update was therefore not verified by this test.

## Still unverified
- Actual automotive footage, real camera/recorder connections and the plant network.
- AI detection accuracy, 2-of-3 confirmation, 15-second incident notice and email delivery.
- Published deployment and unattended scheduled health updates.
- Full Phase 1 pass after heartbeat/status reconciliation.

Relay processes used for the test were stopped after verification. No customer data was changed.