# Style guide

Written before any UI code. Every screen gets checked against this file before it ships.

## Direction

The site is one small, warm study room that a student walks around in. Everything you click is a real object in that room: the bookcase, the map on the easel, and the mirror. The 3D room is the one bold idea. Everything else stays quiet so it doesn't compete with it.

Reference points (outside the usual SaaS/AI look):
- **Public-library card catalogs and checkout cards:** stamped due dates, ruled lines, typed labels, slightly worn card stock.
- **Roblox Studio rooms:** chunky, blocky, readable shapes that feel built by a person.
- **School supply aisles:** the five bold category colors on the book spines.

## Color

The room is lamp-lit and warm: orange bulb light, cream walls, walnut wood.
The panels floating over it are frosted glass (about 72% opaque, blurred behind), and each one gets its own tint, following Indeed's tags: a soft fill with dark text of the same hue.

| Tint    | Fill (on glass)            | Text      | Used for                                     |
|---------|----------------------------|-----------|----------------------------------------------|
| Blue    | `rgba(228,238,255,.82)`    | `#1a4fb4` | ZIP panel, grade level, interest chips        |
| Pink    | `rgba(253,230,239,.82)`    | `#a0275b` | Main goal, the location chip                  |
| Green   | `rgba(226,245,229,.82)`    | `#1f6b2b` | Radius panel, interests, tracker, "Free"      |
| Purple  | `rgba(236,231,252,.82)`    | `#5a3fc0` | Hints and nudges, the format chip             |
| Amber   | `rgba(255,239,207,.84)`    | `#8a4b00` | "Pull a book" panel, category description     |
| Orange  | `rgba(255,228,200,.84)`    | `#B4530A` | Availability                                  |

- Main buttons are solid blue `#2557D6` with white text, like Indeed's "Schedule an interview".
- Ink `#2B1A10` is for body text.
- WHO ARE YOU? is yellow `#F2C230` with a light orange outline `#FFB26B` and a barely visible shadow.
- Category colors match the book spines: Volunteer `#E2702A`, Internship `#1F78A3`, Camp `#EDBE2B`, Scholarship `#3A9443`, Certificate `#C3352D`, Competition `#FD3DB5` (magenta: dark letters on the page, cream letters with a dark outline on the 3D spine). Category tags use them as a tint.
- Red `#D62828` is used only for the ZIP radius circle.

## Type

After the FOTONAUT and Awsmd references:
- **Bungee** for the OPPORTUNITY SHELF title only: cyan #1FA8E6 with a dark blue drop shadow, on the loading page and in the room.
- **Bebas Neue** for the other big titles (PULL A BOOK, BOOKSHELF OF OPPORTUNITIES, WHO ARE YOU?, book spines, wall labels). It's tall and condensed, and always caps. WHO ARE YOU? is stretched horizontally to span the screen, with the letters kept tight.
- **Archivo** for everything else: 800 for labels and small headings, 400/600 for body. A sharp grotesk.
- Body text is 16px with a line-height of 1.55, and lines stay under 70 characters.

## Shape and depth

- **No drop shadows** on panels, cards or buttons. Edges are a thin, clear line (`1px rgba(43,26,16,.16)`).
- **Concentric corners:** panels have a 22px radius and 14px padding, so everything inside (inputs, buttons, chips, day buttons) gets 22 − 14 = 8px.
- Opportunity cards are white frosted cards with a thin category-colored band. They sit at slightly different angles (−0.8° to 0.8°), as if put down by hand, and carry the red "Apply by" stamp.

## Motion

- Motion only answers something the user did: the camera flies to what they clicked, the object morphs into the page, a book slides off the shelf.
- There's one ambient motion, the rig breathing slightly. The head following the cursor is user-driven.
- `prefers-reduced-motion`: the camera cuts instead of flying, morphs become fades, and the rig doesn't breathe.

## Copy rules

- Write like a student talking to another student. Use plain verbs and say what happens: "Save for later", "Change location", "Show opportunities near me".
- No emoji and no hype words ("unlock", "supercharge", "journey", "elevate", "seamless").
- Errors say what to fix: "Enter a 5-digit ZIP, like 28214."
- Empty states say what to do next: "Tell the mirror your grade and interests to see matches here."

## Banned (the AI-default list)

- Purple/blue gradient backgrounds, glowing gradient buttons, glassmorphism.
- Tracked-out all-caps eyebrow labels above headings.
- Labels joined with middle dots (`A · B · C`), and arrows tacked onto button text.
- Rows of identical cards with the same soft shadow.
- Sparkle emojis, decorative dots and blobs, stock illustration.
- 01/02/03 numbering on anything that isn't a real sequence.

## Accessibility floor

- Every 3D hotspot also has a real `<button>` in the DOM, so keyboard and screen-reader users can reach it with Tab.
- Visible focus ring: 3px Mirror violet, offset 3px.
- Text contrast is at least 4.5:1. Walnut ink on card stock is about 14:1.
- Works from 360px wide and up. On phones the room becomes a menu of three objects.

## Loading page
- Cream background (#F6E9C9, the same as About). OPPORTUNITY SHELF sits in the middle on two lines, with a plain black ABOUT link under it (no pill), then the spinner.
- Spinner: a light ring track with a cyan arc that grows as it sweeps, then shrinks and catches up. With reduced motion it is a slow, steady turn.
- When the room is ready, the cream dissolves. The title glides into its spot by the bulb, and ABOUT glides onto the home ABOUT.

## Room light
- No cast shadows: the warm hemisphere and bulb light do the shaping. The window shows a blue sky with soft clouds.
