# Security

Please do not open a public issue for a security problem. Email hello@redcenterstudio.com with what you found and how to reproduce it.

Only the latest version on `main` gets fixes.

## Keep your own copy safe

- Keep the Google JSON key and `.dev.vars` out of git. Both are in `.gitignore`.
- Give the service account **Restricted** permission. The Worker only reads.
- Use a long random `ADMIN_SECRET`. Without one, `POST /run` refuses every request.
