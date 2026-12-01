# Phase 3 — Authentication and access boundaries

## Goal
Make the app's role model and access boundaries explicit, using local/synthetic tests first. Do not treat UI hiding as security.

## Agent prompt
Read `00_READ_ME_FIRST.md` and `AGENT_HANDOFF.md`. Inspect auth, `RequireAuth`, staff management, sales history, product costs, API routes, and Supabase policies in files (do not execute SQL).

Create a concise threat model, then implement only safe, testable application-side improvements that do not pretend to replace server authorization:
1. Owner-only financial UI should fail closed when role/session is unknown.
2. Staff should not see costs, profit, or unrestricted sales history through navigation or direct page entry.
3. Validate role/session state consistently and handle logout/revocation UI states safely.
4. Add tests for unauthorized UI states and malformed/missing auth data.
5. Clearly mark any requirement that cannot be enforced without protected server operations and verified database policies.

Do not add fake client-side checks and label them “server security.” Do not create accounts, expose secrets, connect to Supabase, edit/run migrations, enable cloud writes, deploy, commit, or push.

## Acceptance criteria
A documented boundary between UI protection and actual server/database authorization; no claim that the app is production-secure. Any server/RLS work requiring architecture or database changes should be designed as a separate phase, not improvised here.
