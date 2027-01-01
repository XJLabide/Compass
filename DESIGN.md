# Compass Design

Compass is named for what it does: it points one person in the right direction. Every screen should answer **"what should I do next?"** before it answers "what have I recorded?"

The reference screens are **Nutrition** and **Finances**. New and redesigned screens follow them. Where an older screen disagrees with this file, this file wins.

## Principles

1. **Direction before data.** The first thing on a screen is the thing to act on. History, totals, and settings come after it.
2. **One bold block per screen.** A single coloured block carries the screen's main answer. Everything else is quiet, so the block stands out.
3. **One main action per screen.** Only one filled button competes for attention at a time. If two look equally loud, one is wrong.
4. **Don't nag.** Never show an optional record as missing, failed, or incomplete.
5. **Plain words.** Name the action and the object: "Choose priorities", "Log food", "Withdraw cash".

## The bold block

This is the signature of Compass: a deep, saturated block with soft light falling from the upper right, and a very large number or statement inside.

| | Blue | Green |
| --- | --- | --- |
| Used for | Compass itself (Today) and Nutrition | Money |
| Base | `#0e2b3c` | `#0b3328` |
| Gradient | `radial-gradient(ellipse at 68% 28%, #214e67 0%, #173c51 42%, #0e2b3c 100%)` | `radial-gradient(ellipse at 68% 28%, #1e6a4e 0%, #114c39 42%, #0b3328 100%)` |
| Bright (fills and icons only, never small text) | `#19c6ed` | `#78d9a8` |
| Supporting text | `#c1d2da` | `#c8ded4` |
| Progress track | `#34606f` | `#164736` |
| Main button | `#63d3ed`, hover `#52c5df`, text `#001821` | `#78d9a8`, hover `#64c892`, text `#0b3328` |
| Quiet button on the block | white at 10%, border white at 15%, white text | `#164736`, border `#78d9a8` at 25%, white text |
| Corner lines (optional) | `#1682a2` at 30% top, 35% bottom | `#35a975` at 30%, top right only |

Rules:

- Shape: `relative isolate overflow-hidden rounded-2xl p-5 text-white sm:p-7`.
- Main text is white. Supporting text uses the block's own tint, never neutral grey.
- One full-size block per screen, directly under the title and any tabs. It holds the main answer and at most two actions.
- For a number, the order inside is: a short label, the big number, one supporting line ("X of Y"), then an 8px rounded progress bar with `role="progressbar"`.
- Smaller tiles may reuse a colour lower down to point to that area, such as a green money tile on Today. Keep them clearly smaller and without corner lines.
- The colour says which area you are in. Do not use green on something that is not about money, and do not invent a third colour without adding it here.
- Warnings do not recolour the block. Put them in words, using `text-amber-200` or `text-rose-200`. `text-rose-300` is only for large text on green, 24px and up.

Shared styles live in `src/lib/ui/heroStyles.ts` (blue) and `src/components/money/financeHeroStyles.ts` (green). Do not copy the gradients into components.

## Surfaces

| Role | Value |
| --- | --- |
| Page | `#0a0a0b` (`bg-bg`) |
| Card | `#18181a`, `rounded-2xl`, `p-4 sm:p-6`, no border |
| Control inside a card | `#202023` |
| Hover inside a card | `#242427` |
| Dialog | `#1b1b1e`, `rounded-2xl`, from the bottom on phones |
| Divider | white at 10% |
| Progress track on a card | `#343438` |

- Separate rows with dividers and space. Do not put bordered boxes inside a card.

## Type

System sans. Size and weight carry the hierarchy.

| Role | Style |
| --- | --- |
| Screen title | 28px, semibold, tight tracking, white |
| Big number in the block | 56px to 84px for a short count, 36px to 48px for money so long amounts fit. Semibold, tight tracking, tabular |
| Big statement in the block | 24px to 30px, semibold, tight tracking |
| Section heading | 20px, semibold, white |
| Card heading | 16px, semibold, white |
| Body and rows | 14px to 16px, `text-neutral-100` |
| Supporting text | 14px, `text-neutral-400` |
| Smallest text | 12px |

- Sentence case everywhere. No uppercase letter-spaced labels.
- Nothing below 12px.
- Do not use `text-neutral-500` on cards. It is too faint to read; use `text-neutral-400`.
- Use tabular numerals for amounts, counts, and times.
- Let titles the user wrote wrap to two lines before cutting them off.

## Controls

