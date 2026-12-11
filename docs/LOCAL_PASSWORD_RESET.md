# Personal v4 password recovery

This operator-only utility uses the private backend v4 configuration and refuses every destination except database `ghostapply_v4_personal`, owner `ghostapply_v4`, at `127.0.0.1:5434`. It never reads the v3 configuration or exposes a web reset endpoint.

From the backend directory in an ordinary interactive PowerShell terminal:

```powershell
node src/scripts/localPasswordReset.mjs --list
node src/scripts/localPasswordReset.mjs --reset
```

The first command deliberately lists registered emails so the operator can identify an existing account. The second asks for that account email and two hidden password entries. Passwords must satisfy existing registration rules: at least 12 characters and at most 72 UTF-8 bytes. Passwords are never accepted as command-line arguments or environment variables. Ctrl+C at a hidden prompt cancels it and restores terminal input mode. Noninteractive password entry is rejected.

Only the selected existing user's password column changes. No account is created, and its ID and other user fields stay unchanged. A transaction compares every non-user table fingerprint and all other users before committing, preserving resumes, jobs, preferences, matches, packages, application history and embedding bytes. The same bcrypt cost (12), credential validation and authentication service used by registration/login verify the new password before commit. A subsequent login against the running loopback backend verifies the actual HTTP path without displaying the issued token.

The private completion receipt is stored under the ignored backend cache. It contains outcome booleans and an aggregate preservation hash, without account emails, passwords, password hashes or tokens. Connection/internal errors are sanitized. Password strings exist briefly in process memory; the utility does not claim secure erasure of immutable JavaScript strings.

Existing authentication uses stateless one-hour JWTs without a per-account revocation/version mechanism. Password changes therefore cannot revoke existing sessions individually. They expire within one hour. The utility deliberately does not rotate the shared signing key or change other accounts. Sign out and sign back in with the new password.

Focused validation: five tests cover strict database targeting/parameter injection, hidden input/noninteractive refusal, bcrypt cost and authentication, identity/data preservation, and rollback for missing accounts or invalid passwords. No migration or production change is required.
