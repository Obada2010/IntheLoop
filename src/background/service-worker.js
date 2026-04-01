import {
  DASHBOARD_PATH,
  EMPTY_STATE,
  STORAGE_KEY
} from "../shared/constants.js";
import {
  computeDashboardState,
  normalizeContact,
  selectTopContacts
} from "../shared/heuristics.js";

chrome.runtime.onInstalled.addListener(async () => {
  const state = await getState();
  await setState(state);
  await refreshBadge(state);
});

chrome.action.onClicked.addListener(async () => {
  const dashboardUrl = chrome.runtime.getURL(DASHBOARD_PATH);
  const [existingTab] = await chrome.tabs.query({ url: dashboardUrl });

  if (existingTab?.id) {
    await chrome.tabs.update(existingTab.id, { active: true });
    return;
  }

  await chrome.tabs.create({ url: dashboardUrl });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void handleMessage(message, sender)
    .then((payload) => sendResponse({ ok: true, payload }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));

  return true;
});

async function handleMessage(message, sender) {
  switch (message?.type) {
    case "UPSERT_CHAT_SNAPSHOTS":
      return upsertChatSnapshots(message.payload, sender);
    case "SCRAPER_STATUS":
      return updateScraperStatus(message.payload, sender);
    case "GET_DASHBOARD_STATE":
      return getDashboardState();
    case "UPDATE_CONTACT":
      return updateContact(message.payload);
    case "MARK_REVIEWED":
      return markReviewed(message.payload);
    default:
      throw new Error(`Unknown message type: ${message?.type}`);
  }
}

async function upsertChatSnapshots(payload, sender) {
  const state = await getState();
  const receivedAt = Date.now();

  for (const snapshot of payload.snapshots || []) {
    state.snapshots[snapshot.chatId] = {
      ...state.snapshots[snapshot.chatId],
      ...snapshot,
      sourceTabId: sender.tab?.id || null,
      lastSyncedAt: receivedAt
    };
    state.contacts[snapshot.chatId] = normalizeContact(state.contacts[snapshot.chatId], snapshot);
  }

  const dashboard = computeDashboardState(state);
  for (const contact of selectTopContacts(dashboard.contacts)) {
    state.contacts[contact.chatId].isPinned = true;
  }

  state.meta.lastScrapedAt = receivedAt;
  state.meta.lastScrapeSource = payload.source || "content-script";

  await setState(state);
  await refreshBadge(state);
  return {
    ...computeDashboardState(state),
    meta: state.meta
  };
}

async function getDashboardState() {
  const state = await getState();
  state.meta.lastOpenedDashboardAt = Date.now();
  await setState(state);
  await refreshBadge(state);
  return {
    ...computeDashboardState(state),
    meta: state.meta
  };
}

async function updateContact(payload) {
  const state = await getState();
  const existing = state.contacts[payload.chatId];
  const snapshot = state.snapshots[payload.chatId];

  if (!existing || !snapshot) {
    throw new Error("Cannot update a contact that has not been scraped yet.");
  }

  state.contacts[payload.chatId] = {
    ...normalizeContact(existing, snapshot),
    ...payload
  };

  await setState(state);
  await refreshBadge(state);
  return {
    ...computeDashboardState(state),
    meta: state.meta
  };
}

async function markReviewed(payload) {
  const state = await getState();
  const existing = state.contacts[payload.chatId];
  const snapshot = state.snapshots[payload.chatId];

  if (!existing || !snapshot) {
    throw new Error("Cannot mark review for an unknown contact.");
  }

  state.contacts[payload.chatId] = {
    ...normalizeContact(existing, snapshot),
    lastReviewedAt: Date.now(),
    dismissedReplyAt: Date.now()
  };

  await setState(state);
  await refreshBadge(state);
  return {
    ...computeDashboardState(state),
    meta: state.meta
  };
}

async function updateScraperStatus(payload, sender) {
  const state = await getState();
  state.meta.scraperStatus = {
    ...payload,
    tabId: sender.tab?.id || null
  };
  await setState(state);
  return { received: true };
}

async function refreshBadge(state) {
  const dashboard = computeDashboardState(state);
  const badgeCount = dashboard.summary.needsReplyCount + dashboard.summary.catchUpCount;
  await chrome.action.setBadgeText({ text: badgeCount ? String(badgeCount) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#8a2f16" });
}

async function getState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return mergeState(stored[STORAGE_KEY]);
}

async function setState(state) {
  await chrome.storage.local.set({
    [STORAGE_KEY]: mergeState(state)
  });
}

function mergeState(state) {
  return {
    contacts: {
      ...EMPTY_STATE.contacts,
      ...(state?.contacts || {})
    },
    snapshots: {
      ...EMPTY_STATE.snapshots,
      ...(state?.snapshots || {})
    },
    meta: {
      ...EMPTY_STATE.meta,
      scraperStatus: null,
      ...(state?.meta || {})
    }
  };
}