- Main buttons are full pills (`rounded-full`), 44px high, semibold.
- The screen's main button uses its block's button colour. Submit buttons in forms and dialogs use `bg-accent` with near-black text.
- Choice pills: selected is `bg-accent text-neutral-950`, unselected is `bg-[#303034] text-neutral-200`, with `aria-pressed`.
- Form fields are 44px high, `rounded-lg`, with a visible label and a border of white at 15%. Their text is 16px on phones, because an iPhone zooms in on anything smaller.
- Tabs change what a page shows. The selected one is `#2a2a2e` with white text, the others are plain. They scroll sideways on phones. Choices set a value and use the accent.
- Every tap target is at least 44px, including checkboxes and icon buttons. The whole row can be the target.
- Focus is always visible: 2px white on coloured blocks and in dialogs, 2px accent or white elsewhere.
- Icons come from Lucide, 16px to 20px, one colour, and only where they help recognition. Section headings do not need one.
- Tapping a row does its main thing. Its other actions share one menu, so rows stay easy to hit.
- Anything that does something is a real button with a visible shape. Plain text links are only for going to another page.
- Secondary buttons are solid pills: `bg-[#202023]`, hover `#2a2a2e`, white semibold text. Use them for actions that matter but aren't the next step, such as "End day" in the morning.

## Colour meaning

- **Accent** (`accent`, cyan by default, chosen by the user in Settings): links, selection, focus.
- **Emerald**: money in, or a finished state.
- **Rose**: overdue or over budget.
- **Amber**: worth noticing, not wrong.
- Never rely on colour alone. Pair it with a word such as "3 days late".

Text needs a contrast of at least 4.5:1 against its background.

## Layout

- Phone first. Design at 390px wide and check 360px.
- 24px between sections, 12px between cards in a group.
- The next thing to do must be visible on a phone without scrolling.
- On desktop, use the width: put the block and its supporting card side by side, and keep reading columns under about 720px. A long checklist spans the page in columns instead of running down one side.
- Every page has the same order: title, tabs if it has views, the block, then cards.
- The title row holds at most two controls. On phones a control with an icon shows only the icon, so everything stays on one line.
- Quick capture sits in the middle of the phone tab bar, and at the top of the sidebar on wide screens. Leave room at the bottom of phones for the bar. Nothing floats over a page, except a notice with Undo that leaves after 8 seconds.
- Dialogs open from the bottom on phones and in the centre from 768px. Their title and main button stay in view, above the keyboard.

## States

- **Empty:** never show an empty card. The block asks for the first step, and cards with nothing to show are left out or say what will appear and when. Do not show zeros as if they were results.
- **Done:** keep finished items visible for the day, struck through, so they can be undone.
- **Error:** say what failed next to where it happened, with `role="alert"`. Never fail silently.
- **Offline:** changes save on the device first. Say so when a sync is pending.

## Motion

Short and useful: 150ms to 300ms, on the thing that changed. Progress bars ease to their new width. Respect reduced motion in both the system setting and Compass's own Appearance setting.

## Words

Use the terms in `GLOSSARY.md`: priority, todo, routine, goal, schedule. One name per thing on every screen.

| Say | Not |
| --- | --- |
| Routines | Habits |
| Past days | Backfill |
| End day | Close day, End tracking |
| 3 days late | 2026-12-23 |
| Nothing due today | 0 todos |

## Shared parts

Use these instead of drawing a page's own version. All are in `src/components/ui/`.

| Part | For |
| --- | --- |
| `PageHeader` | The title row |
| `BackLink` | The way out of a page that is not in the tab bar, before its title |
| `Block` | The one coloured block |
| `Card` | Everything else on the page |
| `PageTabs` | Switching what a page shows |
| `CheckRow` | A row that is ticked off |
| `Choice` | A pill that sets a value |
| `ChoiceCard` | The same for options that each need a sentence |
| `DetailRow` | A row that opens something, with a date or value on the right |
| `FactList` | Labelled values in two columns |
| `CardColumns` | Cards of different heights, packed into two columns on desktop |
| `RowMenu` | Everything else a row can do: edit, move, delete |
| `Field` | Text fields, lists to choose from, and notes |
| `ChoiceGroup` | A labelled row of `Choice` pills |
| `PageDialog` | Dialogs |
| `MeterRow` | A count with a bar, such as 3 of 5 |
| `LineChart` | A small line over time, from three points up |
| `ConfirmDialog` | Asking before something is lost |

## A screen with its own bottom bar

A workout in progress keeps weight, reps and the log button fixed at the bottom on phones, in place of the tab bar (`useHideTabBar`). Use this only where one action repeats for the whole visit. The bar rises above the keyboard, the page leaves room under its last button, and the round back button at the top is the way out.

## Known differences

Bank card artwork in Finances is drawn like the real cards, so it is exempt from the 12px rule and its shapes may run past the card's edge. Mark it with `data-artwork`.

## Before a screen ships

1. Does `tests/e2e/phone-layout.spec.ts` pass with nothing listed for the page?
2. Can you tell what to do next within three seconds on a phone?
3. Is there exactly one bold block and one main action?
4. Does it still work with no data, and with too much data?
5. Can every action be undone or corrected?
6. Does it match Nutrition and Finances when placed beside them?
