# Windows (modals): analysis and plan

Status: second version of 2026-12-29. Steps 1 to 6 are implemented; only the phones (step 7) are
open. Almost everything
apart from the map opens in a window, so every window must show its content properly at every screen
size. The analysis below describes the windows before step 1.

## How it was checked

All 21 uses of `UiModal` and the achievement celebration were read in the code. The windows marked
"measured" were also opened as the tester at 1440 × 900, 1366 × 650 (a small laptop with browser bars)
and 390 × 844; most of them at 1920 × 1080 too. "Visible" is the height of the scroll area compared
with its content.

Not opened, judged from the code only: recall miners, voyager drone, colony, support fleet, chapter,
feedback after sending, delete account, API token, admin action, the filled alliance page and a filled
conversation.

## What is wrong in general

1. **One shared window, but no shared size rules.** `UiModal` has four widths behind three separate
   switches (520, 720, 900, 1440 px). Nothing says which content gets which width.
2. **The height is capped too early.** Every window except the full ones stops at 85 % of the screen.
   At 1366 × 650 header and footer take another 136 px, which leaves 417 px for the content.
3. **Three windows work around the height themselves.** Logbook (`85vh - 8rem`, at most 560 px),
   settings (the same, at most 600 px) and messages (`70vh`) guess the height of the header. The guess
   breaks on small screens: messages gets a second scrollbar at 650 px.
4. **Actions are not always in reach.** Feedback and the mission window keep their main button in the
   scrolling content instead of the footer.
5. **The way back differs.** A combat report opens in four places. In the logbook the window is still
   called "Logbook" and "Back" takes a row of the content.
6. **Scrollbars are wide and light** and stand out against the dark windows on Windows.
7. **Wide screens are wasted.** Content is stacked in a narrow column and scrolls, while two thirds of
   the screen stay empty.
8. **On phones** a window keeps its margins and 85 % height instead of using the screen.

What already works and stays: the native `<dialog>`, focus, Escape closing only the topmost window, the
animation, and the shared header and footer.

## Direction

Decided on 2026-12-29: a window may simply be larger when the screen has room for it. Practical and
beautiful count equally. The order is desktop and laptop first, these must be right; then tablets;
phones come later.

So the goal is not to squeeze the old layouts. Each important window gets a layout for a wide screen:
what you choose on the left, what it leads to on the right, the decision at the bottom.

**Mockup:** [attack window](./mockups/attack-window.html), usable, with sample figures. Measured with
all nine ship types: no scrolling at 1920 × 1080, 1440 × 900, 1366 × 650, 1024 × 768 and 768 × 1024.

## Rules for every window

- **Size by task, up to a sensible limit:**

  | Size | Width up to | Height                      | For                            |
  | ---- | ----------- | --------------------------- | ------------------------------ |
  | `sm` | 560 px      | Content                     | One question or one short form |
  | `md` | 880 px      | Content, or fixed with tabs | One list, settings             |
  | `lg` | 1,200 px    | Content, or fixed with tabs | Two areas side by side         |
  | `xl` | 1,600 px    | Screen, at most 980 px      | Planning and whole pages       |

  All keep 24 px to the edge of the screen. No window is larger than its content needs: a single ship
  type does not open an empty `xl` window.

- **Layout follows the window, not the screen.** Container queries on the window, by width and by
  height. A low laptop gets less padding and flatter pictures, not less information.
- **The decision stays visible.** Main action, cancel, error and the key figures are in the footer.
- **One scroll area at a time.** Only long lists scroll. The window owns the height; content never
  calculates with `vh`.
- **Pictures carry the look.** Ship and building art is a real part of the layout, not a thumbnail. Text
  on a picture always sits on a dark gradient.
- **Same behavior everywhere.** Same tabs, back button in the header, title of the detail view, slim
  dark scrollbars, one backdrop for stacked windows.
- **Nothing is lost by accident.** Once something is entered, a click beside the window no longer closes
  it. Escape and the close button still do.
- **Readability:** R1 of the [UI principles](./ui-principles.md): nothing below 11 px, body text at least
  13 px.

## Every window

