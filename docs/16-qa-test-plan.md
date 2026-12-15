# QA test plan

## Frontend scenarios
1. Navigate through every sidebar item; verify page heading and content change.
2. Search clients by name, identifier and ID; combine with each status filter.
3. Create a client; reject empty name and malformed identifier; reload and confirm demo persistence.
4. Change tax period; verify selected period remains visible.
5. Upload valid GSTR-2B and purchase CSVs; reject missing headers and malformed numeric values.
6. Run preview; verify exact, partial, one-sided and duplicate classifications.
7. Filter/search results; export and inspect CSV escaping and contents.
8. Change exception status; filter/search; reload and verify local demo state.
9. Use keyboard only; check focus visibility, dialog focus, labels and Escape behavior.
10. Test widths 320, 360, 390, 768, 1024 and desktop; test 200% text zoom and reduced motion.

## Backend scenarios
Health route; valid preview; empty arrays; unknown fields; negative amounts; excessive amounts; maximum row bounds; duplicate keys; stable sorted output; invalid source enum; oversized request body. Add fuzz/property tests before production.

## Not yet verified
This checklist is a plan. A checked item requires an actual recorded execution and result; repository presence alone is not evidence.
