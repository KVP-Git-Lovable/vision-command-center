# Goal: pilot-ready for one automotive company with 10 real cameras

## Done when

All of these hold on the customer's own workspace, with their real cameras:

1. All 10 cameras are checked automatically for 7 days in a row with nobody keeping the app open, and each camera completes at least 95% of its planned checks.
2. A visible problem is confirmed and shown in Command Center within about 15 seconds; a confirmed incident reaches the right person by email within 2 minutes, and an unreviewed critical incident is escalated to the next person on time.
3. A camera that stops sending pictures is flagged within 10 minutes.
4. The safety lead receives a daily report without asking for it, and can export incidents for any date range.
5. For each live detection, at most 1 in 5 alerts is marked a false alarm by reviewers over the final week.
6. Running cost per day is shown in the app and stays inside the agreed budget.
7. The customer's team signs in to their own workspace and sees only their own sites, cameras and incidents, with no sample data.

A "Pilot readiness" scorecard in the app will show each of these seven checks as pass or fail from real data, so "done" is read off the screen rather than judged.

## Where the app stands today (checked)

- Cameras are only analysed while someone has the Test Console open in a browser, or when an outside program posts a picture to the app. No program exists yet that reads a real CCTV camera.
- Each access key for outside pictures is tied to one camera, so 10 cameras would mean 10 keys.
- Late-review escalation only runs while an operator has the app open.
- Email alerts are built but switched off: two alert rules exist, none enabled, no sender address set.
- Every checked picture is stored, including ones with nothing in them.
- The five real checks run so far averaged about 4.6 seconds and an estimated 8 US cents each. That estimate is rough, but at that rate 10 cameras checked once a minute all day would cost over 1,000 dollars a day, so cost control is part of this goal, not an extra.
- The table for saved "known answer" test pictures exists and is empty.
- No reports screen or export exists.

## Phases

Each phase ends with a check that must pass before the next starts.

### Phase 0 — Record the goal
- Put the goal and the done-when list at the top of the roadmap, with the phases below as its open tasks.
- Verify: roadmap shows the goal, the seven checks and the phase list.

