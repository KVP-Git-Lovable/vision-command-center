# Vision Command Center

Build Phase 1 (the MVP) of the attached plan "Quickapp Vision: AI CCTV Intelligence Plan" (plan.md): an AI CCTV video intelligence and incident management app similar to Staqu JARVIS, with the UI and UX similar to our Quickapp project in Lovable (project id 1753d209-8512-4e2f-9260-ab1bbb68d700, live at fieldsales.quickapp.ai). The user's words: "I want to build an app like Jarvis AI CCTV intelligence. Keep the UI and UX similar to Quickapp project which we have in Lovable." and "Instead of setting up a detection rule, can we have a detection framework so that any customer can define that based on their industry and their priority?"

## Locked

**Look: match Quickapp.** Copy the design tokens from the Quickapp project's src/index.css (read it from project 1753d209-8512-4e2f-9260-ab1bbb68d700) so the look is identical:
- Primary KVP navy hsl(220 39% 11%), primary-light hsl(220 25% 25%); accent gold hsl(35 65% 55%), bronze hsl(30 45% 65%); success hsl(142 76% 36%); warning = gold; destructive hsl(0 84% 60%); border hsl(220 13% 91%); muted-foreground hsl(215 16% 47%).
- Gradients --gradient-primary (navy to gold), --gradient-hero, --gradient-subtle (white to hsl(210 40% 98%)); shadows --shadow-card, --shadow-button, --shadow-hero; radius 0.75rem.
- Font Inter with font-feature-settings 'cv02','cv03','cv04','cv11'; semibold headings, letter-spacing -0.025em.
- Quickapp's full dark mode tokens (navy background, gold primary). Dark mode is the default for Command Center and Video Wall (control room use).
- Quickapp patterns: top Navbar, content on bg-gradient-subtle, data-dense KPI cards, status pills, slide-over detail drawers, notification bell, PWA install with safe-area handling. The Copilot module look (near-black to graphite "copilot-chrome" gradient panel with translucent cards, and the cream-to-soft-yellow "copilot-ticker" insight ticker with blue labels and brown metrics) is reused as "Vision Copilot" and a live insight ticker (e.g. "Gate B: 3 PPE alerts in last hour").
- Desktop-first for operators/admins (1280px+); the incident feed and incident detail also work as a mobile PWA for site managers.

**Detection framework, not hand-written rules** (the user's request above). Customers build detections from shared building blocks:
- Industry packs (Manufacturing, Retail, Education, Healthcare, Logistics) with starter goals and detection templates.
- Priority profile: customer ranks goals (safety, security, operations, compliance, customer experience).
- Detection primitives (what to see: person, vehicle, PPE item, fire/smoke, object left behind, crowd/queue, change vs baseline) + context conditions (zone, schedule, minimum duration, count threshold, 2-of-3 frame confirmation).
- Detection builder: form or plain language; AI turns plain language into the structured detection and shows it back for confirmation.
- Prompt compiler: the app generates the vision prompt and JSON schema from the structured detection. Customers never edit raw prompts.
- Risk scoring: severity = impact × confidence × customer priority weight. Priority also sets how often each camera is checked (camera budget) and escalation speed.
- Calibration: per-detection mode shadow | live; thresholds (≥0.80 live alert, 0.60–0.79 logged quietly); baseline reference frame per camera sent alongside the live frame; false-positive reason tags (lighting/glare, normal activity, wrong zone, misclassified).
- Onboarding: pick industry → rank goals → accept/tweak suggested detections → shadow → live.

**Phase 1 screens** (plan section 4):
1. Command Center: KPI row (cameras online/total, unreviewed today, critical, median time-to-review, footfall), live triage feed (~65%) with snapshot, camera/site badge, severity pill, AI summary, Verify / False positive / Escalate; incidents-by-hour and severity chart (~35%); insight ticker on top.
2. Live Video Wall + Test Console: 1×1 / 2×2 / 3×3 grid with status dots and detection badges; Test Console to use the browser webcam or upload a sample CCTV video/image, "Analyze now", auto-analyze every N seconds, raw JSON viewer.
3. Incidents: filterable table (site, camera, detection, severity, status, date) + Vision Copilot natural-language search; slide-over drawer with snapshot, baseline side by side, AI reasoning, JSON, reviewer notes, false-positive reason, audit trail.
4. Detection Studio: the framework above (industry packs, priority profile, builder, shadow/live, thresholds).
5. Sites & Cameras: CRUD, sampling interval, baseline capture, zone notes.

**Pipeline:** analyze-frame server function: load camera + active detections + baseline → vision model → strict JSON (incident_detected, matched_detection, severity, people_count, confidence, reasoning written before the verdict, summary, recommended_action) → 2-of-3 confirmation → thresholds → save snapshot to private storage + insert incident → realtime push to UI (toast + badge). Also accept frames from an external edge agent via an x-ingest-secret header (the full edge gateway is Phase 2).

**Data model** (plan section 7, adapted to the framework): organizations, sites, cameras (no camera credentials or LAN URLs stored in the cloud), industry packs, detection primitives, detections, camera_detections, priority profiles, frame_checks, incidents, incident_reviews, golden_frames, alert_policies, edge_gateways, profiles, user_roles in a separate table (admin, safety_lead, operator, site_manager), audit_log; row-level security by organization and site. Private snapshot/baseline buckets with signed URLs.

**Alerts in Phase 1:** in-app realtime alerts and email via Resend (already connected in this workspace). WhatsApp/SMS via Twilio is Phase 2.

**Out of Phase 1** (per the plan): face recognition (privacy, India DPDP Act), RTSP edge gateway, live video relay, Twilio alerts, reports export.

## Open
- AI provider: plan recommends starting on Lovable AI's built-in vision models (no key) behind a model adapter so Claude (with the user's own Anthropic key) can be swapped in later. The user hasn't settled this; build the adapter and default to Lovable AI.
- Pilot industry and first detections are undecided: seed realistic demo data across a couple of industry packs (sites, 4 cameras, detections, ~8 historical incidents with placeholder snapshots) so the app works on first load.
- Architecture, states (empty, loading, model error, camera offline), accessibility, mobile layouts, auth flows, cost-per-check logging in frame_checks.

Build a real working app, not a clickable prototype. The attached plan.md is the full reference; Phase 1 is the scope. Before building, walk through each flow as its user would (operator triaging, safety lead creating a detection, admin adding a camera and testing it with a webcam) and design what's needed for it to work end to end, including waiting on the AI and finding nothing yet. Keep it focused; add nothing those users would never meet.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/357c62fa-dba8-4cd5-9a5d-18a6560d3132).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
