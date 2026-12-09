# Sanitizing Git history

Use this only for an explicitly authorized history rewrite. Read the user's exclusion scope; do not delete useful public features or legal attribution based on a scanner match alone.

1. Inspect worktree/index, local and remote refs, tags, release assets, and repository visibility. Record the remote branch tip before rewriting. Preserve unrelated work.
2. Create a restricted backup outside the checkout: Git bundle/mirror, pending work, and private operator files. Do not commit the backup, old/new commit map, private exclusion list, or a private feature's source into the public tree. Never destroy the only private copy before sanitization succeeds.
3. Inventory all reachable historical blobs, paths, messages, and contact metadata. Keep detector output redacted; do not print secret values. If an actual credential is found, identify which credential needs revocation/rotation and the affected scope. Do not assume history rewriting revokes it.
4. Remove unwanted paths across history, and sanitize affected file versions and messages. A filename filter alone will not remove references embedded in an API file or lockfile. Regenerate the current lockfile after removing dependencies, and ensure historical lockfiles/manifests no longer reveal excluded packages.
5. Preserve runtime configuration and deployments separately. Moving public source does not authorize changing an existing database or rolling out the sanitized API. Keep attribution and copyright notices unless removal is justified and authorized.
6. Use a maintained history-rewrite tool in an isolated mirror or a backed-up checkout. Inspect its generated ref/commit map privately. Never replace every unrelated ref indiscriminately or force-push before validation.
7. Validate every rewritten reachable commit for the excluded paths/patterns, accidental credentials, and broken references. Check the current tree with relevant builds/tests. Scan messages and author contact metadata as well as file contents. Verify no backup refs reintroduce the old history.
8. Recheck the remote tip. Push only the intended branch with an explicit lease against the recorded old SHA, for example `--force-with-lease=refs/heads/main:<recorded-old-sha>`. If the remote changed, stop and reconcile instead of overwriting another contributor's work. Handle affected tags explicitly within the authorized scope.
9. Confirm remote refs match the sanitized history. Keep repository visibility unchanged unless making it public is explicitly authorized. Explain that existing clones need a fresh clone or a deliberate reset; GitHub caches/forks/PR refs or published artifacts can require separate cleanup.

Keep private rollback/source copies outside the public repository. A sanitized history check proves what the inspected refs contain; it does not prove that no one ever received the old content.
