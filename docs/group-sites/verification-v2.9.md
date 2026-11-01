# v2.9.0 verification

Checked November 1, 2026. Group A and Group B remain separate; this release does not start Phase 5.

## Required checks

- All 267 automated tests passed, including reminder date/time validation, preference conflict handling, catalog coverage and stable native option values after translation.
- TypeScript validation and the production build passed.
- Release validation passed against the previous published commit `c48fc7a0b31aafea05c275b0f43e3252c6de5e4c`: one timeline, 17 versions, 10 historical groups, 113 original entries, latest v2.9.0.
- The built group-isolation check passed for main, Group A, Group B, lookalike hosts, spoofed headers, protected APIs and the Group B-only language cookie.

## Browser checks before publication

The production build was served locally with the real Group B host header for public-page checks. The About journey and homepage heading/description changed correctly for all seventeen languages; team names remained original. No browser errors were returned during those checks. Brand names remain original in browser titles.

An isolated local fixture rendered the actual preference, My plan, provider and group components with fictional answers and an in-memory API. It did not bypass production account access or establish production persistence.

- Every open preference section had one Cancel, with none in the bottom form actions. Cancel and unchanged saves did not reveal View updated features; a changed save did, and reverting hid it.
- At a 375 px viewport, each preference action aligned with the top and right edge of its section, and the main content did not overflow.
- My plan showed the internet directory outside a collapsed disclosure. French Satellite filtering retained the original enum and returned the matching providers.
- Google review controls opened a correctly named dialog and a full-listing fallback without fabricated ratings. Live Google availability depends on the provider and allowed host configuration.
- Both route actions rendered white text on a dark purple background. Group A headings had no feature-set numbers, and its enhanced explorer did not contain the housing-cost calculator.
- Selecting a sourced floor plan, internet provider and phone option populated existing estimates without manually entering prices. Unknown amounts stayed unknown; account-saving controls followed the form.
- Editing a reminder time enabled Update reminder and disabled calendar export and account save/reload. Applying the edit restored those actions. The updated time survived the fixture's save/reload; calendar export contained the corresponding UTC time. Incomplete dates and daylight-saving conflicts remained invalid.

## Remaining operational boundaries

The source references keep their actual review dates. Unknown quotes are not current provider offers. Translations are reading aids; students must consult the linked official source for exact institutional instructions. Google reviews describe a selected business or branch, not a specific service plan.

Venue-network and physical-phone rehearsals remain pending because no new evidence was supplied. January Silver Line and Route 883 service remains unconfirmed. These limits are separate from the interface fixes verified above.
