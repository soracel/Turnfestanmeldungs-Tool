# Resuming a turnfest plan after sign-in

Design accepted, pending implementation. The current application follows the
[browser-only architecture](decisions/0001-browser-architecture.md).

## Deployment scope

Produce [two builds from one project](decisions/0002-local-and-online-deployments.md).
Both share planning logic and the same portable file format.

- **Local** — Keep GitHub Pages and the local workflow. Coordinators work in the open
  tab without an account or a connection to the planning server. The existing local
  file workflow remains available. Restarting the site offline is outside this change.
- **Online** — Add a separate site with sign-in, a server and a database. A coordinator
  can reopen a [named plan](../CONTEXT.md) without downloading and reimporting a file
  between sessions. Use a new `.ch` domain. Plan for low-maintenance operation
  within CHF 30 per month.

The online application server, database, backups, sign-in service and records,
logs and outbound email service must be in Switzerland. Each user chooses their
own mailbox and [passkey provider](https://fidoalliance.org/passkeys/).

The hosting provider, database technology and domain name remain open. Before
booking, check the total recurring cost including the domain and mail, sending
limits and Swiss residency for all technical logs, backups and mail metadata.
Choose the production domain before enrolling real passkeys because credentials
are scoped to a [WebAuthn relying party](https://www.w3.org/TR/webauthn-3/#rp-id).

## Clubs and access

People sign in with a passkey. Recovery requires a one-time confirmation sent to
the verified email address. An operator account also requires a separately stored
recovery code, even if the operator belongs to a club. Register a new passkey and
revoke old sessions on recovery.

A personal account can belong to several clubs. A person switches clubs without
signing in again and has a separate role in each club. A registration in a
competition confers no access to the application.

Clubs apply for access with a club name, location and verified contact email.
The operator can approve or reject an application. Only approved clubs can use
online planning. The applicant becomes the first administrator on approval.

| Role               | Scope    | Permissions                                                                                                        |
| ------------------ | -------- | ------------------------------------------------------------------------------------------------------------------ |
| Operator           | Service  | Review clubs and maintain the shared catalogue. No access to club plans through this role.                         |
| Planner            | One club | Create, view, edit, copy, import and export all the club's plans.                                                  |
| Club administrator | One club | All planner rights plus replace, delete, restore and extend plans. Invite members, assign roles and revoke access. |

Each club may have several administrators. The last one must arrange a handover
before leaving or giving up the role. Access through one club must never expose
another club's plans or registrations.

The operator can suspend and reactivate a club. Check club status and membership
on every server request, including saves from an already open tab. Suspending
access leaves plans intact and their retention deadlines running.

## Turnfests

Both deployments must support all turnfests in the operator's catalogue. A club
can keep several named plans, including alternatives for the same turnfest. Each
online plan belongs to one club and one turnfest. Retain the existing CSV mapping,
Aktive and 35+ with three parts each and disciplines taken from registrations.
Use the selected turnfest's name and dates throughout the interface and exports.

The Pages deployment includes the public catalogue available at build time.
It contains no club or account data. Each planning file carries the relevant
turnfest details so an older catalogue can still open a newer plan without a
network request.

New plans use the latest available catalogue entry. Existing plans retain their
version. When a newer entry is available, show the differences and ask before
applying them. Review card choices again after adopting the new version.

The operator configures card types, prices and deadlines per turnfest. Offer
manual choices when no verified suggestion rules exist. Enable suggestions only
when the applicable rules have a documented source, section and version. Hide
card features and omit their exports for events without cards. Never apply Biel
2027 prices or suggestions to another event by default.

## Saving and reopening

The online service saves the complete planning state after each accepted change.
This includes original answers, corrections, late entries, excluded registrations,
column mappings, category overrides, independent allocations and discipline exclusions
for Aktive and 35+, festival-card choices and transfer marks. Show whether the save
has completed. Unsubmitted form inputs, navigation and filters stay transient.

Reopening a plan must preserve manual assignments and transfer marks. Further edits
follow the existing [product rules](product.md), including invalidating transfer
marks when relevant data changes.

Multiple people can work on the same plan. A save is conditional on the last
revision the editor saw. If a newer revision exists, pause automatic saves.
Let the editor reload the current server state or save their own work as a new
named copy. Even edits to different registrations require this choice.

During a network outage, retain pending edits in the open tab, show **Nicht
gespeichert**, keep the file download available and warn before leaving. Retry
when the connection returns, with the same check for a more recent revision.
Closing the tab can lose unconfirmed changes.

## Import, export and retention

Allow import and export in both deployments. By default, an online import creates
a new plan. A club administrator can confirm replacement of an existing plan.
Keep the previous state recoverable for 30 days. Validate the file and any
required mapping before committing a replacement. Never merge registrations
automatically.

| Input                                   | Import behaviour                                                                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full planning file with a turnfest      | Keep its catalogue entry version, assignments, card choices and transfer marks. Never update the shared catalogue from a file.                                                                            |
| Legacy planning file without a turnfest | Suggest Biel 2027 and ask for confirmation. If another turnfest is selected, retain registrations and compatible allocations, clear card choices and transfer marks, then review cards for that turnfest. |
| Registration CSV                        | Confirm column mappings and turnfest. The file contains no saved planning decisions.                                                                                                                      |

Replacement keeps the destination plan's name and club. If the turnfest changes,
show both turnfests and require confirmation before adopting the incoming state.
Use the incoming turnfest for the new retention deadline.

Both deployments must be able to reopen each other's full planning files for
every supported turnfest. Keep the cleaned CSV and Excel review export separate
from the complete planning file. A downloaded copy remains under its holder's
control.

Move plans to the trash twelve months after the turnfest. Warn club administrators
by email and in the application 30 days before expiry. They can extend retention
by twelve months at a time or delete plans earlier. Administrators can restore
plans for 30 days. Restoring an expired plan extends retention by twelve months.
Provider disaster recovery backups have their own retention period.

## Current behaviour

The [Pages workflow](../.github/workflows/pages.yml) publishes static assets. An open
browser tab holds the working data in memory. There is no guaranteed offline restart,
and the [Excel export](../src/bootstrap/main.tsx) loads additional code on first use.

The existing [planning snapshot](product.md#local-planning-snapshots) is the reference
for a full restore. It preserves original answers and excluded registrations as well as
the coordinator's changes. A cleaned registration export cannot restore that work.
Saving the full snapshot remotely would also store personal details such as birthdays
and email addresses.

## Cases to verify before release

- **Separate deployments.** With the online service unavailable, import, plan and
  reopen a local file on the Pages build. Check that no membership or sign-in data
  is requested and no registrations are sent to the online service.
- **Account recovery.** Check that an email confirmation can only be used once,
  old sessions end and an operator must supply the additional recovery code.
- **Club approval.** Check that an applicant gains no planning access for a
  pending or rejected club. Approval makes the applicant the first administrator.
- **Separate clubs.** Give two fictional clubs plans with the same name. Access
  through one club must never reveal or change the other club's data.
- **Revocation.** Remove a planner while a tab has unsaved edits. A delayed save
  must fail without changing the plan. An operator without club membership cannot
  open the plan either.
- **Separate plans.** Change an allocation in one plan. Reopen a second plan for
  the same club and check that its allocations and transfer marks are unchanged.
- **Automatic save.** Accept a late registration and a manual allocation, wait for
  save confirmation, then sign in on another device. Both changes must still be
  present without a file exchange.
- **Concurrent saves.** Open the same plan in two tabs and disconnect one. Save
  a change in the connected tab. Reconnect the other tab with unsaved edits.
  Verify both resolution paths and check that the first save survives.
- **Round trip.** Export a non-Biel plan online, edit it in the Pages build and
  import it online again. Check the event name, manual allocations, card prices,
  exclusions and transfer marks, including any marks invalidated by edits.
- **Replacement.** Check cancellation, invalid files and a competing save before
  confirmation. None may replace the destination. Verify that a confirmed change
  of turnfest preserves the destination club and name and allows recovery.
- **Retention.** Advance a test clock through the warning, expiry and final
  removal dates. Verify extension, restoration and the 30-day recovery window
  independently of hosting backups.
- **File size.** The [import limit](../src/application/session/controller.ts) is
  10 MiB. A [snapshot](../src/application/session/snapshot.ts) includes both original
  and working rows and can exceed the size of its source file. Check the actual
  saved size when testing a round trip.
