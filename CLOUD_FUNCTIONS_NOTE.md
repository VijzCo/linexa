# Cloud Functions — Running Without Blaze Plan

This project is **currently configured to run without Cloud Functions** so it can stay on the Firebase Spark (free) plan.

## What's affected

The approval workflow normally runs through three Cloud Functions:
- `approveOb`
- `rejectOb`
- `createObVersion`

These have been **moved client-side** in `src/lib/hooks/use-ob-actions.ts`. The function signatures are identical — the rest of the app doesn't know the difference.

The `onUserCreate` and `onOperationWrite` Cloud Functions in `functions/src/index.ts` are **defined but not deployed**. They're harmless on disk.

## Security tradeoff

**Firestore Rules still enforce permissions** — only users with `ob.approve` can transition status. But:

- A user with `ob.write` who modifies their browser dev tools could theoretically craft requests that probe at the rules. The rules will deny invalid transitions, but defense-in-depth is reduced.
- The `activityLogs` audit trail is now written by the client. A malicious client could skip the log entry. The status change still requires permission, but the log isn't tamper-proof.
- No bulk batched operations are atomic across the audit log + status change.

**This is acceptable for:** Solo developers, internal trusted teams, MVP demos, factories where everyone with `ob.approve` is trusted.

**This is NOT acceptable for:** Multi-tenant production with untrusted users, regulated industries with compliance requirements, public-facing approval workflows.

## When you upgrade to Blaze

1. Restore `firestore.rules` to the "approve only via server" version (revert the rules patch — find an earlier copy in your git history, or in `smv-platform-phase4-patch.zip` from the original Phase 4 build)
2. In `src/lib/hooks/use-ob-actions.ts`, swap the client implementations back for `httpsCallable` calls to the Cloud Functions
3. Run `cd functions && npm install && npm run build && cd .. && firebase deploy --only functions`

The Cloud Function code in `functions/src/index.ts` is ready to go — just deploy it.

## Cost reality check (when you do upgrade)

For an MVP serving a handful of factories:
- **Cloud Functions:** First 2M invocations/month free. You'd realistically use < 1000/month at launch. **$0.**
- **Firestore:** First 50k reads + 20k writes per day free. You'd realistically hit ~5k/day at launch. **$0–2/month** as you scale.
- **Storage:** First 5GB free.

A budget alert at $10/month protects you from surprises while you grow.
