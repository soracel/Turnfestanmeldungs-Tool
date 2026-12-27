# ADR 0002 — Separate local and online deployments from one project

Status — Accepted, pending implementation. See the [online planning design](../online-planning.md).

Clubs want to resume shared plans after sign-in while keeping the existing
GitHub Pages workflow available without an account or a planning server. Build
two clients from the same project, sharing the planning rules, turnfest model
and portable planning file format. Only the online deployment includes account
management and server persistence.

## Consequences

The [browser-only decision](0001-browser-architecture.md) continues to apply
to the local build. Its public catalogue is bundled with the application.
Opening a local file must never upload it. The online deployment has its own
address, server, database and access controls. It must tell users when their
work is sent to the server.

An optional sign-in on the public site would make the local data boundary less
obvious. Maintaining separate projects would risk inconsistent file formats
and competition rules. The shared project requires tests of both builds and
file exchange in both directions.
