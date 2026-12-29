# Compass Rebuild — Navigation and Daily Flow Guide

> Working decision log from the design interview. It captures recommendations, user answers, and unresolved questions so the eventual rebuild guide reflects the intended product rather than assumptions. Updated 2026-10-08.

## Goal

Make navigation easy to find and use on both mobile and desktop. The user emphasized that daily use is the most important destination. This guide records decisions that refine the broader [Compass rebuild specification](COMPASS_REBUILD_SPEC.md).

## Confirmed decisions

### Responsive navigation

- **Mobile:** Use a bottom navigation bar with primary destinations and a **More** menu for secondary destinations.
- **Desktop:** Use a sidebar that is expanded and labeled by default. Allow collapse to make more room, and remember the user's preference.
- Adapt navigation layout to screen size while keeping the same section names and overall information architecture across devices.
- Keep navigation reachable during focused tasks. It should not cover or obstruct the current task.
- Make the most-used destinations visible and put secondary sections in More.

### Primary destinations and daily priority

- The four mobile bottom-bar destinations are **Today**, **Home**, **Nutrition**, and **Fitness**.
- **Today** is first and is the highest-priority destination because daily use matters most.
- After sign-in, open the originally requested protected destination when one exists; otherwise open **Today**, which is a single page without tabs. Keep Home available as the broader dashboard.
- Put **Today** first in the desktop sidebar as well, preserving the same priority across devices.
- On desktop, show sidebar text labels by default and allow the user to collapse the sidebar when they want more workspace.
- Remember the user's expanded/collapsed sidebar preference.
- On mobile, keep both an icon and text label visible for every primary bottom-navigation tab.
- On nested pages, keep the parent section active in global navigation and show a clear page title and a direct link back to the parent hub (for example, **Back to Fitness**).
- When a workflow is launched contextually from another page, its Back action returns to that originating page and its preserved state; provide a separate link to the canonical parent hub.
- Navigation must be usable with a keyboard and screen reader, including visible keyboard focus, accessible names/roles, and a clearly announced current/active destination.
- Adapt the navigation pattern to available screen width: bottom bar on narrower screens (including narrower tablets), and a collapsible sidebar when there is enough room.
- Show the current destination with a distinct active navigation state and a matching page heading. Nested routes keep the parent section active.
- On mobile, More opens as a grouped bottom sheet.
- The More sheet closes after a destination is chosen, with an explicit close control, outside-tap dismissal, and Escape-key dismissal; when closed, keyboard focus returns to its opener.
- After authentication, honor an originally requested protected route; use Today as the default when there is no requested route.
- Save the desktop sidebar's collapsed/expanded preference on the current device.
- In the collapsed sidebar, identify icon-only destinations with a label tooltip on hover/focus and accessible names for screen readers.
- On desktop, list all destinations directly in the sidebar rather than hiding secondary destinations under More.
- Keep **Settings** out of the desktop navigation groups and place it separately at the bottom of the left sidebar.
- Keep Settings pinned at the bottom while sidebar navigation links scroll; place it above the sidebar collapse control.
- Selecting a section from global navigation opens that section's hub, not the last visited nested page.

### Quick capture

- On phones, the + in the middle of the bottom bar opens quick capture on every page. The four sections and More keep their order around it.
- On wider screens it is a button in the corner until every page has the shared title row.

### More menu

The menu should group its destinations under headings:

- **Planning:** Calendar, Projects, Goals.
- **Tracking:** Todos, Finances.
- **Tools:** Nori, Settings.
- **Desktop exception:** Settings is separate from Tools and anchored at the bottom of the sidebar.

### Fitness navigation

- Use a **Fitness hub** as the main entry point for fitness.
- Link to fitness subpages such as workout history, running, sports, and program settings from that hub, keeping the global navigation compact.

### End Day behavior

- Provide an **End Day** button for ending the active daily tracking day.
- Ending the day pauses new daily logs until the user explicitly taps **Start my day** on Today.
- Today is the only place a day starts. Where logging needs a day, other pages show a notice that links there. It never covers the page, and saved records and earlier dates stay open.
- Ending the day does not lock the user out of the web app, redirect them away, or prevent navigation to other sections.
- Saved records remain intact and accessible. Earlier dates can still be viewed or backfilled.
- Before confirming End Day, the app may show reminders for unfinished daily items; the existing implementation does this.

### Search

- Do not add a separate global section switcher/search at first.
- Rely on clear section labels and an organized More menu; reconsider search if the number of sections makes browsing slow.

## Interview trail

