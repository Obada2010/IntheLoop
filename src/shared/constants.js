const STORAGE_KEY = "connections-checkin-state";
const DASHBOARD_PATH = "src/dashboard/dashboard.html";
const DEFAULT_CADENCE_DAYS = 14;
const DEFAULT_TOP_CONTACTS = 10;
const REPLY_THRESHOLD_HOURS = 24;
const SCRAPE_INTERVAL_MS = 5 * 60 * 1000;
const MAX_DEEP_SCAN_CHATS = 12;

const EMPTY_STATE = {
  contacts: {},
  snapshots: {},
  meta: {
    lastScrapedAt: null,
    lastOpenedDashboardAt: null,
    lastScrapeSource: null
  }
};

if (typeof globalThis !== "undefined") {
  globalThis.ConnectionsCheckInConstants = {
    STORAGE_KEY,
    DASHBOARD_PATH,
    DEFAULT_CADENCE_DAYS,
    DEFAULT_TOP_CONTACTS,
    REPLY_THRESHOLD_HOURS,
    SCRAPE_INTERVAL_MS,
    MAX_DEEP_SCAN_CHATS,
    EMPTY_STATE
  };
}

export {
  STORAGE_KEY,
  DASHBOARD_PATH,
  DEFAULT_CADENCE_DAYS,
  DEFAULT_TOP_CONTACTS,
  REPLY_THRESHOLD_HOURS,
  SCRAPE_INTERVAL_MS,
  MAX_DEEP_SCAN_CHATS,
  EMPTY_STATE
};
