---
name: fazaa-feature-checklist
description: House rules for the Fazaa (فزعة) app. Use whenever adding or changing a page, feature, rule, form, chat, listing, name field or upload in this repo, before calling the work done. استخدمها مع أي ميزة أو صفحة أو قاعدة جديدة في فزعة.
---

# Fazaa feature checklist

Run through this list for every new page, feature or rule. Each item points at the code that already does the job: reuse it, do not rewrite it.

1. **Arabic first.** All user text is Arabic and RTL. Replies to the owner, task lists and next-step buttons are Arabic too, with no English jargon.
2. **Visitors see no business.** Guests and customers never see company or technician features. Gate them with `useHideBusiness()` from `client/src/lib/auth.jsx`. Companies sign in at `/company-login`, technicians at `/tech-login`.
3. **No contact info leaks.** Any user-written text (names, chat, listings, deals, jobs, bios) goes through `detectContactInfo` / `detectScam` in `server/src/lib/contactGuard.js`. Chat messages go through `server/src/services/chatGuard.js`. Names also go through `isReservedName` in `server/src/lib/reservedNames.js`. Photos and voice fail closed. A phone number shows only after in-app payment.
4. **Every chat sits behind `ChatTermsGate`** (see `client/src/components/RequestChat.jsx` for the pattern).
5. **Teach the assistant.** Add a topic to `knowledge` in `server/src/services/assistantKnowledge.js` and test questions in `server/test/assistant.test.js`, in the same change. Tell the owner «وعلّمت المساعد عليها».
6. **Test only what changed.** Server tests live in `server/test/`. One file: `npm test --prefix server -- test/<name>.test.js`; all: `npm test --prefix server` (`server/scripts/run-tests.js`). Client: `npm test --prefix client -- <name>` (Vitest filters by file name). E2E: `npm run e2e --prefix client`. Never start two full runs at once.
7. **Look and feel.** Classic mint palette, Rubik, rich rounded look. No `content-visibility`. Reveal animations are opacity-only.
8. **Stays local.** No deploy, no push, no purchases. Push to GitHub only when the owner asks.