| # | Question/decision | User answer | Captured decision |
|---|---|---|---|
| 1 | What does “direction” mean: navigation or broader accessibility/responsiveness? | “yes easy navigation” | Focus this interview on easy-to-find, easy-to-use navigation across mobile and desktop. |
| 2 | Keep the most-used destinations visible and put secondary sections under More? | Accepted recommendation | Yes. |
| 3 | Adapt navigation layout to device while retaining the same sections and labels? | Accepted recommendation | Yes. |
| 4 | Keep navigation reachable during focused tasks without obstructing them? | Accepted recommendation | Yes. |
| 5 | Which sections should stay visible in the mobile bottom bar? | “yes but proritize daily since that is the most imporntant” | Today, Home, Nutrition, Fitness; prioritize Today. |
| 6 | Add a separate searchable section switcher? | Accepted recommendation | No initially; reconsider if browsing becomes slow as the section list grows. |
| 7 | Should the app open to Today after sign-in? | “yes” | Yes. |
| 8 | Should Today be first in the desktop sidebar too? | “yes” | Yes. |
| 9 | Organize More into Planning / Tracking / Tools? | “yes” | Yes: Planning (Calendar, Projects, Goals), Tracking (Todos, Finances), Tools (Nori, Settings). This grouping is for mobile More; desktop later places Settings separately at the bottom. |
| 10 | Use a Fitness hub for its subpages rather than listing every fitness page globally? | Accepted recommendation | Yes; link workout history, running, sports, and program settings from Fitness hub. |
| 11 | Remember Today’s selected date and tab when returning from another section? | Initially accepted as part of the round, then clarified End Day behavior | Re-asked as Q13 after clarifying that ending a day does not end app navigation. |
| 12 | Should ending the day also stop navigation through the rest of the app? | Clarified then confirmed “yea” | No. Pause daily logging until Start My Day; keep all other app navigation and saved/backfilled data accessible. |
| 13 | Preserve Today’s selected date/tab across section changes, then reset them on app reopen? | “yes based on that” | Yes; preserve across section navigation and reset on app reopen. |
| 14 | Should desktop sidebar labels be visible by default, with a remembered collapse option? | “yes” | Yes. |
| 15 | Should mobile tabs always show an icon and text label? | “go with reco” | Yes. |
| 16 | How should nested pages communicate location and a way back? | “go with reco” | Keep the parent section highlighted and show a page title plus a direct link to the parent hub. |
| 17 | Should navigation support keyboard and screen-reader users? | “yes” | Yes; provide keyboard operation, visible focus, accessible names/roles, and current-location state. |
| 18 | Which navigation layout should tablets use? | “recommendation” | Adapt to available width: bottom bar on narrower tablets, collapsible sidebar where there is room. |
| 19 | Which Today tab should open by default? | “Execution yes” | Execution. |
| 20 | Should More on mobile use a grouped bottom sheet or full-screen menu? | “go with reco” | Use a grouped bottom sheet. |
| 21 | How should the current section be indicated on each route? | “go with reco” | Use a clear active navigation state and page title; for nested pages also retain the parent-active state and direct back link. |
| 22 | How should More close and return focus accessibly? | “reco” | Close on destination selection, support close button/outside tap/Escape, and return focus to More. |
| 23 | After sign-in, preserve requested protected destinations or always go to Today? | “reco” | Return to the originally requested destination; otherwise open Today/Execution. |
| 24 | Where to save the sidebar expanded/collapsed preference? | “reco” | Save locally on the current device. |
| 25 | Should desktop list all sections or use a More group? | “reco” | List all destinations directly, with Today first and related destinations grouped. |
| 26 | How to identify destinations in a collapsed icon-only sidebar? | “reco” | Show a label tooltip on hover/focus and provide accessible names for screen readers. |
| 27 | Should desktop use Today/Home, Planning, Tracking, Tools groups? | “Bet but settings should be separate (should be bottom left sidebar)” | Yes to the proposed groups, with Settings removed from Tools and placed separately at the bottom of the left sidebar. |
| 28 | Should Settings remain pinned at the bottom while the sidebar list scrolls, above the collapse control? | “reco” | Yes. |
| 29 | When a contextual workflow is opened from a shortcut, where should Back go? | “reco” | Return to the originating page and preserve its context; provide a separate link to the parent hub. |
| 30 | When global navigation opens a section with nested pages, open its hub or restore the last visited subpage? | “reco” | Open the section hub. |

## Open decisions

No navigation decisions currently remain open in this interview. Review the guide as a whole and confirm that it reflects the intended direction before carrying it into the broader rebuild specification.

## How to continue

The interview is ready for review. Do not treat this guide as approved for implementation until the user confirms that it reflects their intent.
