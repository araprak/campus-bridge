# v2.10.0 verification

Checked November 2, 2026. Scope: the owner requested immediate account storage and email copies for Group B reminders after v2.9.0.

## Completed source checks

- All 287 automated tests passed. The final focused reminder, transport, database and language checks also passed after the language additions.
- Type validation and the production build passed.
- Release validation against `0f4eb0517e4af2be40ef633e1c704df8859c0a0f` passed: one timeline, 18 versions, 10 source groups and 113 original entries.
- The built isolation check passed, including the new reminder-email endpoint, exact group hosts, lookalike hosts, spoofed forwarding headers, protected account access and Group B-only language state.
- The storage migration was applied to production with version `20261102123007`. The enqueue RPC is executable by the server role and denied to the authenticated student role. Existing account-owned policies remain in place.
- Database tests cover atomic reminder/email-request commits, ownership, stale revisions, request immutability, duplicate protection, limits across copy clearing, removal cleanup and account cascade deletion.
- Provider transport tests cover acceptance, concurrent claiming, ambiguous network failures, immutable retry payloads/keys and the provider idempotency window. These tests do not prove inbox delivery.
- New public interface and privacy text is bundled in all sixteen non-English dictionaries. Student reminder content is never sent to a translation service.

## Live verification boundary

Final authenticated browser saving/reloading and a real enable-email check follow promotion of the exact reviewed build. Provider acceptance and inbox delivery are different observations. Neither a fake provider response nor a local fixture establishes live email delivery. Existing reminders are email-off until individually enabled; the release does not send a bulk message to existing students.

The release keeps immediate email copies separate from calendar alerts. It does not schedule an email at a future deadline. Group A and budgets retain their existing saving behavior.
