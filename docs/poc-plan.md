# POC Plan

## Product Thesis

People do not necessarily need another messaging app. They need a way to notice neglected conversations and relationship drift without being drowned by the primary inbox.

This POC is not trying to replace WhatsApp. It is trying to become a thin layer of awareness over WhatsApp.

## What We Are Testing

### Hypothesis

If personal WhatsApp conversations are separated from group noise and surfaced through two queues, users will maintain relationships more consistently:

- `Needs reply`: active conversations waiting on the user
- `Catch up`: important people who have gone quiet for too long

### What Would Falsify It

- the dashboard feels like bookkeeping rather than relief
- surfacing the queues does not change reply behavior
- the context shown is too thin to help restart conversations

## Scope Decisions

### In Scope

- WhatsApp Web scraping
- local persistence
- notes per contact
- top-contacts list
- cadence rules
- staggered catch-up scheduling
- badge count

### Out of Scope

- cloud sync
- multi-device consistency
- sending messages directly
- AI summarization
- support for Instagram, iMessage, Signal, or email
- polished production-grade DOM extraction

## Data Model

### Contact

- `chatId`
- `displayName`
- `isGroup`
- `isPinned`
- `cadenceDays`
- `staggerOffsetDays`
- `notes`
- `manualRelationshipPriority`
- `lastInboundAt`
- `lastOutboundAt`
- `lastSnippet`
- `unreadCount`
- `lastSyncedAt`

### Derived Fields

- `needsReply`
- `needsReplyReason`
- `nextCatchUpAt`
- `catchUpStatus`

## Heuristics

### Group Detection

Prefer, in order:

1. WhatsApp Web structural markers for group chats
2. participant-count or group-icon detection in opened chat metadata
3. manual user override

### Needs Reply

Flag a chat if:

- it is not a group
- it has recent inbound activity
- there is no later outbound reply

Likely first implementation:

- unread count greater than zero, or
- `lastInboundAt` exists and `lastOutboundAt` is missing or older than `lastInboundAt` by at least 24 hours

### Catch Up

Flag a chat if:

- it is pinned as a top contact
- today is on or after `nextCatchUpAt`

`nextCatchUpAt` is computed from:

- the most recent meaningful interaction timestamp
- the contact cadence
- a stagger offset so contacts spread naturally across the calendar

## Architecture

### Content Script

Responsibilities:

- detect if the current page is WhatsApp Web
- scrape the visible chat list periodically
- capture chat metadata from the sidebar
- open a bounded number of chats to fetch deeper metadata if needed
- send normalized chat snapshots to the background service worker

### Background Service Worker

Responsibilities:

- persist contact and chat snapshots in local extension storage
- compute derived queues
- update the action badge count
- respond to dashboard queries

### Dashboard Page

Responsibilities:

- show `Needs reply` and `Catch up` queues
- allow notes and manual overrides
- allow cadence editing
- expose sync status and basic troubleshooting

## Build Order

1. Extension manifest and base file structure
2. Shared types and storage contract
3. Content script able to detect and scrape WhatsApp sidebar entries
4. Background worker persistence and queue derivation
5. Dashboard page with read-only lists
6. Contact editing: notes, cadence, pinning, overrides
7. Top-N deeper scan for outbound timestamps

## Risks

### DOM Fragility

WhatsApp Web changes class names and structure frequently. Selector strategy must favor stable attributes and fallback queries.

### Background Scan Cost

Auto-opening chats can be slow or visually disruptive. Keep the initial scan bounded and rate-limited.

### False Positives

Unread does not always mean a reply is needed. The first version should expose dismissal and snooze actions quickly.
