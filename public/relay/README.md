# Quickapp Vision Relay

Runs on one always-on computer at the plant. Camera stream addresses and passwords are read only from the local settings file and are never requested or stored by the cloud app.

## Requirements
- Node.js 22 or newer
- ffmpeg available on PATH
- Network access to the plant cameras/recorder and to the Quickapp Vision site

## Run
1. In Sites & Cameras, choose **Connect 10 cameras** and download `vision-relay.mjs` plus the generated JSON settings file.
2. On the plant computer, edit each camera's empty `source` value in the JSON file. Use a local RTSP address, recorder address, or a recorded video path for testing. Do not upload this edited file to the app.
3. Run:

```sh
node vision-relay.mjs ./vision-relay.json
```

The relay gets camera sampling, monitoring hours and daily limits from the app every 60 seconds. It captures every 5 seconds by default, sends changed frames, and sends a heartbeat frame at least every 60 seconds. Static fire/smoke and left-object monitoring therefore continues even without motion.

For a local capture test without sending frames, set `"dryRun": true` in the settings file.

## Windows office PC (cameras already in a local MediaMTX)
1. Install Node.js 22 LTS (`winget install OpenJS.NodeJS.LTS`) and make sure `ffmpeg` runs in a new Command Prompt.
2. Open the **published** app (not the editor preview) and go to Sites & Cameras. Download **relay**, **Windows starter** and, after **Rotate key**, **Settings**. Put all three files in one folder, for example `C:\Users\<you>\Documents\KVP\vision-relay`.
3. In the settings file, set each camera's `source` to its local MediaMTX path, for example `rtsp://127.0.0.1:8554/cam1`.
   Optional: add `"max_width": 1600` to a camera to send larger pictures (default 960 px wide). Use it with the camera main stream when the AI must see small details such as where people are looking.
   Optional: add `"heartbeat_sec": 900` to a camera that should only be checked when something moves (for example a server room): a still scene is then re-checked every 15 minutes instead of every minute. Set the camera's sampling interval to 5 s in the app so movement is caught within seconds.
   Optional: add `"motion_region": [x, y, width, height]` (fractions of the picture, 0 to 1) to watch only one area, such as a door. Movement there sends a picture at once (at most one every 3 s, 8 a minute), and the app checks it straight away instead of pacing it; the daily budget still applies. `"motion_threshold"` (default 6) tunes how much change counts as movement.
4. Double-click `start-relay.cmd`. Lines with `frame_checked` mean pictures are reaching the AI checks.
5. To start it at sign-in: `schtasks /Create /TN "Vision Relay" /SC ONLOGON /TR "\"C:\path\to\start-relay.cmd\"" /F`.

## Face check (only allowed people in an area)
Use it for a room such as a server room where only some people may enter. Face matching runs on this computer; no picture goes to an outside face recognition service.
1. Put `face-check.mjs` and `package.json` (Sites & Cameras > Vision Relay > **Face check files**) in the relay folder next to `vision-relay.mjs`. `start-relay.cmd` runs `npm install` once (about 330 MB, pure JavaScript, no build tools); without the starter, run `npm install` in that folder yourself.
2. In the app, open the camera's **Configure** sheet and add a photo and name for each allowed person under **Allowed people (face check)**. A clear, front-facing photo works best; a still from this same camera works better than a phone selfie. Two or three photos per person (different angles) make matching more reliable.
3. Assign a rule of type **Unknown person (face check)** to the camera and switch it on.
4. Faces in CCTV pictures are small: add `"max_width": 1920` to this camera in the settings file and use the camera's main stream if the face is still under about 60 px. Each picture is searched in five overlapping parts, which takes 1 to 4 seconds on a normal office PC.

How it decides: when movement starts at the camera's `motion_region`, the relay watches every picture for up to 12 seconds (`face_wait_sec`) before sending anything. The first picture with a face, allowed or not, is sent at once; if no face shows up, the picture from the latest movement is sent. When someone is seen, the relay compares each face with the allowed photos. A recognised allowed person keeps the rule quiet for 3 minutes; a face clearly not on the list, or a person whose face cannot be confirmed, raises an incident whose summary says which. Relay log lines `face_check_ready` and `faces` show it working; `face_check_picture_small` means the camera picture is under 1280 px wide, so faces are too small to recognise: use the camera's main (HD) stream with `"max_width": 1920`. Optional per-camera tuning in the settings file: `"no_face_alert": false` (raise an incident only for a face that is clearly not allowed, never for "no face visible"; fewer false alarms, but someone who hides their face is not reported), `face_match_distance` (default 0.55, higher accepts more), `face_unknown_distance` (default 0.65), `face_min_px` (default 56, smallest face width called unknown) and `face_detect_score` (default 0.35, lower finds fainter side-on faces; only faces scoring 0.5 or more can be called unknown).

