const SCRAPE_INTERVAL_MS = 5 * 60 * 1000;
const MAX_DEEP_SCAN_CHATS = 12;

let intervalTimer = null;
let debounceTimer = null;
let lastScrapeSignature = "";

bootstrap();

function bootstrap() {
  if (!location.hostname.includes("web.whatsapp.com")) {
    return;
  }

  reportStatus("booting", "Content script loaded on WhatsApp Web.");

  waitForSidebar()
    .then(() => {
      reportStatus("ready", "Chat list detected.");
      scheduleScrapes();
      observeSidebarMutations();
    })
    .catch((error) => {
      reportStatus("waiting", error.message);
      window.setTimeout(bootstrap, 3000);
    });
}

function waitForSidebar() {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const poller = window.setInterval(() => {
      const sidebar = findChatList();
      if (sidebar) {
        window.clearInterval(poller);
        resolve(sidebar);
        return;
      }

      if (Date.now() - startedAt > 20000) {
        window.clearInterval(poller);
        reject(new Error("Timed out waiting for WhatsApp sidebar."));
      }
    }, 1000);
  });
}

function scheduleScrapes() {
  void scrapeAndSync("initial");
  intervalTimer = window.setInterval(() => {
    void scrapeAndSync("interval");
  }, SCRAPE_INTERVAL_MS);
}

