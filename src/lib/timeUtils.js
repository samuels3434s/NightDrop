export function parseHHMM(hhmm, fallbackMinutes) {
  if (typeof hhmm !== 'string' || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) {
    return fallbackMinutes;
  }
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallbackMinutes;
  return h * 60 + m;
}

export function getIstMinutesNow(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

export function formatTime12h(hhmm) {
  const mins = parseHHMM(hhmm, 20 * 60 + 30);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function isWithinScheduleWindow(
  now = new Date(),
  startHHMM = '20:30',
  endHHMM = '02:00'
) {
  const nowMinutes = getIstMinutesNow(now);
  const startMinutes = parseHHMM(startHHMM, 20 * 60 + 30);
  const endMinutes = parseHHMM(endHHMM, 2 * 60);

  if (startMinutes === endMinutes) return true;
  if (startMinutes > endMinutes) {
    // Overnight window (e.g., 20:30 to 02:00)
    return nowMinutes >= startMinutes || nowMinutes < endMinutes;
  }
  return nowMinutes >= startMinutes && nowMinutes < endMinutes;
}

export function getEffectiveDeliveryStatus(config, now = new Date()) {
  const mode = config?.deliveryMode || 'manual_on';
  const start = config?.scheduleStart || '20:30';
  const end = config?.scheduleEnd || '02:00';

  if (mode === 'manual_off') {
    return {
      isOpen: false,
      mode,
      reason:
        config?.closedMessage ||
        'Deliveries are currently paused. Please check back soon!',
    };
  }

  if (mode === 'auto_830pm') {
    const withinWindow = isWithinScheduleWindow(now, start, end);
    if (!withinWindow) {
      return {
        isOpen: false,
        mode,
        reason: `Deliveries open automatically at ${formatTime12h(start)} IST (until ${formatTime12h(end)}).`,
      };
    }
    return {
      isOpen: true,
      mode,
      reason: `Open now (${formatTime12h(start)} – ${formatTime12h(end)} IST)`,
    };
  }

  return {
    isOpen: true,
    mode: 'manual_on',
    reason: 'Deliveries are open now',
  };
}

/**
 * Evaluates a single shop's effective open state considering:
 * 1) Global delivery status
 * 2) Per-shop master toggle (`isActive`)
 * 3) Per-shop auto turnoff schedule (`autoCloseEnabled`, `openTime` -> `closeTime` IST)
 */
export function getEffectiveShopStatus(
  shop,
  deliveryStatus,
  now = new Date()
) {
  if (!deliveryStatus?.isOpen) {
    return {
      isOpen: false,
      autoClosed: false,
      badgeText: 'Deliveries Paused',
      shortBadge: 'Paused',
      reason:
        deliveryStatus?.reason ||
        'Deliveries are currently paused. Please check back soon!',
    };
  }

  if (!shop || shop.isActive === false) {
    return {
      isOpen: false,
      autoClosed: false,
      badgeText: 'Deliveries Off',
      shortBadge: 'Shop Off',
      reason: `${shop?.name || 'This shop'} is currently turned off.`,
    };
  }

  if (shop.autoCloseEnabled) {
    const start = shop.openTime || '20:30';
    const end = shop.closeTime || '23:30';
    const withinWindow = isWithinScheduleWindow(now, start, end);
    if (!withinWindow) {
      return {
        isOpen: false,
        autoClosed: true,
        badgeText: 'Closed (Auto-Off)',
        shortBadge: 'Auto-Off',
        scheduleLabel: `${formatTime12h(start)} – ${formatTime12h(end)}`,
        reason: `${shop.name} automatically accepts orders from ${formatTime12h(start)} to ${formatTime12h(end)} IST.`,
      };
    }
    return {
      isOpen: true,
      autoClosed: false,
      badgeText: 'Accepting Orders',
      shortBadge: 'Open',
      scheduleLabel: `Auto-off ${formatTime12h(end)}`,
      reason: `Open until ${formatTime12h(end)} IST`,
    };
  }

  return {
    isOpen: true,
    autoClosed: false,
    badgeText: 'Accepting Orders',
    shortBadge: 'Open',
    reason: 'Accepting orders now',
  };
}