## Arrivals and exits (face log)
Records each time a known person passes a camera, such as the entrance, as an incident with the time and a picture. Recognition runs on this computer with the same files as the face check, and no AI model is called, so it costs nothing per picture.
1. Do steps 1 and 4 of the face check above (files, `npm install`, HD stream with `"max_width": 1920`).
2. In the app, open the entrance camera's **Configure** sheet and add photos of each person under **Known people**. Stills from this camera work best; add two or three per person.
3. Assign the rule **Arrivals and exits (face log)** to the camera and switch it on. The relay picks it up within a minute and prints `face_log_started`; `person_seen` and `pass_logged` lines show it working.
4. Each pass appears on the **Incidents** page as a low-severity, already resolved incident such as "Ansel arrived (Entrance)", with the picture. Filter by the rule to see only arrivals and exits.

A pass starts when a person is first recognised and ends once they have not been seen for 30 seconds (`face_log_gap_sec`); it is logged with the time they were first seen. Arrived or left: set `"entry_direction"` on the camera in the settings file to say which way people move when they come in, as seen by the camera: `"towards_camera"`, `"away_from_camera"`, `"left_to_right"` or `"right_to_left"`. The relay then compares where the face was first and last seen. Without it, or when the movement is too small to tell, a person's passes alternate through the day: first arrived, then left, and so on. Someone who leaves with their back to the camera cannot be recognised, so their exit is missing and the next pass may be labelled wrong; a camera that sees faces in both directions works best. Optional: `face_log_fps` (default 2 pictures a second; one picture is checked at a time).

Stronger recogniser: with `onnxruntime-web` installed (in `package.json`; `start-relay.cmd` installs it), the relay downloads the SFace face recognition model (OpenCV, Apache-2.0) once from the npm registry into `models/sface.onnx`, checks its checksums, and uses it for the arrivals log. It tells people apart far better on small CCTV faces. `face_check_ready` then shows `"recogniser":"sface"`. Its distances are on a different scale: defaults become `face_log_distance` 0.55, `face_log_margin` 0.08 and `face_log_min_px` 32. The server room face check keeps the basic recogniser.

Avoiding false matches: small, far-away faces of other people can look close to a known person. The log only accepts a face that is at least `face_log_min_px` wide (default 40), within `face_log_distance` of a photo (default 0.5, stricter than the face check), and clearly closer to one known person than to the next (`face_log_margin`, default 0.05); and a pass needs the person in at least `face_log_min_sightings` pictures (default 2). `"face_log_region": [x, y, width, height]` (fractions of the picture) makes the log look only at the walkway, so people sitting elsewhere in view are ignored; it also makes each search faster. Relay lines `face_not_matched` (with `why`) and `pass_ignored` show what was turned down.

Teaching from real walk-ins: when a face big enough to recognise matches nobody, the relay sends a small snap of it to the app (at most one every 10 seconds, `face_snap_sec`; 0 switches it off; `face_snap_saved` in the window). They show up within seconds in the camera's **Known people** section: under **From camera** (tap the face, save it under the typed name) and under **Faces not recognised**. Tap **This is Ansel** on a clear picture of Ansel and it becomes one of his photos, taken from this camera's own angle, which matches far better than a photo taken face on; **Remove** throws a snap away. Three to five snaps per person, from different walk-ins, work best. The app keeps the newest 40 snaps.

## Container
Keep `Dockerfile`, `vision-relay.mjs`, `face-check.mjs` and `package.json` together, then run:

```sh
docker build -t quickapp-vision-relay .
docker run -d --name vision-relay --restart unless-stopped --cpus 3 --memory 3g \
  --network host -v "$PWD/vision-relay.json:/config/vision-relay.json:ro" quickapp-vision-relay
```

### Next to MediaMTX on the VPS (no computer at the site)
When the VPS reads the cameras itself (through a VPN to the site), run the relay in the MediaMTX container's network so it reads `rtsp://127.0.0.1:8554/...` there and each camera crosses the internet only once:

1. Set the Secrets `MEDIAMTX_RELAY_USER` and `MEDIAMTX_RELAY_PASS` (password 16 or more characters) in the app and publish it. This login can only read streams, never publish.
2. In the settings file, set each camera's `source` to `rtsp://RELAY_USER:RELAY_PASS@127.0.0.1:8554/<path>`, for example `.../cam1hd` for the server room face check.
3. Run it with `--network container:cctv-mediamtx` instead of `--network host`. `--cpus 3` keeps face matching from slowing down anything else on the server.

Rotate or revoke the site key from Sites & Cameras. Rotation invalidates the old key immediately; download the replacement settings after rotating.
