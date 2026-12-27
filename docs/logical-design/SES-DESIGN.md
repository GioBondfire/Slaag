# Amazon SES: design and set-up

How Slaag's emails leave through Amazon SES, how reports about them come back, and the script that sets it up.

**Status: proposed (2026-12-27).** The script has not run against a real AWS account yet. The app side is [built](NOTIFICATIONS-IMPLEMENTATION.md).

## Overview

```
 worker ──SendEmail──▶ configuration set ──▶ parent's mailbox
 (IAM user, only         slaag-production        From: …@mail.slaag.co.za
  from our server)            │
                              │ send, delivery, bounce, complaint, reject
                              ▼
                         SNS topic ──HTTPS, signed──▶ web app  /api/email-feedback
                              │ not taken after 30+ minutes, or refused
                              ▼
                         SQS queue (14 days) ──▶ alarm ──▶ email to you
                              └── "pnpm ses replay" ──▶ web app
```

| Part | What it does | Made by |
|---|---|---|
| Sending domain, one per brand | Proves emails are ours: DKIM, SPF through `bounce.<domain>`, DMARC | `sending-domain.yaml` |
| Configuration set, one per environment | Requires TLS and publishes the reports | `environment.yaml` |
| SNS topic | Carries reports to the web app. Only our configuration set may publish to it | `environment.yaml` |
| Queue for missed reports | Keeps what the app couldn't take | `environment.yaml` |
| IAM user | The worker's sign-in. It can only send, only from our domains and only from our server | both |
| Alarms | Missed reports, bounce rate from 2%, complaint rate from 0.1% (the limits Amazon recommends) | `environment.yaml` |
| DNS records, six per domain | In Cloudflare, by the script or by hand | `ses.ts` |

Email templates, retries, blocked addresses and unsubscribing stay in the app.

## Decisions

| # | Decision | Why | Instead of |
|---|---|---|---|
| E1 | **Region `eu-central-1`** (Frankfurt; owner, 2026-12-27) | Nearest to the server in Germany. Production access and domains are per region, so moving later means starting again | Cape Town (`af-south-1`) has SES too, but the server and all data are in Germany, so each email and report would travel there and back for nothing. Ireland: no advantage |
| E2 | **Send from `mail.slaag.co.za`**, not `slaag.co.za` | Its reputation and DMARC policy stay separate from the staff's normal mailboxes | The root domain: a nicer address, but problems spread both ways |
| E3 | **CloudFormation, run by a script** | AWS keeps the state and rolls back a failed change | Terraform: one more tool, and a state file to store |
| E4 | **One stack per environment and one per domain** | A new brand is one line in the config | One stack for everything |
| E5 | **SES's own suppression list is off** for our emails | Slaag decides whom to block (N21). SES's list would also stop essential emails after a complaint, and block an address again after staff unblock it (N34) | SES's default |
| E6 | **Reports are retried for over 30 minutes, then kept in a queue** | SNS gives up after about a minute by default, and at once on a 403. A lost report leaves an email's outcome unknown | SNS's default |
| E7 | **TLS required** | Emails carry sign-in links. A mailbox without TLS gets a bounce | TLS when possible |
| E8 | **An access key that works only from our server** | Hetzner has no AWS roles. A stolen key is useless elsewhere | IAM Roles Anywhere: needs our own certificate authority |
| E9 | **Staging may email only listed addresses**, enforced by AWS | Both environments share one account and its reputation | A second AWS account: stronger, more to manage. Possible later, as the config names its account |
| E10 | **DMARC starts at `none`**, then `quarantine`, then `reject` | A mistake in the first weeks must not lose emails | `reject` from day one |
| E11 | **Shared IP addresses** | A dedicated one needs far more volume to earn a reputation | Dedicated IPs, for a monthly fee |
| E12 | **Missed reports stay in the queue for 14 days**, encrypted (owner, 2026-12-27) | Time to repair a fault. **Accepted exception to N21:** they name email addresses, and deleting an account doesn't clear them | A shorter time |

## Setting it up

You need:

- an AWS account, and the AWS CLI signed in to it as an administrator (not as root)
- this repository with `pnpm install` done
- optional: a Cloudflare API token with "Edit zone DNS" for `slaag.co.za`, in `CLOUDFLARE_API_TOKEN`. Without it the script prints the records for you to add.

**1. Fill in the config.** It holds no secrets, so commit it.

```bash
cp infra/ses/production.example.json infra/ses/production.json
```

**2. Create everything.** The script shows what it will do and asks first. It can be run again at any time.

```bash
pnpm ses up infra/ses/production.json
```

**3. Click the link** in Amazon's email to your alert address. Without it no alarm reaches you.

**4. Check that the domain is verified.** This usually takes minutes, at most 72 hours.

```bash
pnpm ses status infra/ses/production.json
```

**5. Ask for production access,** once slaag.co.za is live. Until then SES only sends to addresses you verified, 200 a day.

```bash
pnpm ses request-production infra/ses/production.json
```

**6. Create the worker's key.** Put it and the settings printed by `up` in the app's secrets. `NOTIFICATIONS_SENDERS` must use the new domain, for example `Slaag <boodskappe@mail.slaag.co.za>`, with a `replyTo` that someone reads: `mail.slaag.co.za` receives nothing.

```bash
pnpm ses key infra/ses/production.json
```

**7. In Cloudflare, let SNS through.** Skip bot protection and challenges for `/api/email-feedback`. The app checks the signature itself. On staging, also exempt it from the password.

**8. Deploy the app, then connect the reports.**

```bash
pnpm ses connect infra/ses/production.json
```

**9. Test** with Amazon's simulator and a mailbox of your own (verify it in SES first if production access is still pending).

```bash
pnpm ses test infra/ses/production.json you@example.com
```

This sends with your own sign-in. The worker's key and our delivery ID are only tested by a real email from the worker: once the sign-up screens exist, sign up and check that the delivery is recorded as sent.

Staging is the same with `staging.example.json`.

### Later

| When | Do |
|---|---|
| After two weeks without problems | Set `dmarc` to `quarantine`, later to `reject`, and run `pnpm ses dns …` |
| New brand | Add its domain to `domains`, run `up`, add its sender to `NOTIFICATIONS_SENDERS` |
| Server gets a new address | Add it to `serverAddresses` and run `up` **before** the move, or sending stops |
| Alarm: missed reports | Fix the cause, then `pnpm ses replay …` within 14 days |
| New key | `pnpm ses key …`, deploy, then delete the old one with the command it prints |

### Draft reply to Amazon

Amazon often asks how you send before it grants access:

> Slaag is a learning platform for primary-school learners in South Africa. We only email parents who created an account and verified their address, and our own staff. We send account emails (address verification, password reset), billing notices and one optional weekly progress summary, which has a one-click unsubscribe. We never buy or import address lists. Bounces and complaints reach our application through SNS: a hard bounce blocks the address at once, and after a complaint we send only essential account emails. We expect about [number] emails a day at launch, up to [number] at peak. Example emails are attached.

Attach a few from the gallery (`pnpm --filter @slaag/notification-templates gallery`).

## Cost

About $0.10 per 1,000 emails. At this volume the rest should cost less than $1 a month.

## Open points

1. **Not tried on real AWS:** whether a missed report can be replayed with its signature intact. If not, the app refuses it and it stays in the queue.
2. **With few emails the bounce alarm is jumpy:** one bounce in 50 is already 2%.
