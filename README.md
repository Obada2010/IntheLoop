# Connections Check-In

Local-only Chrome extension POC for staying on top of WhatsApp conversations that matter.

## Problem

Personal chats get buried behind group noise, delayed replies, and long gaps between meaningful catch-ups. The goal of this project is to test whether a quiet dashboard can help maintain important relationships without adding another noisy notification channel.

## POC Constraints

- WhatsApp only
- Local-only storage
- Chrome extension with an extension page dashboard
- Silent experience: no push notifications
- Badge count on the extension icon is allowed
- Browser automation via WhatsApp Web DOM scraping is acceptable for the POC

## Core User Value

The POC must prove both of these:

1. Short-term responsiveness: surface personal chats that likely need a reply.
2. Long-term relationship maintenance: surface top contacts who are overdue for a check-in.

If it does not improve both, it is not solving the full problem.

## MVP

### Needs Reply

Show personal chats where:

- there are unread incoming messages, or
- the latest incoming message is older than a reply threshold and there has been no later outgoing reply

### Catch Up

Show top contacts with a target cadence, defaulting to 14 days, with staggered due dates so all contacts do not appear on the same day.

### Contact Context

Each contact has:

- local notes
- manual overrides for group detection
- cadence setting
- pinning into the top-contacts pool

## Technical Direction

- `manifest.json`: Chrome extension manifest v3
- `src/content/`: WhatsApp Web scraper
- `src/background/`: persistence, scheduling, badge updates
- `src/dashboard/`: extension page UI
- `src/shared/`: types, heuristics, storage keys

## Key POC Tradeoff

There is no practical official API for reading a personal WhatsApp account. The fastest realistic path is scraping WhatsApp Web through a browser extension. This is fragile but acceptable for hypothesis testing.

## Success Criteria

Two-week self-test:

- most personal chats that need a reply are visible in one place
- top contacts do not drift beyond the chosen cadence
- the dashboard is useful enough to open daily without feeling like admin work

## Load The POC

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click `Load unpacked`
4. Select this project folder
5. Open `https://web.whatsapp.com/`
6. Click the extension icon to open the dashboard page

## Current State

The scaffold is implemented:

- manifest v3 extension shell
- background service worker with local storage and badge updates
- WhatsApp Web content scraper
- dashboard page with reply queue, catch-up queue, notes, cadence, and manual overrides

## Next Step

Validate the DOM scraping against your actual WhatsApp Web session and tighten selectors where needed.
