# GradePath logo

![Every version of the logo](screenshots/brand-preview.png)

**The idea:** one road of constant width forms a G. It is also the front of a bus: windscreen above the bar, amber lights below, and
wheels whose gap widens like a road coming towards you. The G comes first; the bus is the second look.

## Files

| Use | File |
|---|---|
| Main logo, light background | `brand/logo-light.svg` |
| Main logo, dark background | `brand/logo-dark.svg` |
| One colour | `brand/logo-mono-dark.svg`, `brand/logo-mono-light.svg` |
| Symbol alone | `brand/symbol-light.svg`, `brand/symbol-dark.svg` |
| App icon | `brand/app-icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` |
| Browser tab | `favicon.svg`, `favicon.ico` (redrawn for 16 to 32 px) |
| School Box program and installer | `school-box/build/icon.ico` |

All of them, and the logos inside the pages, come from one drawing in `scripts/brand.mjs`. Change it there, run
`node scripts/brand.mjs`, and never edit the files by hand. `test/brand.test.mjs` fails if they stop matching.

## Colours

| Name | Hex | Use |
|---|---|---|
| Deep navy | `#14243A` | Logo on light, icon background |
| School-bus amber | `#F2B544` | The two lights only |
| Warm white | `#F8F7F3` | Logo on dark |
| Slate | `#667085` | Supporting text beside the logo, never the logo |

These are logo colours. The study site and School management use navy, blue and amber, which match them (`tokens.css`).

## Rules

- Leave clear space of at least one wheel's height around the logo. Logo at least 20 px high; symbol alone below that.
- Don't stretch, outline, tilt or recolour it, and don't add shadows or gradients.
- Wordmark: Inter SemiBold, hand-spaced, stored as shapes (SIL Open Font License). Tagline: "Smarter Academic Progress".
- "Developed by Dev Boyz" goes on the startup screen, sign-in and About, in small text. Never inside an icon.

## Directions compared

| Direction | Why not |
|---|---|
| Round G with a bus driving out | Looked like a transport company |
| G with a road to the horizon | Stopped reading as a G; vanished at 24 px |
| G cut from a solid tile | Clean, but could be any company |
| Solid bus front with a stepped G | Close second; the G was weaker at 16 px |
| **Road-width G with lights and wheels** | **Chosen: clear at 16 px and the most distinctive** |
