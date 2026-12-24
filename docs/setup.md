# Setup guide

## 1. Give a service account access to Search Console

1. In [Google Cloud](https://console.cloud.google.com/), choose or create a project and enable the **Google Search Console API**.
2. Create a service account. It needs no project roles.
3. Create a JSON key for it and download the file. Never commit it.
4. In Search Console, open each property, then **Settings**, **Users and permissions**, **Add user**. Enter the service account's email address. **Restricted** permission is enough.

### If Search Console says "Failed to add user: email not found"

This can happen with a new service account. You can verify the domain as the service account instead:

1. Enable the **Site Verification API** in the same project.
2. As the service account, ask that API for a `DNS_TXT` token for the domain (type `INET_DOMAIN`).
3. Add the token as a TXT record on the root domain. Keep the record, because Google checks it again from time to time.
4. Call `webResource.insert` in the Site Verification API, then `sites.add` in the Search Console API with `sc-domain:example.com`.

This makes the service account an owner of the property. The Worker itself still asks for read access only.

## 2. Choose how the email is sent

- **Cloudflare Email Sending** (the default): the sender's domain must have Email Sending enabled in your Cloudflare account. On the Workers Free plan, it sends only to addresses you have verified.
- **Brevo**: verify the sender in Brevo and set `BREVO_API_KEY`.

## 3. Fill in the secrets

```sh
cp .dev.vars.example .dev.vars
```

| Name | Value |
|---|---|
| `GSC_SERVICE_ACCOUNT_EMAIL` | `client_email` from the JSON key |
| `GSC_PRIVATE_KEY` | `private_key` from the JSON key, on one line with its `\n` |
| `DIGEST_FROM_EMAIL` | The sender |
| `DIGEST_TO_EMAIL` | One address, or several separated by commas |
| `ADMIN_SECRET` | A long random string that protects `POST /run` |
| `BREVO_API_KEY` | Optional |

## 4. Deploy

```sh
npm install
npx wrangler login
npx wrangler d1 create search-console-email-report
```

Put the `database_id` it prints into `wrangler.toml`, then:

```sh
npm run deploy    # tests, creates the table, deploys
npm run secrets   # sends .dev.vars to Cloudflare
```

## 5. Try it

Use the address that `npm run deploy` printed.

```sh
# Dry run: returns the data and the email's HTML. Saves nothing and sends nothing.
curl -X POST "https://search-console-email-report.YOUR-SUBDOMAIN.workers.dev/run?dryRun=true" \
  -H "Authorization: Bearer YOUR_ADMIN_SECRET"

# Real run: saves this week's numbers and sends the email.
curl -X POST "https://search-console-email-report.YOUR-SUBDOMAIN.workers.dev/run" \
  -H "Authorization: Bearer YOUR_ADMIN_SECRET"
```

## Good to know

- **Dates.** The report covers 28 days ending three days before the run. "wk" compares with the numbers saved about a week earlier, so it appears from the second week.
- **Sharp drops.** The last 7 days are compared with the 7 before. A warning needs a fall of more than 40% from at least 100 impressions. A fall in the last three days shows in the next report.
- **Schedule.** Cloudflare numbers weekdays 1 (Sunday) to 7 (Saturday), so use names such as `MON` in `crons`. Times are in UTC.
- **Indexed URLs.** Google no longer fills in the indexed count in its Sitemaps API. The report then shows the pages that appeared in search, such as `41+ / 114`: at least 41 are indexed.
- **More than about seven properties.** Each one takes six requests to Google. Check the subrequest limit of your Workers plan.
