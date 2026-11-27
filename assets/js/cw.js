/* ===== Coworking store — mirrors React useSpaceStore + useBookingStore =====
   Spaces / reservations / members / plans / invoices with CRUD (persist key "cw-space").
   Public booking draft persisted separately under "cw-booking". */
(function (global) {
  const STORAGE_KEY = 'cw-space';
  const BOOKING_KEY = 'cw-booking';

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  const EMPTY_RES_FILTERS = { spaceId: 'all', status: 'all', from: '', to: '', query: '' };
  const EMPTY_MEMBER_FILTERS = { planId: 'all', status: 'all', query: '' };

  let state = {
    spaces: clone(Data.SPACES),
    reservations: clone(Data.RESERVATIONS),
    members: clone(Data.MEMBERS),
    plans: clone(Data.PLANS),
    invoices: clone(Data.INVOICES),
    reservationFilters: { ...EMPTY_RES_FILTERS },
    memberFilters: { ...EMPTY_MEMBER_FILTERS },
  };

  const listeners = new Set();
  let seq = 9000;
  const nextId = () => ++seq;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        state = {
          spaces: p.spaces || state.spaces,
          reservations: p.reservations || state.reservations,
          members: p.members || state.members,
          plans: p.plans || state.plans,
          invoices: p.invoices || state.invoices,
          reservationFilters: { ...EMPTY_RES_FILTERS, ...(p.reservationFilters || {}) },
          memberFilters: { ...EMPTY_MEMBER_FILTERS, ...(p.memberFilters || {}) },
        };
        const ids = []
          .concat(state.reservations.map((x) => x.id))
          .concat(state.members.map((x) => x.id))
          .concat(state.plans.map((x) => x.id));
        const maxId = Math.max(0, ...ids);
        if (maxId >= seq) seq = maxId + 1;
      }
    } catch (_) {}
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }
  function emit() {
    persist();
    listeners.forEach((cb) => cb(state));
  }
  function get() {
    return state;
  }
  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  // ---- Reservations ----
  function createReservation(r) {
    const id = nextId();
    const reservation = { ...r, id };
    state.reservations = [reservation, ...state.reservations];
    emit();
    return reservation;
  }
  function updateReservation(id, patch) {
    state.reservations = state.reservations.map((r) => (r.id === id ? { ...r, ...patch } : r));
    emit();
  }
  function setReservationStatus(id, status) {
    state.reservations = state.reservations.map((r) =>
      r.id === id ? { ...r, status, checkedIn: status === 'em-uso' || status === 'concluida' ? true : r.checkedIn } : r
    );
    const res = state.reservations.find((r) => r.id === id);
    if (res) {
      const mapStatus = status === 'em-uso' ? 'ocupado' : status === 'confirmada' ? 'reservado' : 'livre';
      setSpaceStatus(res.spaceId, mapStatus);
    } else {
      emit();
    }
  }
  function checkIn(id) {
    const res = state.reservations.find((r) => r.id === id);
    if (!res) return;
    state.reservations = state.reservations.map((r) => (r.id === id ? { ...r, checkedIn: true, status: 'em-uso' } : r));
    setSpaceStatus(res.spaceId, 'ocupado');
  }
  function setReservationFilters(patch) {
    state.reservationFilters = { ...state.reservationFilters, ...patch };
    emit();
  }

  // ---- Spaces ----
  function setSpaceStatus(id, status) {
    state.spaces = state.spaces.map((s) => (s.id === id ? { ...s, status } : s));
    emit();
  }

  // ---- Members ----
  function addMember(m) {
    const id = nextId();
    const member = {
      ...m,
      id,
      avatar: m.avatar || Data.av(String(id)),
      since: new Date().toISOString().slice(0, 10),
    };
    state.members = [member, ...state.members];
    emit();
    return member;
  }
  function updateMember(id, patch) {
    state.members = state.members.map((m) => (m.id === id ? { ...m, ...patch } : m));
    emit();
  }
  function setMemberFilters(patch) {
    state.memberFilters = { ...state.memberFilters, ...patch };
    emit();
  }

  // ---- Plans ----
  function addPlan(p) {
    const id = nextId();
    const plan = { ...p, id };
    state.plans = [...state.plans, plan];
    emit();
    return plan;
  }
  function updatePlan(id, patch) {
    state.plans = state.plans.map((p) => (p.id === id ? { ...p, ...patch } : p));
    emit();
  }

  function reset() {
    state = {
      spaces: clone(Data.SPACES),
      reservations: clone(Data.RESERVATIONS),
      members: clone(Data.MEMBERS),
      plans: clone(Data.PLANS),
      invoices: clone(Data.INVOICES),
      reservationFilters: { ...EMPTY_RES_FILTERS },
      memberFilters: { ...EMPTY_MEMBER_FILTERS },
    };
    emit();
  }

  load();

  // ---- Booking draft (separate store, key "cw-booking") ----
  const EMPTY_CONTACT = { name: '', email: '', phone: '', company: '', notes: '' };
  let booking = { step: 0, spaceId: null, date: null, startTime: null, duration: 1, contact: { ...EMPTY_CONTACT } };
  const bookingListeners = new Set();
  try {
    const raw = localStorage.getItem(BOOKING_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      booking = {
        step: p.step || 0,
        spaceId: p.spaceId != null ? p.spaceId : null,
        date: p.date || null,
        startTime: p.startTime || null,
        duration: p.duration || 1,
        contact: { ...EMPTY_CONTACT, ...(p.contact || {}) },
      };
    }
  } catch (_) {}

  function bookingPersist() {
    try {
      localStorage.setItem(BOOKING_KEY, JSON.stringify(booking));
    } catch (_) {}
  }
  function bookingEmit() {
    bookingPersist();
    bookingListeners.forEach((cb) => cb(booking));
  }
  const Booking = {
    get: () => booking,
    subscribe(cb) {
      bookingListeners.add(cb);
      return () => bookingListeners.delete(cb);
    },
    setStep(step) { booking = { ...booking, step }; bookingEmit(); },
    next() { booking = { ...booking, step: Math.min(booking.step + 1, 2) }; bookingEmit(); },
    back() { booking = { ...booking, step: Math.max(booking.step - 1, 0) }; bookingEmit(); },
    setSpace(id) {
      const changed = booking.spaceId !== id;
      booking = { ...booking, spaceId: id, ...(changed ? { date: null, startTime: null, step: 0 } : {}) };
      bookingEmit();
    },
    setDate(date) { booking = { ...booking, date, startTime: null }; bookingEmit(); },
    setStartTime(time) { booking = { ...booking, startTime: time }; bookingEmit(); },
    setDuration(hours) { booking = { ...booking, duration: Math.max(1, hours) }; bookingEmit(); },
    setContact(patch) { booking = { ...booking, contact: { ...booking.contact, ...patch } }; bookingEmit(); },
    reset() {
      booking = { step: 0, spaceId: null, date: null, startTime: null, duration: 1, contact: { ...EMPTY_CONTACT } };
      bookingEmit();
    },
  };

  global.CW = {
    get,
    subscribe,
    createReservation,
    updateReservation,
    setReservationStatus,
    checkIn,
    setReservationFilters,
    setSpaceStatus,
    addMember,
    updateMember,
    setMemberFilters,
    addPlan,
    updatePlan,
    reset,
    Booking,
  };
})(window);
