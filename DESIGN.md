---
version: alpha
name: Project Manager
description: Project progress, Metaharness runs, and decisions that need attention.
colors:
  background: "#0f2226"
  surface: "#142d31"
  text: "#f1faf8"
  muted: "#b3ccc7"
  border: "#416568"
  primary: "#124347"
  accent: "#95d5cb"
typography:
  title: { fontFamily: "IBM Plex Sans, system-ui, sans-serif", fontSize: 30px, lineHeight: 1.15 }
  body: { fontFamily: "IBM Plex Sans, system-ui, sans-serif", fontSize: 15px, lineHeight: 1.5 }
spacing: { sm: 8px, md: 16px, lg: 24px, touch: 44px }
rounded: { sm: 4px, md: 8px }
---

# Project Manager

Display dispatch and dependency status above project counts and the repository list. Keep each project's next task or verification gap with its status. Show the job ID and last recorded job state on a separate line.

Use charcoal teal surfaces, mint focus outlines, and readable light text. State names carry meaning independently of color. The repository filter and refresh button have visible keyboard focus and a 44-pixel touch target. Stack them on narrow screens. Use a polite status region while loading and an alert for read failures. Avoid animations on refresh.
