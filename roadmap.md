# Goal: pilot-ready for one automotive company with 10 real cameras

## Done when
- [ ] All 10 cameras run automatically for 7 consecutive days with no app open, completing at least 95% of planned checks per camera.
- [ ] AI checks are paced within the $10/day total budget; the earlier 15-second notice target is waived in favor of slower checks. After confirmation, email reaches the right person within 2 minutes, with on-time escalation for unreviewed critical incidents.
- [ ] A camera that stops sending pictures is flagged within 10 minutes.
- [ ] The safety lead receives an automatic daily report and can export incidents for any date range.
- [ ] For each live detection, reviewers mark no more than 1 in 5 alerts as false alarms over the final week.
- [ ] Daily running cost is shown in the app and remains within the agreed budget.
- [ ] The customer's team uses its own workspace, sees only its own data, and has no sample data.
- [ ] The Pilot readiness scorecard derives all seven checks from real data.

## Phases
- [x] Phase 0 — Record the automotive pilot goal, done-when checks and phased roadmap.
- [ ] Phase 1 — Automotive pack, on-site Vision Relay, site-level keys with rotate/revoke, 10-camera setup, remote configuration and camera health are built. The one-hour connection-only run completed on 10 industrial stock clips with 6,533 accepted/stored checks and no in-window relay errors; stopped-camera Offline display verified at ten minutes. Still open: correct the 30-second Delayed threshold versus 60-second static-scene heartbeat, repeat with actual automotive recordings, and verify on site with real cameras. See phase-1-relay-test.md for results and limitations.
- [ ] Phase 2 — Built: $10/day hard AI budget with even per-camera pacing, quick first look before full analysis, confirmation of suspected incidents ahead of the pace, daily usage and spend per camera, failed-check counts, AI spend panel on Command Center, 75-second Delayed rule, unattended escalation/offline checks. Still open: the user's answer on budget versus the 15-second notice target (at ~$0.07 per full check, $10 pays for roughly one 2-cent first look per camera every 30 minutes; the suspicious-picture full analysis and incident confirmation paths were not exercised live); confirm what one AI credit costs in dollars (spend is counted from tokens as gateway credits, shown as $); the 24-hour unattended 10-camera run (costs up to the daily budget, hold until the user agrees).
- [ ] Phase 3 — Verify email-only incident, escalation and offline alerts with recipient rules, ongoing-incident dedupe, test alerts and delivery outcomes. Blocked on the customer's sender domain and recipient addresses.
- [ ] Phase 4 — Add Reports, daily and weekly email summaries, spreadsheet export and printable summaries; reconcile totals with stored incidents.
- [ ] Phase 5 — Configure real zones/baselines, run one quiet week and one live week, build known-answer regression checks and go-live gates, prepare the customer workspace and team, review security, publish and verify the readiness scorecard for the final 7 days.

## Product decisions
- Pilot scope: missing helmet or vest; restricted-area entry; fire or smoke; blocked exit or left object.
- Budget decision confirmed 11 Dec: keep $10/day across all 10 cameras and accept slower AI checks instead of the earlier 15-second notice target; the check interval is not guaranteed. Alert channel: email only. Pilot duration: 2 weeks.
- AI budget: $10 per day for all 10 cameras together, hard daily stop.
- Chosen targets: 95% completed checks, 10-minute offline flag, false-alarm bar 1 in 5, daily email plus spreadsheet export.

## Completed MVP foundation
- [x] Quickapp design, five screens, mobile incident review and installable PWA.
- [x] Organization/site-scoped accounts, profiles, separate roles, private storage and seeded industry/demo data.
- [x] Detection framework, priorities, prompt compiler, shadow/live calibration and camera assignment.
- [x] Webcam/image/video analysis, baseline, temporal confirmation, risk scoring and cost logging.
- [x] Incident review, Copilot filters, audit trail and realtime in-app alerts.
- [x] Real AI checks, no-incident path, saved review, mobile and ingest verification; 13 passing tests.
