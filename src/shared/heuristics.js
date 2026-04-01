import {
  DEFAULT_CADENCE_DAYS,
  DEFAULT_TOP_CONTACTS,
  REPLY_THRESHOLD_HOURS
} from "./constants.js";
import {
  addDays,
  hoursToMs,
  startOfDay
} from "./time.js";

export function normalizeContact(existingContact, snapshot) {
  const contact = existingContact || {};
  return {
    chatId: snapshot.chatId,
    displayName: contact.displayName || snapshot.displayName,
    isGroupOverride: typeof contact.isGroupOverride === "boolean" ? contact.isGroupOverride : null,
    isPinned: typeof contact.isPinned === "boolean" ? contact.isPinned : false,
    cadenceDays: Number.isFinite(contact.cadenceDays) ? contact.cadenceDays : DEFAULT_CADENCE_DAYS,
    staggerOffsetDays: Number.isFinite(contact.staggerOffsetDays)
      ? contact.staggerOffsetDays
      : computeStaggerOffset(snapshot.chatId),
    notes: contact.notes || "",
    snoozedUntil: contact.snoozedUntil || null,
    dismissedReplyAt: contact.dismissedReplyAt || null,
    lastReviewedAt: contact.lastReviewedAt || null
  };
}

export function computeDashboardState(state) {
  const contacts = Object.values(state.contacts || {});
  const snapshots = state.snapshots || {};

  const mergedContacts = contacts
    .map((contact) => {
      const snapshot = snapshots[contact.chatId];
      return enrichContact(contact, snapshot);
    })
    .filter(Boolean);

  const needsReply = mergedContacts
    .filter((contact) => contact.needsReply)
    .sort((a, b) => (b.lastInboundAt || 0) - (a.lastInboundAt || 0));

  const catchUp = mergedContacts
    .filter((contact) => contact.catchUpDue)
    .sort((a, b) => (a.nextCatchUpAt || Number.MAX_SAFE_INTEGER) - (b.nextCatchUpAt || Number.MAX_SAFE_INTEGER));

  return {
    contacts: mergedContacts,
    needsReply,
    catchUp,
    summary: {
      trackedContacts: mergedContacts.filter((contact) => !contact.isGroup).length,
      pinnedContacts: mergedContacts.filter((contact) => contact.isPinned).length,
      needsReplyCount: needsReply.length,
      catchUpCount: catchUp.length
    }
  };
}

export function selectTopContacts(contacts) {
  return contacts
    .filter((contact) => !contact.isGroup)
    .sort((a, b) => scoreContact(b) - scoreContact(a))
    .slice(0, DEFAULT_TOP_CONTACTS);
}

function scoreContact(contact) {
  const pinnedScore = contact.isPinned ? 500 : 0;
  const unreadScore = Math.min(contact.unreadCount || 0, 10) * 20;
  const recencyScore = contact.lastInboundAt ? Math.max(0, 30 - ageInDays(contact.lastInboundAt)) : 0;
  return pinnedScore + unreadScore + recencyScore;
}

function enrichContact(contact, snapshot) {
  if (!snapshot) {
    return null;
  }

  const isGroup = typeof contact.isGroupOverride === "boolean"
    ? contact.isGroupOverride
    : Boolean(snapshot.isGroup);

  const unreadCount = snapshot.unreadCount || 0;
  const lastInboundAt = snapshot.lastInboundAt || snapshot.lastActivityAt || null;
  const lastOutboundAt = snapshot.lastOutboundAt || null;
  const snoozed = contact.snoozedUntil && contact.snoozedUntil > Date.now();

  const needsReply = !isGroup && !snoozed && computeNeedsReply({
    unreadCount,
    lastInboundAt,
    lastOutboundAt,
    dismissedReplyAt: contact.dismissedReplyAt
  });

  const interactionAnchor = Math.max(lastInboundAt || 0, lastOutboundAt || 0, contact.lastReviewedAt || 0);
  const nextCatchUpAt = addDays(
    startOfDay(interactionAnchor || Date.now()),
    contact.cadenceDays + contact.staggerOffsetDays
  );

  return {
    ...contact,
    ...snapshot,
    isGroup,
    unreadCount,
    lastInboundAt,
    lastOutboundAt,
    needsReply,
    nextCatchUpAt,
    catchUpDue: !isGroup && contact.isPinned && !snoozed && nextCatchUpAt <= Date.now()
  };
}

function computeNeedsReply({ unreadCount, lastInboundAt, lastOutboundAt, dismissedReplyAt }) {
  if (unreadCount > 0) {
    return true;
  }

  if (!lastInboundAt) {
    return false;
  }

  if (dismissedReplyAt && dismissedReplyAt >= lastInboundAt) {
    return false;
  }

  if (!lastOutboundAt) {
    return Date.now() - lastInboundAt >= hoursToMs(REPLY_THRESHOLD_HOURS);
  }

  return lastInboundAt > lastOutboundAt && Date.now() - lastInboundAt >= hoursToMs(REPLY_THRESHOLD_HOURS);
}

function computeStaggerOffset(chatId) {
  const hash = Array.from(chatId).reduce((total, character) => total + character.charCodeAt(0), 0);
  return hash % 5;
}

function ageInDays(timestamp) {
  return Math.floor((Date.now() - timestamp) / (24 * 60 * 60 * 1000));
}
