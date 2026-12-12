# Direction Contract - PuthiFlow Redesign Polish

**THESIS:** Refine the "Editorial Sanctuary" experience: tools present when needed, invisible when not, with polished accessibility, consistent motion, and refined visual hierarchy that respects the PDF as information container.

**OWN-WORLD:** Neutral `#faf7f2` page background with `#5a4958` primary accent, Noto Sans Bengali/Nirmala UI typography system, ambient elevation (`0 1px 0 rgba(0,0,0,0.04)`), focus ring (`2px solid #5a4958` with `0 0 0 4px #faf7f2`). All interactive elements follow the One Voice Rule (single accent per state context). Bangla/Unicode font paths toggled without mixing.

**STORY:** Professionals and general users view, annotate, fill forms, and edit PDFs on Windows. Tools surface contextually and recede when not needed. The PDF page is a sacred information container — clean background, clear hierarchy, selective accent color. Keyboard navigation is seamless. OCR makes scanned documents searchable. Form filling works for both Latin and Bangla/Unicode. Exports are reliable.

**FIRST VIEWPORT:** Toolbar at top with mode toggle (view/editor), zoom controls, page navigation. Active tool indicator with primary accent. Left sidebar with collapsible thumbnails/bookmarks/form fields. PDF page area centered at minimum 70% viewport width. Status bar at bottom shows page info, zoom level, mode indicator, file name. All actions reachable via keyboard focus with visible focus ring.

**FORM:** 
- Toolbar: mode toggle, zoom, navigation
- Tool selection: only one active at a time, `.active` class, keyboard focus via `:focus-visible`
- Form field items: `.form-field-item` with hover/focus/disabled states, mono font for names
- Modals: `backdrop-filter: blur(4px)` with `rgba(0,0,0,0.4)`, 24px vertical/16px horizontal padding, 4px radius
- Page viewer: `#faf7f2` background (light) or `#1e1e1e` (dark), selection highlight, focus ring on current page number

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

**SEED REFERENCE:** none (pinned) - direction established from existing DESIGN.md and audit findings, no concept seed roll needed for refinement

**MODE:** Operate (task completion surface) — scanability, consistency, and real usage scene lead

**BUILD PATH:** code-led — sketches, never generated comps; ambition lives in FIRST VIEWPORT plus named signature interaction and motion grammar