function observeSidebarMutations() {
  const sidebar = findChatList();
  if (!sidebar) {
    return;
  }

  const observer = new MutationObserver(() => {
    if (debounceTimer) {
      window.clearTimeout(debounceTimer);
    }

    debounceTimer = window.setTimeout(() => {
      void scrapeAndSync("mutation");
    }, 1200);
  });

  observer.observe(sidebar, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

async function scrapeAndSync(source) {
  const snapshots = scrapeChatRows();
  if (!snapshots.length) {
    reportStatus("empty", buildEmptyDiagnostics());
    return;
  }

  await enrichRecentChats(snapshots.slice(0, MAX_DEEP_SCAN_CHATS));

  const signature = JSON.stringify(
    snapshots.map((snapshot) => [
      snapshot.chatId,
      snapshot.unreadCount,
      snapshot.lastActivityRaw,
      snapshot.lastSnippet
    ])
  );

  if (signature === lastScrapeSignature && source !== "initial") {
    return;
  }

  lastScrapeSignature = signature;
  await sendRuntimeMessage({
    type: "UPSERT_CHAT_SNAPSHOTS",
    payload: {
      source,
      snapshots
    }
  });
  reportStatus("synced", `Synced ${snapshots.length} chats from ${source}.`);
}

function scrapeChatRows() {
  const sidebar = findChatList();
  const structuralSelectors = [
    '[role="listitem"]',
    '[data-testid="cell-frame-container"]',
    '[data-testid="chat-list-item"]',
    '[data-testid="cell-frame-title"]'
  ];

  const structuralCandidates = structuralSelectors.flatMap((selector) =>
    Array.from((sidebar || document).querySelectorAll(selector))
  );

  const titleAnchoredCandidates = sidebar
    ? Array.from(sidebar.querySelectorAll("[title]"))
        .map((element) => element.closest('div[role="button"], div[tabindex], a[href], li, div'))
    : [];

  const rows = dedupeElements([...structuralCandidates, ...titleAnchoredCandidates])
    .map((element) => normalizeChatRowElement(element, sidebar))
    .filter((element) => isValidChatRow(element, sidebar));

  if (!rows.length) {
    window.__connectionsCheckinCandidateRowCount = 0;
  } else {
    window.__connectionsCheckinCandidateRowCount = rows.length;
  }

  return rows
    .map((row, index) => scrapeChatRow(row, index))
    .filter(Boolean);
}

function scrapeChatRow(row, index) {
  const titleElement = row.querySelector('[data-testid="cell-frame-title"] [dir="auto"]')
    || row.querySelector('[dir="auto"][title]')
    || row.querySelector("[title]");
  const displayName = titleElement?.getAttribute("title")?.trim() || titleElement?.textContent?.trim();
  if (!displayName) {
    return null;
  }

  const anchor = row.querySelector("a[href]");
  const href = anchor?.getAttribute("href") || "";
  const dataId = row.getAttribute("data-id") || row.dataset?.id || "";
  const chatId = href || dataId || `row-${index}-${displayName}`;

  const snippetElement = row.querySelector('[data-testid="cell-frame-secondary"] [dir="ltr"]')
    || row.querySelector('[data-testid="cell-frame-secondary"] [dir="auto"]')
    || row.querySelector('[data-testid="msg-meta"]')?.parentElement?.parentElement?.querySelector('[dir="ltr"], [dir="auto"]')
    || row.querySelector('span[title]:not([data-testid])');
  const lastSnippet = snippetElement?.textContent?.trim() || "";

  const unreadElement = row.querySelector('[aria-label*="unread"]')
    || row.querySelector('[data-testid="icon-unread-count"]')
    || Array.from(row.querySelectorAll("span")).find((element) => /^\d+$/.test(element.textContent?.trim() || ""));
  const unreadCount = Number(unreadElement?.textContent?.trim() || 0) || 0;

  const timeElement = row.querySelector('[data-testid="cell-frame-secondary"] [dir="auto"]')
    || row.querySelector('[data-testid="msg-meta"]')
    || Array.from(row.querySelectorAll("span")).find((element) =>
      Boolean(parseWhatsAppTimeLabel(element.textContent || ""))
    );
  const lastActivityRaw = timeElement?.textContent?.trim() || "";
  const lastActivityAt = parseWhatsAppTimeLabel(lastActivityRaw);

  const ariaLabel = row.getAttribute("aria-label") || row.textContent || "";
  const isGroup = /group/i.test(ariaLabel) || Boolean(row.querySelector('[data-testid*="group"]'));

  return {
    chatId,
    displayName,
    isGroup,
    unreadCount,
    lastSnippet,
    lastActivityRaw,
    lastActivityAt,
    lastInboundAt: unreadCount > 0 ? lastActivityAt : null
  };
}

async function enrichRecentChats(snapshots) {
  for (const snapshot of snapshots) {
    const link = document.querySelector(`a[href="${CSS.escape(snapshot.chatId)}"]`);
    if (!link) {
      continue;
    }

    link.click();
    await delay(350);

    const panel = document.querySelector('[data-testid="conversation-panel-body"]');
    if (!panel) {
      continue;
    }

    const outgoingMessages = Array.from(panel.querySelectorAll('[data-testid="msg-container"]'))
      .filter((node) => node.querySelector('[data-icon="msg-dblcheck"], [data-icon="msg-check"], [data-testid*="out"]'));

    const lastOutgoing = outgoingMessages.at(-1);
    if (lastOutgoing) {
      const timeLabel = lastOutgoing.querySelector('[data-testid="msg-meta"]')?.textContent?.trim()
        || lastOutgoing.textContent?.match(/(\d{1,2}:\d{2}(?:\s?[APap][Mm])?)/)?.[1]
        || "";
      snapshot.lastOutboundAt = parseWhatsAppTimeLabel(timeLabel) || null;
    }

    const headerText = document.querySelector("header")?.textContent || "";
    if (/group/i.test(headerText)) {
      snapshot.isGroup = true;
    }
  }
}

function findChatList() {
  return document.querySelector('[aria-label*="Chat list"], [role="grid"], [role="list"]');
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function normalizeChatRowElement(element, sidebar) {
  if (!element) {
    return null;
  }

  if (looksLikeChatRow(element)) {
    return element;
  }

  return element.closest(
    '[role="listitem"], [data-testid="cell-frame-container"], [data-testid="chat-list-item"], div[role="button"], div[tabindex], a[href], li'
  ) || findUsefulAncestor(element, sidebar);
}

function looksLikeChatRow(element) {
  return Boolean(
    element.querySelector('[title], [dir="auto"], [dir="ltr"], [aria-label]') &&
    (element.textContent || "").trim()
  );
}

function isValidChatRow(element, sidebar) {
  if (!element) {
    return false;
  }

  if (sidebar && !sidebar.contains(element)) {
    return false;
  }

  const text = (element.textContent || "").trim();
  if (!text || text.length < 2) {
    return false;
  }

  const titleCount = element.querySelectorAll("[title]").length;
  const spanCount = element.querySelectorAll("span").length;
  const clickable = element.matches('a[href], div[role="button"], div[tabindex], li');

  return clickable || titleCount > 0 || spanCount >= 2;
}

function dedupeElements(elements) {
  return Array.from(new Set(elements.filter(Boolean)));
}

function buildEmptyDiagnostics() {
  const sidebar = findChatList();
  const sidebarTitleCount = sidebar ? sidebar.querySelectorAll("[title]").length : 0;
  const sidebarButtonCount = sidebar ? sidebar.querySelectorAll('div[role="button"], div[tabindex], a[href], li').length : 0;
  const diagnostics = {
    sidebar: Boolean(sidebar),
    roleListItemCount: document.querySelectorAll('[role="listitem"]').length,
    cellFrameCount: document.querySelectorAll('[data-testid="cell-frame-container"]').length,
    chatListItemCount: document.querySelectorAll('[data-testid="chat-list-item"]').length,
    titleCount: document.querySelectorAll('[title]').length,
    sidebarTitleCount,
    sidebarButtonCount,
    candidateRowCount: window.__connectionsCheckinCandidateRowCount || 0
  };

  return `Scrape ran but no chat rows were detected. ${JSON.stringify(diagnostics)}`;
}

function findUsefulAncestor(element, sidebar) {
  let current = element;
  while (current && current !== sidebar && current.parentElement) {
    const text = (current.textContent || "").trim();
    const hasTitle = current.querySelector("[title]");
    if (text.length > 2 && hasTitle) {
      return current;
    }
    current = current.parentElement;
  }

  return element;
}

function reportStatus(phase, detail) {
  void sendRuntimeMessage({
    type: "SCRAPER_STATUS",
    payload: {
      phase,
      detail,
      url: location.href,
      timestamp: Date.now()
    }
  });
}

async function sendRuntimeMessage(message) {
  try {
    await chrome.runtime.sendMessage(message);
  } catch (error) {
    console.warn("Connections Check-In runtime message failed", error);
  }
}

function parseWhatsAppTimeLabel(label, now = new Date()) {
  if (!label) {
    return null;
  }

  const trimmed = label.trim();
  const lower = trimmed.toLowerCase();
  const current = new Date(now);

  const timeMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s?(am|pm))?$/i);
  if (timeMatch) {
    const [, rawHours, rawMinutes, meridiem] = timeMatch;
    let hours = Number(rawHours);
    const minutes = Number(rawMinutes);
    if (meridiem) {
      const meridiemLower = meridiem.toLowerCase();
      if (meridiemLower === "pm" && hours < 12) {
        hours += 12;
      }
      if (meridiemLower === "am" && hours === 12) {
        hours = 0;
      }
    }
    current.setHours(hours, minutes, 0, 0);
    return current.getTime();
  }

  if (lower === "yesterday") {
    current.setDate(current.getDate() - 1);
    current.setHours(12, 0, 0, 0);
    return current.getTime();
  }

  const weekdayIndex = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].findIndex((day) =>
    lower.startsWith(day)
  );
  if (weekdayIndex >= 0) {
    const dayOffset = (current.getDay() - weekdayIndex + 7) % 7 || 7;
    current.setDate(current.getDate() - dayOffset);
    current.setHours(12, 0, 0, 0);
    return current.getTime();
  }

  const dateMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dateMatch) {
    const [, first, second, yearInput] = dateMatch;
    const day = Number(first);
    const month = Number(second) - 1;
    const year = yearInput.length === 2 ? 2000 + Number(yearInput) : Number(yearInput);
    const parsed = new Date(year, month, day, 12, 0, 0, 0);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  return null;
}
