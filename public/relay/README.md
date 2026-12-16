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

## Container
Keep `Dockerfile` and `vision-relay.mjs` together, then run:

```sh
docker build -t quickapp-vision-relay -f Dockerfile .
docker run --rm --network host -v "$PWD/vision-relay.json:/config/vision-relay.json:ro" quickapp-vision-relay
```

Rotate or revoke the site key from Sites & Cameras. Rotation invalidates the old key immediately; download the replacement settings after rotating.
