# LS1 Sports — MeetSuite-Aligned Frontend Rebuild

**Branch:** `rebuild/meetsuite-frontend-foundation`  
**Base:** `work/admin-100pct-from-prod-20260923`  
**Reference:** https://hpacresults.com/  
**Architecture authority:** `LS1_Shared_Project_Objectives_and_Architecture.md` and the HPAC MeetSuite × LS1 collaboration handover.

## 1. Scope boundary

Rebuild the LS1 presentation layer from a clean, reusable frontend foundation. Do not restart, replace, or casually refactor the product architecture.

Preserve:
- Existing engine boundaries, route contracts, API endpoints, Supabase records, authentication, role/permission checks, audit and workflow rules.
- Athlete-first persistent identity and longitudinal record.
- MeetSuite as the Competition Engine/system of record for the competition data it owns.
- The distinction between Dean's current MeetSuite delivery and LS1's future native Competition Engine.
- Multi-sport architecture and age-appropriate athlete experiences.
- Real operational actions and evidence-backed states. No placeholder controls or invented data.

Frontend work may replace layouts, components, navigation presentation, styles, responsive behavior and interaction patterns. Any required backend/API changes must be separately justified and must not silently change ownership or workflow rules.

## 2. Visual source of truth

Use the shared HPAC MeetSuite reference and the verified CSS baseline recorded in the collaboration handover. The handover explicitly says its measured tokens are from the OI-05C Generalized Recovery and AC-01B Persistent Fictional Accounts prototypes; they are a starting verified style baseline, not proof that every public results page uses one universal stylesheet.

### Verified baseline tokens

| Token | Value |
|---|---|
| Primary header | `#103C2E` |
| Primary button | `#15563F` |
| Gold structural accent | `#E9CB42` (5px header lower rule) |
| Header label / gold text | `#F9DF6E` / `#FFE179` |
| Page background | `#EEF3F0` (operations) / `#EDF3EF` (account manager) |
| Body text | `#193B2E` / `#163C30` |
| Surface | `#FFFFFF` |
| Card border | `#D4E1D8` |
| Input border | `#BFD0C4` |
| Muted text | `#52695D` |
| Secondary button | `#F3F6F3` background; `#163D2D` text |
| Connected status | `#DFF1E5` |
| Active / authorized | `#E6F3E9`; active-entry border `#A7D0B3` |
| Pending | `#FFF3D8`; border `#D6A650` |
| Scratched | `#FCE2DF`; border `#A73131` |
| Destructive | `#A73535` |
| Notice | `#FFF2C8` |
| Font | `system-ui, sans-serif` |
| Body size | 15px operations / 16px account manager |
| H1 / H2 | 28px / 21px operations; 30px / 22px account manager |
| Buttons | inherited font, weight 650, 8px radius, 9px 12px padding |
| Cards | 12px section radius; 9px entry-card radius |
| Content width | 1,100px operations / 1,000px account manager |
| Grid gap / outer padding | 10px / 18–20px |

Do not use the previous LS1 navy/aqua/orange palette or assume Lexend Deca is correct where it conflicts with the verified MeetSuite baseline. If a live reference view demonstrates a deliberate difference, record the measured value and update this contract rather than guessing.

## 3. Frontend architecture

Build a shared presentation system:
1. Design tokens and typography.
2. Application frame: header, workspace switcher, contextual navigation, content canvas.
3. Reusable primitives: buttons, inputs, selects, status chips, cards, tables, tabs, drawers, dialogs, empty/error/loading states.
4. Engine page templates: overview, roster/records, detail, task queue, schedule, analytics and approvals.
5. Responsive behavior and keyboard/accessibility states.

Navigation must be route-driven, work with browser back/forward, preserve deep links, and render only authorized destinations. Role and age switchers must update both route context and the actual engine content.

## 4. Rebuild sequence

- **Foundation:** tokens, typography, shell, navigation, responsive layout, component primitives.
- **Athlete:** master record, age-adaptive views, goals, results, history and guardian access.
- **Coach / Training:** roster context, athlete development, workouts, sessions and compliance.
- **Performance:** validated MeetSuite results, splits, trends and evidence-backed insights.
- **Competition integration:** consume MeetSuite-owned data through documented contracts; do not duplicate competition truth.
- **Organization / Finance / Health:** role-scoped operational records, approvals and audit history.
- **Remaining roles and engines:** migrate against the same component system.

