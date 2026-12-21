# Artifact server tailnet binding

## Goal
Prevent LAN access to port 8712 while retaining existing tailnet artifact links.

## Approach
Add the existing untracked deployed server to version control with a tailnet-only binding; retain launchd KeepAlive for interface startup races. Test before proposing deployment.

## Checklist
- [x] Back up current deployed script and launchd plist.
- [ ] Implement tailnet-only bind and test endpoints and startup behavior.
- [ ] Commit, push branch, and open PR; do not deploy before review.

## Open questions
- Reboot and remote-device access require actual post-deployment verification.

## Status
Current step: review proposal. Blocked: isolated tailnet endpoint requests time out; deployment prohibited by queue rules. Next: diagnose test network, validate PR, then deploy only after review.

## Log
- 2026-12-17: Created plan; current service listens on all IPv4 interfaces and existing script is untracked in deployed checkout.
- 2026-12-17: Backed up script and plist and proposed explicit tailnet bind. Bind and syntax succeed; test HTTP on ephemeral tailnet port timed out twice, so do not assume fix works. Existing launchd has KeepAlive and 10-second throttle; reboot untested. No deployment.
