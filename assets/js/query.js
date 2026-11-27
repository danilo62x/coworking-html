/* ===== Query helpers — lookups, filtering, metrics, series. Ports React src/data/query.ts. ===== */
(function (global) {
  const SPACE_TYPES_ORDER = ['mesa-flex', 'mesa-fixa', 'sala-reuniao', 'sala-privativa', 'auditorio'];
  const SPACE_STATUSES = ['livre', 'ocupado', 'reservado', 'manutencao'];
  const RESERVATION_STATUSES = ['confirmada', 'em-uso', 'concluida', 'cancelada'];
  const MEMBER_STATUSES = ['ativo', 'inadimplente', 'pausado'];
  const PLAN_TIERS = ['day-pass', 'flex', 'fixo', 'dedicado'];

  // ---- Lookups ----
  function spaceById(list, id) {
    return list.find((s) => s.id === id);
  }
  function spaceBySlug(list, slug) {
    return list.find((s) => s.slug === slug);
  }
  function memberById(list, id) {
    return list.find((m) => m.id === id);
  }
  function planById(list, id) {
    return list.find((p) => p.id === id);
  }

  // ---- Space queries ----
  function spacesByType(list, type) {
    return type === 'all' ? list : list.filter((s) => s.type === type);
  }
  function spacesByStatus(list, status) {
    return status === 'all' ? list : list.filter((s) => s.status === status);
  }
  function statusCounts(list) {
    const out = { livre: 0, ocupado: 0, reservado: 0, manutencao: 0 };
    for (const s of list) out[s.status]++;
    return out;
  }
  function countByType(list) {
    const counts = new Map();
    for (const s of list) counts.set(s.type, (counts.get(s.type) || 0) + 1);
    return SPACE_TYPES_ORDER.map((type) => ({ type, count: counts.get(type) || 0 })).filter((x) => x.count > 0);
  }

  // ---- Date helpers ----
  function ymd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function dateFromYmd(key) {
    const parts = key.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  function isToday(iso) {
    return ymd(new Date(iso)) === ymd(new Date());
  }

  // ---- Reservation filtering + pagination ----
  function filterReservations(list, filters, spaces, members) {
    const q = (filters.query || '').trim().toLowerCase();
    return list.filter((r) => {
      if (filters.spaceId && filters.spaceId !== 'all' && r.spaceId !== filters.spaceId) return false;
      if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
      const day = r.start.slice(0, 10);
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
      if (q) {
        const space = spaces.find((s) => s.id === r.spaceId);
        const member = members.find((m) => m.id === r.memberId);
        const hay = `${space ? space.name : ''} ${member ? member.name : ''} ${member ? member.company : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function paginate(list, page, pageSize) {
    const total = list.length;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const safe = Math.min(Math.max(1, page), pageCount);
    const start = (safe - 1) * pageSize;
    return { rows: list.slice(start, start + pageSize), total, page: safe, pageCount };
  }

  function reservationsForDay(list, dayKey) {
    return list
      .filter((r) => r.start.slice(0, 10) === dayKey && r.status !== 'cancelada')
      .sort((a, b) => +new Date(a.start) - +new Date(b.start));
  }
  function todayReservations(list) {
    return reservationsForDay(list, ymd(new Date()));
  }
  function reservationsForSpace(list, spaceId) {
    return list.filter((r) => r.spaceId === spaceId).sort((a, b) => +new Date(b.start) - +new Date(a.start));
  }
  function reservationsForMember(list, memberId) {
    return list.filter((r) => r.memberId === memberId).sort((a, b) => +new Date(b.start) - +new Date(a.start));
  }

  // ---- Member filtering ----
  function filterMembers(list, filters) {
    const q = (filters.query || '').trim().toLowerCase();
    return list.filter((m) => {
      if (filters.planId && filters.planId !== 'all' && m.planId !== filters.planId) return false;
      if (filters.status && filters.status !== 'all' && m.status !== filters.status) return false;
      if (q && !`${m.name} ${m.company} ${m.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  // ---- Invoice queries ----
  function invoicesForMember(list, memberId) {
    return list.filter((i) => i.memberId === memberId).sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1));
  }
  function invoiceTotals(list) {
    let paid = 0, pending = 0, overdue = 0;
    for (const i of list) {
      if (i.status === 'paga') paid += i.amount;
      else if (i.status === 'pendente') pending += i.amount;
      else overdue += i.amount;
    }
    return { paid, pending, overdue };
  }

  // ---- Dashboard metrics ----
  function computeMetrics(spaces, reservations, members, invoices) {
    const occupied = spaces.filter((s) => s.status === 'ocupado' || s.status === 'reservado').length;
    const occupancy = spaces.length > 0 ? Math.round((occupied / spaces.length) * 100) : 0;

    const activeMembers = members.filter((m) => m.status === 'ativo').length;

    const todayKey = ymd(new Date());
    const todayRes = reservations.filter((r) => r.start.slice(0, 10) === todayKey && r.status !== 'cancelada').length;

    const monthRef = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const invoiceRevenue = invoices
      .filter((i) => i.reference === monthRef && i.status === 'paga')
      .reduce((s, i) => s + i.amount, 0);
    const bookingRevenue = reservations
      .filter((r) => r.start.slice(0, 10) === todayKey && (r.status === 'em-uso' || r.status === 'concluida'))
      .reduce((s, r) => s + r.value, 0);

    return { occupancy, activeMembers, todayReservations: todayRes, revenue: invoiceRevenue + bookingRevenue };
  }

  function mostUsedSpaces(reservations, spaces, limit) {
    limit = limit || 5;
    const counts = new Map();
    for (const r of reservations) {
      if (r.status === 'cancelada') continue;
      counts.set(r.spaceId, (counts.get(r.spaceId) || 0) + 1);
    }
    return [...counts.entries()]
      .map((e) => ({ space: spaces.find((s) => s.id === e[0]), count: e[1] }))
      .filter((x) => x.space)
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  function occupancySeries(series) {
    return { categories: series.categories, occupancy: series.occupancy, revenue: series.revenue };
  }

  function hoursBetween(startIso, endIso) {
    return Math.max(1, Math.round((+new Date(endIso) - +new Date(startIso)) / 3600000));
  }

  global.Query = {
    SPACE_TYPES_ORDER,
    SPACE_STATUSES,
    RESERVATION_STATUSES,
    MEMBER_STATUSES,
    PLAN_TIERS,
    spaceById,
    spaceBySlug,
    memberById,
    planById,
    spacesByType,
    spacesByStatus,
    statusCounts,
    countByType,
    ymd,
    dateFromYmd,
    isToday,
    filterReservations,
    paginate,
    reservationsForDay,
    todayReservations,
    reservationsForSpace,
    reservationsForMember,
    filterMembers,
    invoicesForMember,
    invoiceTotals,
    computeMetrics,
    mostUsedSpaces,
    occupancySeries,
    hoursBetween,
  };
})(window);
