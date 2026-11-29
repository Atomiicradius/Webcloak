<div align="center">

# WEBCLOAK

**Your hands are the invisibility cloak.** A webcam hand-tracking filter app that runs entirely in your browser.

<p>
<img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React">
<img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite">
<img src="https://img.shields.io/badge/MediaPipe-hand%20tracking-0097A7?style=for-the-badge" alt="MediaPipe">
<img src="https://img.shields.io/badge/WebGL-shaders-990000?style=for-the-badge&logo=webgl&logoColor=white" alt="WebGL">
<img src="https://img.shields.io/badge/GSAP-landing%20%2B%20boot-88CE02?style=for-the-badge&logo=greensock&logoColor=black" alt="GSAP">
</p>

Raise your hands, frame a region of the picture, and a filter appears inside it: an invisibility cloak, thermal vision, Matrix rain and more. Hand tracking and rendering happen on your device. Nothing is uploaded.

**[Live demo](#)** (link coming soon)

</div>

<!-- ![Webcloak demo](docs/screenshots/demo.gif) -->

---

## How It Works

| Step | Description |
|---|---|
| **1. Hands** | MediaPipe HandLandmarker finds both hands in your webcam feed, on the GPU, frame by frame. |
| **2. Frame** | Your hands define a region of the picture. Move them and the region follows. |
| **3. Filter** | A WebGL shader renders the chosen filter inside that region, composited over the live video on a Canvas 2D layer. |

The camera only starts after you press the launch button and allow it in your browser. It stops when you cancel, pause, close or leave the app.

---

## Previews

| Landing | How it works |
|:---:|:---:|
| <img src="docs/screenshots/landing.webp" width="100%" alt="Landing page with the chrome globe and bust" /> | <img src="docs/screenshots/how-it-works.webp" width="100%" alt="The three steps: detect hands, make a frame, apply a filter" /> |

| App | Filters |
|:---:|:---:|
| <img src="docs/screenshots/app.webp" width="100%" alt="The app window with the filter dock and settings" /> | <img src="docs/screenshots/filters.png" width="100%" alt="The seven filters" /> |

*A boot screen shot is still to be added.*

---

## Filters

| Filter | What it does |
|---|---|
| **Cloak** | Replaces the framed region with the background, so what is inside it disappears |
| **Matrix** | Falling green code |
| **Thermal** | Heat-camera colours |
| **Edge** | Outline detection |
| **Pixelate** | Blocky mosaic |
| **Cat whiskers** | Whiskers drawn over the hands |
| **Kaleidoscope** | Mirrored, rotating patterns |

Filters live in one registry (`src/engine/filters.js`), so adding one is a shader plus a registry entry.

---

## Features

- **Mirror view** that works like a real mirror. Toggle it with the `M` key. Gestures, snapshots and recordings all follow the same view.
- **Snapshot and recording** of what you see on screen.
- **Real controls:** pause, stop and window buttons that actually do what they say.
- **Auto-pause** when you switch tabs.
- **Clear errors** for a denied camera, no camera, a busy camera or a closed privacy shutter, each with a retry.
- **Reduced-motion support** on the landing page and boot screen.

---

## Privacy

- Video frames are processed in your browser and never leave it.
- There is no backend and no account.
- The hand-tracking model is downloaded once and then runs locally.
- The camera starts only from a click, and its tracks are stopped when you leave.
- The invisibility-cloak background you capture is kept only in this tab's session storage (so it survives reloads and page changes), is never uploaded, and is cleared when you close the tab.

---

## What's Real vs. Planned

| Component | Status |
|---|:---:|
| Hand tracking (MediaPipe, GPU) | ✅ **Working** |
| Seven filters | ✅ **Working** |
| Mirror view, snapshot, recording, pause | ✅ **Working** |
| GSAP landing page and boot screen | ✅ **Working** |
| New filters (time echo, portal) | 🟡 **Planned**, needs a per-frame filter context |
| Reworked pinch and framing gestures | 🟡 **Planned** |
| Mobile layout polish | 🟡 **In progress** |

**Known limits**
- Hand tracking needs decent light and a clear view of your hands.
- A filter shader is currently compiled per framed region, which costs performance with several regions.
- Pinching currently shrinks the framed region, which is not always what you want.
- Performance depends on your GPU.

---

## Getting Started

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build
npm run lint
```

Requires a recent Node.js and a browser with WebGL and camera support (Chrome or Edge recommended). Serving over `localhost` or HTTPS is required for camera access.

---

## Project Structure

```
src/pages/        Landing page (GSAP) and routes
src/CameraApp.jsx The app: camera, hand tracking, rendering
src/engine/       Filter registry and shaders
src/components/   Boot screen, scene (globe and ring), UI
public/assets/    Chrome art, hands, bust, filter previews
reference/        Design references used for the redesign
scripts/          Layout checks for the landing and boot screens
```

---

## Built With

React 19, Vite, react-router-dom, MediaPipe Tasks Vision, WebGL, GSAP.

Built by [Atomiicradius](https://github.com/Atomiicradius).
