# Google Search Console email report

A weekly Google Search Console email report for all your sites in one message. It shows clicks, impressions and position changes, warns you about sudden traffic drops, and lists the pages just off page one. It runs on your own Cloudflare account.

[![CI](https://github.com/Red-Center-Studio/google-search-console-email-report/actions/workflows/ci.yml/badge.svg)](https://github.com/Red-Center-Studio/google-search-console-email-report/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Sample weekly Search Console email report with a sharp drop warning, a summary table and page-2 opportunities](docs/sample-email.png)

*Sample email. The sites and numbers are made up.*

## What the email tells you

- **Every site in one table.** Clicks, impressions and average position for the last 28 days, against the 28 days before and against last week's email.
- **Sharp drops.** A site that lost more than 40% of its impressions in 7 days is named in the subject line. A 28-day total can hide a fall like that.
- **Page-2 opportunities.** Pages at an average position of 10.5 to 20.5 with at least 20 impressions. These are good targets for internal links.
- **Top queries.** Searches without your brand name come first.
- **Sitemap coverage.** URLs submitted, and at least how many of them Google shows.
- **Problems.** If one site cannot be read, the email says why and still reports the others.

## Quick start

You need Node.js 22 or later, a Cloudflare account and a Google service account that can read your Search Console properties. The [setup guide](docs/setup.md) covers each step.

```sh
git clone https://github.com/Red-Center-Studio/google-search-console-email-report.git
cd google-search-console-email-report && npm install
npx wrangler login
npx wrangler d1 create search-console-email-report   # put the database_id in wrangler.toml
npm run deploy
npm run secrets                                      # sends .dev.vars to Cloudflare
```

To see the email first, without any account, run `npm run sample` and open `sample-email.html`.

## Settings

These are in [wrangler.toml](wrangler.toml):

| Setting | What it does |
|---|---|
| `SITES` | Properties to report, separated by commas. Empty means every property the service account can read. |
| `BRAND_TERMS` | Extra brand names. The name in each domain already counts as one. |
| `DIGEST_FROM_NAME` | The name the email comes from. |
| `crons` | When it runs. The default is Monday at 07:17 UTC. |

Email goes out through Cloudflare Email Sending, or through Brevo when you set `BREVO_API_KEY`.

## Questions

### How do I get Google Search Console reports by email automatically?

Deploy this Worker once. Cloudflare then starts it every week, and it reads the Search Console API and emails the report. No computer or server of yours has to stay on.

### What does it cost?

The code is free under the MIT license. Each property takes six requests to Google, and the Workers Free plan allows 50 outside requests in a run, so about seven properties should fit. It has not been tested on the Free plan, which also limits processing time. On that plan, Cloudflare sends email only to addresses you have verified.

### Can it change anything in Search Console?

No. It asks Google for read-only access (`webmasters.readonly`).

### Where does my data go?

Weekly totals are stored in a D1 database in your Cloudflare account. The report goes to the email service you choose. Nothing is sent to the authors.

### Why do the numbers stop three days ago?

Search Console needs a few days to finish counting. The report waits, so an unfinished day does not look like a drop.

## Contributing

Bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, and [SECURITY.md](SECURITY.md) for security problems.

Built by [Red Center Studio](https://redcenterstudio.com). [MIT license](LICENSE). Not affiliated with Google or Cloudflare.