## 5. Acceptance gates

A frontend milestone is not complete because it compiles or looks plausible. Verify:
- Every visible navigation item reaches the correct route and survives refresh/back/forward.
- Role and age changes update the correct content and do not leak another role's actions.
- Existing authenticated API calls, record reads/writes and permission checks still work.
- Every action performs its stated operation or is explicitly disabled with a reason.
- Loading, empty, validation, error and success states are real and understandable.
- Desktop, tablet and mobile layouts are usable; keyboard focus and contrast are checked.
- Build and type checks pass; deploy to the intended Vercel Preview and test the signed-in app before calling the milestone complete.

## 6. Change control

Work on this isolated rebuild branch. Do not overwrite the current baseline branch, alter production, reset Supabase, change live data, or promote a deployment as part of frontend work without explicit approval. Preserve existing backend behavior unless a documented defect requires a separately reviewed change.


## 7. Delivery order — locked

The implementation order is deliberate and must not be rearranged:

### Phase 1 — Athlete Engine (complete end to end)
Build and finish the athlete-facing product first, including:
- Master athlete identity and persistent longitudinal record.
- Athlete / parent account creation, age-appropriate access and guardian relationships.
- Age-adaptive experience: highly engaging/game-like for ages 5–10, maturing with the athlete.
- Goal creation, shared athlete/parent goal setting, goal history, achievement/archive and replacement goals.
- Meet results, event history, splits, personal bests, progress and performance context.
- Athlete dashboard, notifications, tasks, profile, documents, eligibility and relevant connected records.
- Recruitment experience and packages for athletes aged 15+.
- Multi-sport support without hard-coding swimming assumptions into the athlete identity model.

"Complete" means connected to real records and permissions, usable workflows, responsive UI, tested states and signed-in end-to-end verification. Do not move on after a static dashboard or partial shell.

### Phase 2 — Coach Engine (complete end to end)
Build the coach workflow on top of the completed athlete record:
- Coach identity, assigned teams/squads and athlete access boundaries.
- Athlete development views and shared goals.
- Individualized plans, workouts, sessions, attendance/compliance and feedback.
- Coach control over training prescription while athlete goals inform development.
- Performance/result context and evidence-based development insights.
- Coach tasks, communication and operational workflows.
- Role and squad boundary enforcement with real tests.

### Phase 3 — Organization Admin and every operational role
Only after Athlete and Coach are complete, finish Organization Admin and all other roles, including role-specific navigation, task queues, permissions, records, CRUD, approvals, audit and operational workflows. This includes (without limiting the blueprint) Registrar, Team Manager, Competition Manager, Treasurer, Volunteer Coordinator, Communications, Fundraising and Facilities. Reporting and Compliance remain functions, not roles.

### Phase 4 — LS1 Corporate Identity Website
Build the public-facing LS1 Sports corporate identity and product website last, after the product architecture, actual engine capabilities and visual identity are established. The site must describe what has genuinely been built; no marketing claims for unfinished functionality. It is a distinct public brand/marketing surface, not the signed-in operating application.

## 8. MeetSuite reference supplied for this build

The following live fictional-meet experience is an explicit reference for the competition/results presentation and interaction patterns:
https://hpacresults.com/realtime/meetsuite-test/fictional-meet-20261215-e14fc7175fcc42178936f6bfc1e125aa/index.html

Observed structure includes a Results Hub, Just Posted spotlight, Latest Final top-three panel, Meet Central, heat sheets, psych sheets, session timeline, swimmer profiles, swimmer/team search, event tools, My Meet/favorites and event navigation. Treat this as an interaction and information-architecture reference for the Competition/Performance integration surfaces, not as permission to clone MeetSuite's proprietary implementation or to redefine LS1 engine ownership.

The MeetSuite competition experience remains Kondo's platform and the competition data authority for the agreed integration boundary. LS1 consumes the appropriate data and links into the MeetSuite experience; it must not create a competing source of truth for the same meet operations.

The supplied fictional meet is a test/demo surface. Clearly distinguish demo data from live meet data in any implementation or screenshots.
