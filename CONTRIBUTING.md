# Contributing

Bug reports and pull requests are welcome. For a larger change, please open an issue first so we can agree on it.

## Run it locally

```sh
npm install
npm run check     # typecheck and tests
npm run sample    # writes sample-email.html from made-up data
```

The tests use no network and no accounts. To run the Worker itself, fill in `.dev.vars` ([setup guide](docs/setup.md)), then:

```sh
npm run db:migrate:local
npm run dev
```

## Pull requests

- Keep each pull request to one change, and add a test for changed behaviour.
- `npm run check` must pass.
- Never include real keys, real email addresses or real Search Console data. Use `example.com`.