| Window                                                     | Today                                                                                                                            | Target                                                                                                                                                       | Priority |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| Attack / support                                           | 900 px, measured: 629 of 968 px visible at 1440 × 900, 417 at 650 px height. Fleet total hidden below the ships.                 | `xl` as in the mockup: ships as picture cards, all nine at once; target, times, win chance, loot and warp on the right; fleet total and launch at the bottom | 1        |
| Assign miners                                              | 900 px, fits with one type                                                                                                       | Same building blocks: miner cards left, forecast right, yield in the footer. `lg` for up to two types, otherwise `xl`                                        | 1        |
| Recall miners                                              | 720 px                                                                                                                           | Same cards, `lg`                                                                                                                                             | 1        |
| Combat report                                              | 720 px, measured: 508 of 792 px visible at 1440 × 900, labels of 10 px                                                           | `xl`: attacker left, result, loot and damage in the middle, defender right. Whole battle at a glance                                                         | 1        |
| Logbook                                                    | 720 px, measured: "Transport" runs into the text; the report replaces the list                                                   | `xl` in two parts: entries left, the chosen report right, so you can go through several battles. Without a battle the list uses `lg`                         | 1        |
| Building levels                                            | 720 px, measured: 508 of 1,237 px visible at 1440 × 900, 296 at 650 px height, because picture and navigation are stacked on top | `lg`: buildings and picture on the left, level table with fixed head on the right, current level in view                                                     | 2        |
| Alliance                                                   | 1,440 px, measured without an alliance: one form in an empty full screen                                                         | With an alliance `xl`: members left, situation and board right, reports as their own view. Without one `lg`: alliances left, invitations and founding right  | 2        |
| Send cargo                                                 | 720 px, measured: 417 of 575 px visible at 650 px height                                                                         | `lg`: cargo left, freighters, flight and warp right, route on top                                                                                            | 2        |
| Voyager drone / colony                                     | 520 px, main button in the content, no cancel                                                                                    | `lg`: picture and target left, cargo, time and warp right, actions in the footer                                                                             | 2        |
| While you were away                                        | 720 px                                                                                                                           | `lg`: battles and what needs you left, resources and finished work right; report as in the logbook                                                           | 2        |
| Messages                                                   | 900 px, measured: double scrollbar at 650 px height                                                                              | `lg`, fixed height, conversations left                                                                                                                       | 3        |
| Ranking                                                    | 720 px, measured: height jumps with the content, own tab style                                                                   | `lg`, fixed height, table head and own rank always visible                                                                                                   | 3        |
| Settings                                                   | 520 px, measured: account tab half empty                                                                                         | `md`, areas as a list on the left                                                                                                                            | 3        |
| Feedback                                                   | 520 px, measured: button in the content                                                                                          | `md`, more room to write, footer                                                                                                                             | 3        |
| Research                                                   | 1,440 px, measured: good, some requirements cut off                                                                              | `xl`, more of the tree on wide screens, full text on the node                                                                                                | 3        |
| Achievements                                               | 1,440 px, measured: good                                                                                                         | `xl`, one more column on wide screens                                                                                                                        | 3        |
| Password, delete account, API token, admin action, chapter | 520 px, password measured: good                                                                                                  | `sm`, only one backdrop                                                                                                                                      | 3        |
| Achievement celebration                                    | Own full-screen dialog on purpose                                                                                                | Stays                                                                                                                                                        | –        |

## Steps

Each step can be used and checked on its own.

1. **Done. Foundation in `UiModal`:** the four sizes instead of `wide`, `xwide` and `full`, fixed height as an
   option, container queries, back button in the header, footer with room for key figures, scrollbars,
   backdrop, protection against closing by accident. All windows move over without changing their
   content; the three height workarounds go.
2. **Done. Fleet windows:** ship card and mission column as shared building blocks, then attack and support,
   assign miners, recall miners.
3. **Done. Battle windows:** combat report in three parts and the two-part logbook; the same report from
   the away report and the alliance.
4. **Done. Station windows:** building levels, send cargo, missions, alliance, away report.
5. **Done. Remaining windows:** messages, ranking, settings, feedback, research, achievements.
6. **Done. Tablets:** fine-tuning of every window at 1024 × 768 and 768 × 1024, touch targets of at least 40 px.
   With a finger as the main pointer every control in a window grows to 40 px (`style.css`). Up to 1,000 px
   the logbook shows either the entries or the report, and up to 860 px the research details come from below.
7. **Later, phones:** full screen, stacked, together with item 14 of the design compass. Until then they
   must not get worse. Known faults: the logbook scrolls sideways, the alliance form is wider than the
   window, station names in send cargo are cut off, the win chance lies far below the ships.

Steps 3 to 6 were built without a mockup of their own, as decided on 2026-12-29. Two choices differ from
the table above: the combat report alone uses `lg`, because nine ship types per side already fit there,
and the mission windows use `md`.

`apps/frontend/test/e2e/windows.e2e.ts` opens the main windows with full lists and long names at all
five sizes, on the tablet sizes with a finger as the pointer, and keeps a picture of each in the test
results. The mission windows and the small windows apart from the password are not in it.

## Done when

- At 1920 × 1080, 1440 × 900 and 1366 × 650 every window shows its main action and key figures without
  scrolling, and the attack window shows all nine ship types.
- A combat report with nine ship types on each side fits at 1440 × 900 without scrolling.
- At 2560 × 1440 no window looks lost or stretched.
- On tablets nothing scrolls sideways and nothing is cut off.
- No window content calculates its own height from the screen.
- Every window was opened once with full lists and long names, including those only judged from the
  code so far.
- A Playwright test opens the main windows at the three desktop sizes and both tablet sizes and fails
  when content is wider than the window or the main button is out of sight.
- `npm run check` and the frontend tests pass.

## Not part of this

The panels beside the map, the top bar on phones and new features inside the windows. Fleet templates
(design compass, item 16) get their place next to "Select all" later.
