# Open Questions

These are no longer blockers for the initial POC, but they will matter soon.

## Product

- What counts as a meaningful interaction for catch-up: any message, only outgoing messages, or also calls?
- Should archived chats be ignored?
- Should muted chats still count toward drift?

## Technical

- Can WhatsApp Web selectors provide a stable enough group signal without opening each chat?
- Is `chrome.storage.local` sufficient, or should the dashboard use IndexedDB from day one?
- Should scans run only while the WhatsApp tab is focused, or also while it is open in the background?

## UX

- Do we need a dismissed state distinct from resolved?
- Is the badge count just `needs reply`, or `needs reply + catch up due`?
