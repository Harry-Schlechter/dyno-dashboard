# Artifact server tailnet binding

## Goal
Prevent LAN access to port 8712 while retaining existing tailnet artifact links.

## Approach
Add the existing untracked deployed server to version control with a tailnet-only binding; retain launchd KeepAlive for interface startup races. Test before proposing deployment.

## Checklist
- [ ] Back up current deployed script and launchd plist.
- [ ] Implement tailnet-only bind and test endpoints and startup behavior.
- [ ] Commit, push branch, and open PR; do not deploy before review.

## Open questions
- Reboot and remote-device access require actual post-deployment verification.

## Status
Current step: implement and test. Blocked: deployment requires review; no deployment authorized by queue rules. Next: back up originals and implement in branch.

## Log
- 2026-12-17: Created plan; current service listens on all IPv4 interfaces and existing script is untracked in deployed checkout.
