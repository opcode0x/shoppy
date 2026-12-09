# Security

## Reporting a vulnerability

Do not put credentials, personal shopping data, exploit details, or active session tokens in a public issue or pull request.

Use the repository's **Security → Report a vulnerability** option when private vulnerability reporting is enabled. If a private reporting channel is not available, request a private contact route without including sensitive details. Repository maintainers should configure that channel before public launch.

A useful private report describes the affected revision, reproduction steps using synthetic accounts/data, likely impact, and any proposed fix. Do not test against another person's server or account without permission.

## Deployment responsibility

Operators manage their own HTTPS endpoint, database backups, signing credentials, authentication secret, allowed origins, and account creation. Public signup and email password recovery are not currently enabled. Changing a server secret or restoring a database can invalidate sessions and requires an operator plan.

No release has a guaranteed long-term security maintenance window yet. Check the current repository and release notes before deploying. A scan without findings is not a security certification.
