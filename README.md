# LemonSqueezy Exit Kit

LemonSqueezy Exit Kit helps indie SaaS and app developers migrate off Lemon Squeezy ahead of its shutdown without rewriting their billing stack from scratch. It provides a migration CLI and Next.js web wizard that export products, active subscribers, and license keys via the Lemon Squeezy API and generate target-provider import scripts plus a drop-in webhook payload adapter for Creem.io, Polar, or Paddle.

## Source & Inspiration

- Original problem discussion: [Reddit r/SaaS thread](https://www.reddit.com/r/SaaS/comments/1yetjmo/lemon_squeezy_is_shutting_down_so_i_decided_to/)

## Local Setup

```bash
git clone https://github.com/shantanusharma-22/lemonsqueezy-exit-kit.git
cd lemonsqueezy-exit-kit
npm install

# Start the web migration wizard
npm run dev

# Or run the CLI
npm run cli -- --help
```

Open [http://localhost:3000](http://localhost:3000) for the web wizard.

## MVP Scope

### In Scope
- Read-only Lemon Squeezy API exporter for products/variants, active subscribers, and license keys into a canonical JSON snapshot.
- CLI (`exitkit export` / `exitkit generate`) and Next.js web wizard for snapshot inspection and product tier mapping.
- Generated import scripts for Creem.io, Polar, and Paddle.
- Drop-in TypeScript webhook adapter normalizing target provider events into Lemon Squeezy event shapes.

### Out of Scope (Post-MVP)
- Automated transfer of raw payment card tokens (handled via customer re-checkout or MoR-assisted migration).
- Historical invoice PDF archiving or tax filing exports.
- Hosted SaaS runner that stores API keys server-side.