### Phase 1 — Set up for an automotive plant and connect the real cameras
- An Automotive industry pack in Detection Studio (today's packs are Manufacturing, Retail, Education, Healthcare and Logistics): starter goals and ready-made detections for the four pilot use cases — missing helmet or vest on the line; entry into a restricted robot cell, press area or vehicle lane; fire or smoke in paint, weld and battery areas; and a blocked exit or left object. The customer's workspace starts from this pack, with only these four detections enabled for the pilot.
- A small on-site program ("Vision Relay") the customer runs on one always-on computer at the plant. It reads pictures from the cameras or recorder on the local network and sends one picture per camera at the agreed pace. Camera passwords and addresses stay in a file on that computer and never reach the cloud.
- One access key per site covering all its cameras, with rotate and revoke.
- A "Connect cameras" guide in Sites & Cameras: add 10 cameras in one go, download the relay with its settings file, and watch each camera turn green as its first picture arrives.
- The relay fetches each camera's pace and monitoring hours from the app, so changes in the app take effect without touching the factory computer.
- Camera health: online, delayed or offline from the time of the last picture; relay last-seen time; reason shown when a picture is rejected.
- Verify: run the relay against 10 recorded automotive plant clips standing in for cameras for one hour; all 10 show online, checks appear for each, and stopping one clip turns that camera offline within 10 minutes. Then repeat on site with the real cameras.

### Phase 2 — Run round the clock at a sensible cost
- Pilot cameras capture every 5 seconds during monitoring hours. The relay skips full analysis where nothing has changed, and still sends one at a fixed slow pace so fire, smoke, blocked exits and left objects are not missed.
- Monitoring hours per camera, and a daily check limit per camera with a warning before it is reached.
- A quick low-cost first look at each captured picture, with the full analysis only when something may be wrong. The 5-second capture cadence and required 2-of-3 confirmation are designed and measured together to meet the 15-second notice target. Accuracy of this two-step check is measured in Phase 5 before it is trusted for live alerts.
- Smaller pictures sent to the AI, and real cost recorded per check instead of an estimate.
- Keep only incident pictures and the latest picture per camera; clear the rest daily.
- Late-review escalation and offline-camera checks move to the server so they work with the app closed. Escalation is checked whenever a picture arrives; a background check every 5 minutes (288 runs a day) covers the case where the whole site goes silent.
- One automatic retry when the AI fails, and a visible count of failed checks per camera.
- A cost panel on Command Center: checks and spend today, per camera, against the budget.
- Verify: a 24-hour unattended run with the 10 recorded clips; 95% of planned checks complete, a staged incident is confirmed and visible in Command Center within about 15 seconds, spend matches the panel, and an escalation fires with no browser open.

### Phase 3 — Alerts people actually receive
- Switch on email alerts from a verified sender, with the snapshot, camera, what was seen, the recommended action and a link straight to the incident on a phone.
- Who gets what: by severity, by site and by shift, with a second person if nobody reviews in time.
- No repeats: one alert per ongoing situation per camera, with a reminder only if it continues.
- Camera-offline and relay-offline alerts to the administrator.
- A "Send test alert" button and a delivery log showing sent, failed and why.
- Verify: a staged incident produces an email in a real inbox within 2 minutes, a second identical frame produces no second email, an unreviewed critical incident reaches the second person, and a failed send appears in the log.

### Phase 4 — Reporting
- A Reports screen: incidents by detection, camera, shift and day; time to review; false alarm share per detection; camera uptime; checks and cost.
- A daily summary email to the safety lead at a time they choose, and a weekly roll-up.
- Export incidents to a spreadsheet file for any date range, and a printable summary.
- Verify: figures on the Reports screen match a direct count of the stored incidents for the same dates; the daily email arrives; the export opens with the right rows.

### Phase 5 — Pilot tuning and testing
- A zone and reference picture for each of the 10 cameras, set from real pictures.
- Quiet week: the pilot detections run without alerting anyone while reviewers mark what was right or wrong.
- Known-answer test set: reviewers save marked pictures; every change to a detection is re-run against them and shows hits, misses and false alarms before it goes live.
- A go-live checklist per detection: enough reviewed examples, false alarms under the bar, then switch to live.
- The customer's own workspace without sample data, team invites by role, and a short first-day guide for operators.
- A security review of who can see what, then publish.
- The Pilot readiness scorecard, checked daily through the pilot period.
- Verify: all seven done-when checks pass on the scorecard for the final 7 days.

## Product decisions

Answered on 10 Dec 2026:
- Alerts outside the app: email only; no WhatsApp or SMS in the pilot.
- A problem on camera must be noticed within about 15 seconds.
- Pilot detections: missing helmet or vest; entry into a restricted area (including robot cells and vehicle lanes); fire or smoke; and a blocked exit or left object.
- Pilot length: 2 weeks (one quiet week, one live week).

Decided without asking: false alarm bar of 1 in 5, 95% completed checks, 10-minute offline flag, daily report by email plus spreadsheet export.

Still needed from you before Phase 3 can be verified: the sender address alerts should come from and who should receive them.

## Technical details

- Relay: a single cross-platform program (Node script plus ffmpeg, also packaged as a container) with a local settings file holding camera stream addresses; posts JPEGs to the existing `/api/public/ingest` route with the `x-ingest-secret` header; new `/api/public/relay-config` route returns camera ids, intervals and hours for the key's site.
- Ingest: keep one `edge_gateways` row per site and reuse the existing `cameras.gateway_id` binding for many cameras; replace per-camera key creation in `createIngestCredential`; add rotate.
- Schema (additive): camera monitoring hours and daily cap; `alert_deliveries`; escalation contacts on `alert_policies`; report schedule on the organization; pilot targets. No drops or renames.
- Two-step analysis stays behind `VisionAdapter` in `model.server.ts`; cost taken from gateway usage rather than the fixed per-token figures now in the code.
- Snapshot upload in `analysis.server.ts` moves to incident and latest-frame only; a daily cleanup job removes older non-incident files.
- Escalation: call `vision_escalate_due` from the ingest path; one 5-minute scheduled route for silent-site and offline checks, and one daily route for reports and cleanup, both under `/api/public/` with the cron secret check.
- Alert dedupe replaces the current fixed 60-second window with an open-situation key per camera and detection.
- Tests added per rule: offline timing, dedupe, escalation timing, daily cap, report totals, scorecard checks.
