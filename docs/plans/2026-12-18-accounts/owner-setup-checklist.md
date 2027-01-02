# What only the owner can set up for the accounts plan (proposed)

> **Do not follow the Supabase steps.** The owner reopened the choice of backend on 2026-12-31, and no backend is chosen. Create no Supabase project or key for this plan until the owner has chosen.

Run 1 of [the modernization run](../2026-12-13-modernization-run.md) needed none of this, and it was released as version 0.7.0 on 2026-12-21. Step 0 was the one step worth doing before that release, because it can move where browsers keep autosaved maps. [The accounts plan](../2026-12-18-accounts.md) (proposed) can be built without it, but then real sign-in stays "built, not proven". Each step below says what it unlocks.

The outside services change their screens often. The names of buttons may differ from what is written here. The addresses to enter do not.

**Never paste a secret into the repository, an issue, a pull request or a chat with an agent.** Secrets go into the Supabase dashboard or into GitHub's environment secrets, and nowhere else.

## 0. Settle the editor's address (15 minutes)

- **Unlocks.** Sign-in that can work at all. This is OD-16 (the editor's address) in the plan.
- Today the live site answers on `http://` without redirecting to `https://`. A sign-in begun there cannot finish.
- Today the site shares its host name with five other prisant-labs project sites. A sign-in session sits in browser storage that all of them can read.
- Note added 2026-12-22: HTTPS is enforced since that day, so `http://` now redirects to `https://`. If you choose to stay, that step is already done. Staying or moving is still your choice.
- If you choose the editor's own address: add the DNS record your domain host asks for, set the custom domain in this repository's Pages settings, and tick "Enforce HTTPS" when GitHub offers it.
- If you choose to stay: find where "Enforce HTTPS" is set for the organization's site, and turn it on.
- Either way, autosaved maps and preferences stored under an `http://` address or an old host name stay behind. Saved files are not affected.
- Do this before step 6, because step 6 records the address.

## 1. Check the container runtime (10 minutes)

- **Unlocks.** Database tests on this PC in seconds, not minutes on CI.
- Podman 5.8.3 is already installed, with its WSL machine.
- Stage R2.0 (start line) runs `supabase start` on it. If that fails, the database tests run on CI only, and nothing else changes.
- You do not need Docker Desktop.

## 2. Create the staging Supabase project (15 minutes)

- **Unlocks.** Real sign-in by email, and your own hand checks.
- Create one project on the free plan. Choose the region closest to you. This choice is item 6 of the privacy list in the plan's section 3.7.
- Write down the project reference. It is the first part of the project's address.
- In GitHub, create an environment named `staging`. Add the database password and a Supabase access token as environment secrets.
- Add the project's address and its publishable key as environment variables. They are public by design.
- Do not create the production project yet. It comes with OD-14 (turning the switches on).

## 3. Choose an email provider and add its DNS records (30 minutes)

- **Unlocks.** Sign-in emails to real addresses. Without it, Supabase sends only to members of your own project.
- This is OD-5 (email provider). Check the provider's current price page before you sign up.
- The provider gives you DNS records for your sending domain. Add them where your domain's DNS is managed.
- Enter the provider's SMTP details in the Supabase dashboard, under the project's authentication settings.
- Under the recommended answer to OD-17 (email code or link), the email shows a six-digit code and no sign-in link. Stage R2.3 (sign-in) edits the two templates.

## 4. Create the Google sign-in app (15 minutes)

- **Unlocks.** A proven "Continue with Google".
- In Google's developer console, create an OAuth client of the type "Web application".
- Authorized redirect address: `https://<project-ref>.supabase.co/auth/v1/callback`.
- Paste the client id and the client secret into the Supabase dashboard, under the Google provider.
- The consent screen will show the Supabase address. OD-15 (custom sign-in domain) explains the alternative.

## 5. Create the Discord sign-in app (10 minutes)

- **Unlocks.** A proven "Continue with Discord".
- In Discord's developer portal, create an application.
- Redirect address: `https://<project-ref>.supabase.co/auth/v1/callback`.
- Paste the client id and the client secret into the Supabase dashboard, under the Discord provider.

## 6. Set the addresses Supabase may redirect to (5 minutes)

In the Supabase dashboard, under the authentication address settings:

| Setting | Value |
|---|---|
| Site URL | `https://projects.prisantlabs.com/ttrpg-five-foot-step/` with the final slash, or the new address from step 0 |
| Redirect URLs | The same site address |
| Redirect URLs, added in Run 3 | `fivefootstep://auth/callback`, if OD-11 (identifier and scheme) keeps that name |

Stage R2.3 (sign-in) lists the local development addresses to add.

## 7. The hand checks you will be asked to do

Stage R2.3 gives you a short list. Each line is one action and what you should see.

1. Sign in with Google on the live site with the override on.
2. Sign in with Discord the same way.
3. Ask for an email code at a real address, and type it in.
4. Start a sign-in with an unsaved map open, and see the map still there afterwards.
5. Open a map file, change nothing, start a sign-in at once, and see the same map afterwards.
6. Type the site's address with `http://`, and see the browser land on `https://`.

## If you skip a step

| Skipped | What the accounts work marks "built, not proven" |
|---|---|
| Step 0 | All real sign-in on the live site |
| Step 2 | All real sign-in, and sync against a real project |
| Step 3 | Email to real addresses. The automated email test on local Supabase still runs. |
| Step 4 | Google sign-in |
| Step 5 | Discord sign-in |
