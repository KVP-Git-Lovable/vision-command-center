
# CCTV Integration - QuickApp Vision

## 1. Overview

This implementation integrates actual CCTV live footage into
the existing QuickApp Vision Video Wall.

The integration replaces the CAM 01 dummy snapshot with a
live CCTV stream without changing the existing website layout
or other camera cards.

## 2. Objective

- Establish connectivity with the Hikvision NVR.
- Access CCTV footage using RTSP.
- Verify live streaming using VLC Media Player.
- Configure MediaMTX for browser-compatible streaming.
- Integrate live CCTV footage into the existing website.
- Avoid dependency on the Hikvision API.

## 3. Technologies Used

- Hikvision CCTV and NVR
- RTSP (Real-Time Streaming Protocol)
- VLC Media Player
- MediaMTX v1.22.1
- WebRTC
- React and TypeScript
- Vite

## 4. System Architecture

Hikvision CCTV Camera
        |
        v
Hikvision NVR
        |
        | RTSP
        v
MediaMTX Streaming Server
        |
        | WebRTC
        v
QuickApp Vision Video Wall
        |
        v
Live CCTV Feed - CAM 01

## 5. Prerequisites

- Authorized access to the office CCTV network.
- Authorized NVR credentials.
- RTSP connectivity to the NVR.
- VLC Media Player.
- MediaMTX v1.22.1.
- Node.js and npm.
- Existing QuickApp Vision project.

## 6. CCTV Connectivity

Verify NVR connectivity using PowerShell:

    Test-NetConnection NVR_IP -Port 554

Replace NVR_IP with the authorized NVR IP address.

If the connection is successful, test the RTSP stream
using VLC Media Player.

Example RTSP URL:

    rtsp://USERNAME:PASSWORD@NVR_IP:554/Streaming/Channels/102

Replace the placeholders with authorized connection details.
The channel number may vary depending on the NVR setup.

## 7. MediaMTX Configuration

Download MediaMTX from:

https://github.com/bluenviron/mediamtx/releases

Extract MediaMTX into a separate local folder.

Refer to the mediamtx.example.yml file available in
the project root.

Copy the example configuration into the local MediaMTX
configuration file named mediamtx.yml.

Replace the placeholders with authorized NVR credentials
and connection details.

Do not commit the actual configuration containing credentials.

Start MediaMTX using PowerShell:

    .\mediamtx.exe

Verify the live stream in a supported browser:

    http://127.0.0.1:8889/cam1/

## 8. Frontend Integration

Modified file:

    src/routes/video-wall.tsx

The existing CAM 01 camera card uses an iframe to display
the MediaMTX WebRTC stream.

Streaming URL:

    http://127.0.0.1:8889/cam1/

Other camera cards continue using the existing snapshot
display functionality.

## 9. Running the Project

Step 1: Connect to the authorized office network.

Step 2: Start MediaMTX from its local folder:

    .\mediamtx.exe

Step 3: Open the QuickApp Vision project.

Step 4: Install dependencies if required:

    npm install

Step 5: Start the development server:

    npm run dev

Step 6: Open the Video Wall:

    http://localhost:8080/video-wall

Keep both MediaMTX and the website development server running.

## 10. Testing Completed

- NVR network connectivity verified.
- RTSP port connectivity verified.
- Live CCTV footage tested in VLC.
- MediaMTX streaming server configured.
- WebRTC streaming tested in Chrome.
- Live CCTV successfully displayed in CAM 01.
- Existing Video Wall layout retained.

## 11. Security Considerations

- Do not commit NVR usernames or passwords.
- Do not commit the actual mediamtx.yml file.
- Do not expose the NVR RTSP port directly to the internet.
- Do not commit CCTV recordings or screenshots.
- Keep environment configuration confidential.
- Use authorized network access only.
- Obtain company approval before enabling remote access.

## 12. Current Limitations

- The implementation currently works locally.
- The device must have access to the office CCTV network.
- MediaMTX must remain running.
- The streaming URL currently uses localhost.
- Remote access outside the office network is not implemented.
- Camera status and timestamps are not linked to the live stream.
- H.265 browser compatibility may vary.
- Live CCTV footage is not yet connected to AI analysis.
- Automatic reconnection has not yet been verified.

## 13. Future Enhancements

- Remote CCTV access through a secure VPN.
- Dedicated MediaMTX streaming server.
- Configurable streaming URLs.
- Multiple live CCTV camera integration.
- Real-time camera connection status.
- Automatic stream reconnection.
- Camera-level access control.
- AI-based live CCTV analysis.
- Automated incident detection.
- Production deployment.

## 14. Implementation Status

Phase 1 - CCTV Connectivity: Completed
Phase 2 - RTSP Stream Testing: Completed
Phase 3 - MediaMTX Configuration: Completed
Phase 4 - Frontend Integration: Completed
Phase 5 - Remote Network Access: Pending
Phase 6 - AI Integration: Pending
Phase 7 - Production Deployment: Pending
