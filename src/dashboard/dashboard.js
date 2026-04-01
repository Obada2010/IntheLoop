import { formatRelativeDate } from "../shared/time.js";

const summaryCards = document.querySelector("#summary-cards");
const needsReplyList = document.querySelector("#needs-reply-list");
const catchUpList = document.querySelector("#catch-up-list");
const contactsGrid = document.querySelector("#contacts-grid");
const syncMeta = document.querySelector("#sync-meta");
const refreshButton = document.querySelector("#refresh-button");

refreshButton.addEventListener("click", () => {
  void loadDashboardState();
});

void loadDashboardState();

async function loadDashboardState() {
  const response = await chrome.runtime.sendMessage({ type: "GET_DASHBOARD_STATE" });
  if (!response?.ok) {
    renderError(response?.error || "Could not load dashboard state.");
    return;
  }

  renderDashboard(response.payload);
}

function renderDashboard(payload) {
  renderSummary(payload.summary);
  renderQueue(needsReplyList, payload.needsReply, "No personal chats are waiting for a reply.");
  renderQueue(catchUpList, payload.catchUp, "No pinned contacts are overdue for a check-in.");
  renderContacts(payload.contacts, payload.meta);
}

function renderSummary(summary) {
  const cards = [
    ["Needs reply", summary.needsReplyCount],
    ["Catch up", summary.catchUpCount],
    ["Tracked contacts", summary.trackedContacts],
    ["Pinned contacts", summary.pinnedContacts]
  ];

  summaryCards.replaceChildren(...cards.map(([label, value]) => {
    const node = document.querySelector("#summary-card-template").content.firstElementChild.cloneNode(true);
    node.querySelector(".summary-label").textContent = label;
    node.querySelector(".summary-value").textContent = String(value);
    return node;
  }));
}

function renderQueue(container, items, emptyLabel) {
  if (!items.length) {
    container.replaceChildren(createEmptyState(emptyLabel));
    return;
  }

  const nodes = items.map((contact) => {
    const node = document.querySelector("#queue-item-template").content.firstElementChild.cloneNode(true);
    node.querySelector(".queue-title").textContent = contact.displayName;
    node.querySelector(".queue-pill").textContent = contact.unreadCount > 0 ? "Unread" : "Due";
    node.querySelector(".queue-snippet").textContent = contact.lastSnippet || contact.notes || "No context stored yet.";
    node.querySelector(".queue-meta").textContent = buildQueueMeta(contact);
    node.querySelector(".review-button").addEventListener("click", () => {
      void markReviewed(contact.chatId);
    });
    return node;
  });

  container.replaceChildren(...nodes);
}

function renderContacts(contacts, meta) {
  if (!contacts.length) {
    contactsGrid.replaceChildren(createEmptyState("Open WhatsApp Web in Chrome and let the extension scrape your chat list."));
    syncMeta.textContent = buildSyncMeta(meta);
    return;
  }

  syncMeta.textContent = buildSyncMeta(meta, Math.max(...contacts.map((contact) => contact.lastSyncedAt || 0)));

  const nodes = contacts.map((contact) => {
    const node = document.querySelector("#contact-card-template").content.firstElementChild.cloneNode(true);
    node.querySelector(".contact-name").textContent = contact.displayName;
    node.querySelector(".contact-meta").textContent = [
      contact.isGroup ? "Group" : "Personal",
      contact.unreadCount ? `${contact.unreadCount} unread` : "No unread",
      contact.lastActivityAt ? `Active ${formatRelativeDate(contact.lastActivityAt)}` : "No activity timestamp"
    ].join(" | ");

    const pinInput = node.querySelector(".pin-input");
    const cadenceInput = node.querySelector(".cadence-input");
    const groupInput = node.querySelector(".group-input");
    const notesInput = node.querySelector(".notes-input");

    pinInput.checked = Boolean(contact.isPinned);
    cadenceInput.value = String(contact.cadenceDays || 14);
    groupInput.value = contact.isGroupOverride === null ? "auto" : String(contact.isGroupOverride);
    notesInput.value = contact.notes || "";

    node.querySelector(".save-button").addEventListener("click", () => {
      void saveContact({
        chatId: contact.chatId,
        isPinned: pinInput.checked,
        cadenceDays: Number(cadenceInput.value) || 14,
        isGroupOverride: groupInput.value === "auto" ? null : groupInput.value === "true",
        notes: notesInput.value.trim()
      });
    });

    return node;
  });

  contactsGrid.replaceChildren(...nodes);
}

async function saveContact(payload) {
  const response = await chrome.runtime.sendMessage({
    type: "UPDATE_CONTACT",
    payload
  });
  if (response?.ok) {
    renderDashboard(response.payload);
  }
}

async function markReviewed(chatId) {
  const response = await chrome.runtime.sendMessage({
    type: "MARK_REVIEWED",
    payload: { chatId }
  });
  if (response?.ok) {
    renderDashboard(response.payload);
  }
}

function buildQueueMeta(contact) {
  if (contact.unreadCount > 0) {
    return `${contact.unreadCount} unread | Active ${formatRelativeDate(contact.lastActivityAt || contact.lastInboundAt)}`;
  }

  if (contact.nextCatchUpAt) {
    return `Catch-up overdue | Last active ${formatRelativeDate(contact.lastActivityAt || contact.lastInboundAt || contact.lastOutboundAt)}`;
  }

  return "No additional metadata";
}

function createEmptyState(label) {
  const div = document.createElement("div");
  div.className = "empty-state";
  div.textContent = label;
  return div;
}

function renderError(message) {
  needsReplyList.replaceChildren(createEmptyState(message));
  catchUpList.replaceChildren(createEmptyState(message));
  contactsGrid.replaceChildren(createEmptyState(message));
}

function buildSyncMeta(meta, lastSyncedAt = 0) {
  const status = meta?.scraperStatus;
  const parts = [];

  if (lastSyncedAt) {
    parts.push(`Last sync ${formatRelativeDate(lastSyncedAt)}`);
  } else {
    parts.push("No chats synced yet");
  }

  if (status?.phase) {
    parts.push(`Scraper: ${status.phase}`);
  }

  if (status?.detail) {
    parts.push(status.detail);
  }

  return parts.join(" | ");
}
