import {
  createSeedAthletes,
  createSeedAttendance,
  createSeedDuesPayments,
  DEFAULT_CLUB_METADATA,
} from '../data/seedData';
import {
  Athlete,
  AttendanceRecord,
  AttendanceStatus,
  BeltLevel,
  BeltPromotionRecord,
  ClubDatabaseBackup,
  ClubMetadata,
  DuesPaymentRecord,
} from '../types/club';
import { getTodayISO } from '../utils/dateUtils';

const STORAGE_KEYS = {
  ATHLETES: 'dojang_takip_athletes_v1',
  ATTENDANCE: 'dojang_takip_attendance_v1',
  DUES: 'dojang_takip_dues_v1',
  METADATA: 'dojang_takip_metadata_v1',
  INITIALIZED: 'dojang_takip_initialized_v1',
} as const;

function safeReadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJSON<T>(key: string, value: T): void {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Ensures initial seed data is loaded once on first run so the club dashboard is immediately usable.
 * Also gracefully backfills monthlyFee and duesPayments for returning users upgrading from earlier versions.
 */
export function initializeDatabaseIfNeeded(): {
  athletes: Athlete[];
  attendance: AttendanceRecord[];
  duesPayments: DuesPaymentRecord[];
  metadata: ClubMetadata;
} {
  const isInitialized = window.localStorage.getItem(STORAGE_KEYS.INITIALIZED);

  if (!isInitialized) {
    const seedAthletes = createSeedAthletes();
    const seedAttendance = createSeedAttendance(seedAthletes);
    const seedDues = createSeedDuesPayments(seedAthletes);
    safeWriteJSON(STORAGE_KEYS.ATHLETES, seedAthletes);
    safeWriteJSON(STORAGE_KEYS.ATTENDANCE, seedAttendance);
    safeWriteJSON(STORAGE_KEYS.DUES, seedDues);
    safeWriteJSON(STORAGE_KEYS.METADATA, DEFAULT_CLUB_METADATA);
    window.localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    return {
      athletes: seedAthletes,
      attendance: seedAttendance,
      duesPayments: seedDues,
      metadata: DEFAULT_CLUB_METADATA,
    };
  }

  let athletes = safeReadJSON<Athlete[]>(STORAGE_KEYS.ATHLETES, []);
  const attendance = safeReadJSON<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []);
  const metadata = safeReadJSON<ClubMetadata>(STORAGE_KEYS.METADATA, DEFAULT_CLUB_METADATA);

  // One-time seamless migration for existing localStorage users without monthlyFee / dues key
  const rawDues = window.localStorage.getItem(STORAGE_KEYS.DUES);
  let duesPayments: DuesPaymentRecord[];

  if (rawDues === null) {
    const seedFeeMap = new Map(createSeedAthletes().map((a) => [a.id, a.monthlyFee ?? 1500]));
    let athletesUpdated = false;
    athletes = athletes.map((a) => {
      if (typeof a.monthlyFee !== 'number') {
        athletesUpdated = true;
        return { ...a, monthlyFee: seedFeeMap.get(a.id) ?? 1500 };
      }
      return a;
    });
    if (athletesUpdated) {
      safeWriteJSON(STORAGE_KEYS.ATHLETES, athletes);
    }
    duesPayments = athletes.length > 0 ? createSeedDuesPayments(athletes) : [];
    safeWriteJSON(STORAGE_KEYS.DUES, duesPayments);
  } else {
    duesPayments = safeReadJSON<DuesPaymentRecord[]>(STORAGE_KEYS.DUES, []);
  }

  return {
    athletes,
    attendance,
    duesPayments,
    metadata,
  };
}

/**
 * CRUD Service for Athletes (designed for drop-in replacement with Supabase/Firebase).
 */
export const athleteService = {
  getAll(): Athlete[] {
    return safeReadJSON<Athlete[]>(STORAGE_KEYS.ATHLETES, []);
  },

  getById(id: string): Athlete | undefined {
    return this.getAll().find((a) => a.id === id);
  },

  create(payload: Omit<Athlete, 'id' | 'createdAt' | 'updatedAt'>): Athlete[] {
    const now = getTodayISO();
    const newAthlete: Athlete = {
      ...payload,
      id: generateId('ath'),
      createdAt: now,
      updatedAt: now,
    };
    const next = [newAthlete, ...this.getAll()];
    safeWriteJSON(STORAGE_KEYS.ATHLETES, next);
    return next;
  },

  update(id: string, patch: Partial<Omit<Athlete, 'id' | 'createdAt'>>): Athlete[] {
    const now = getTodayISO();
    const next = this.getAll().map((athlete) =>
      athlete.id === id
        ? {
            ...athlete,
            ...patch,
            updatedAt: now,
          }
        : athlete
    );
    safeWriteJSON(STORAGE_KEYS.ATHLETES, next);
    return next;
  },

  promoteBelt(
    id: string,
    toBelt: BeltLevel,
    promotedAt: string,
    note?: string
  ): Athlete[] {
    const now = getTodayISO();
    const next = this.getAll().map((athlete) => {
      if (athlete.id !== id) return athlete;
      const historyEntry: BeltPromotionRecord = {
        id: generateId('prm'),
        fromBelt: athlete.beltLevel,
        toBelt,
        promotedAt,
        note: note?.trim() ? note.trim() : undefined,
      };
      return {
        ...athlete,
        beltLevel: toBelt,
        lastBeltDate: promotedAt,
        beltHistory: [historyEntry, ...(athlete.beltHistory ?? [])],
        updatedAt: now,
      };
    });
    safeWriteJSON(STORAGE_KEYS.ATHLETES, next);
    return next;
  },

  remove(id: string): {
    athletes: Athlete[];
    attendance: AttendanceRecord[];
    duesPayments: DuesPaymentRecord[];
  } {
    const nextAthletes = this.getAll().filter((a) => a.id !== id);
    const nextAttendance = attendanceService.getAll().filter((r) => r.athleteId !== id);
    const nextDues = duesService.getAll().filter((d) => d.athleteId !== id);
    safeWriteJSON(STORAGE_KEYS.ATHLETES, nextAthletes);
    safeWriteJSON(STORAGE_KEYS.ATTENDANCE, nextAttendance);
    safeWriteJSON(STORAGE_KEYS.DUES, nextDues);
    return { athletes: nextAthletes, attendance: nextAttendance, duesPayments: nextDues };
  },
};

/**
 * CRUD Service for Attendance Records (keyed by `${date}_${athleteId}`).
 */
export const attendanceService = {
  getAll(): AttendanceRecord[] {
    return safeReadJSON<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []);
  },

  getByDate(dateISO: string): AttendanceRecord[] {
    return this.getAll().filter((r) => r.date === dateISO);
  },

  getByMonth(year: number, month: number): AttendanceRecord[] {
    const prefix = `${year}-${String(month).padStart(2, '0')}-`;
    return this.getAll().filter((r) => r.date.startsWith(prefix));
  },

  upsertBatch(
    dateISO: string,
    entries: Array<{ athleteId: string; status: AttendanceStatus | null; note?: string }>
  ): AttendanceRecord[] {
    const existing = this.getAll();
    const map = new Map<string, AttendanceRecord>();
    existing.forEach((rec) => map.set(rec.id, rec));

    const nowISO = new Date().toISOString();
    entries.forEach(({ athleteId, status, note }) => {
      const id = `${dateISO}_${athleteId}`;
      if (status === null) {
        map.delete(id);
      } else {
        map.set(id, {
          id,
          date: dateISO,
          athleteId,
          status,
          note: note?.trim() ? note.trim() : undefined,
          updatedAt: nowISO,
        });
      }
    });

    const next = Array.from(map.values());
    safeWriteJSON(STORAGE_KEYS.ATTENDANCE, next);
    return next;
  },

  upsertSingle(
    dateISO: string,
    athleteId: string,
    status: AttendanceStatus | null,
    note?: string
  ): AttendanceRecord[] {
    return this.upsertBatch(dateISO, [{ athleteId, status, note }]);
  },
};

/**
 * CRUD Service for Monthly Dues Payments (keyed by `${yearMonth}_${athleteId}`).
 * Supports both standard monthly fees and manual per-month overrides (e.g., mid-month starters).
 */
export const duesService = {
  getAll(): DuesPaymentRecord[] {
    return safeReadJSON<DuesPaymentRecord[]>(STORAGE_KEYS.DUES, []);
  },

  getByMonth(yearMonth: string): DuesPaymentRecord[] {
    return this.getAll().filter((d) => d.yearMonth === yearMonth);
  },

  setPaymentStatus(
    yearMonth: string,
    athleteId: string,
    paid: boolean,
    standardAmount: number
  ): DuesPaymentRecord[] {
    const existing = this.getAll();
    const map = new Map<string, DuesPaymentRecord>();
    existing.forEach((rec) => map.set(rec.id, rec));

    const id = `${yearMonth}_${athleteId}`;
    const current = map.get(id);
    const nowISO = new Date().toISOString();
    const todayISO = getTodayISO();

    if (!paid) {
      if (current?.isCustomAmount) {
        // Keep the custom monthly fee override even when unpaid
        map.set(id, {
          ...current,
          paid: false,
          paidAt: undefined,
          updatedAt: nowISO,
        });
      } else {
        map.delete(id);
      }
    } else {
      const effectiveAmount = current?.isCustomAmount
        ? current.amount
        : Math.max(0, Number(standardAmount) || 0);
      map.set(id, {
        id,
        yearMonth,
        athleteId,
        paid: true,
        amount: effectiveAmount,
        isCustomAmount: current?.isCustomAmount,
        note: current?.note,
        paidAt: todayISO,
        updatedAt: nowISO,
      });
    }

    const next = Array.from(map.values());
    safeWriteJSON(STORAGE_KEYS.DUES, next);
    return next;
  },

  setCustomAmount(
    yearMonth: string,
    athleteId: string,
    customAmount: number | null,
    standardAmount: number,
    options?: { paid?: boolean; note?: string }
  ): DuesPaymentRecord[] {
    const existing = this.getAll();
    const map = new Map<string, DuesPaymentRecord>();
    existing.forEach((rec) => map.set(rec.id, rec));

    const id = `${yearMonth}_${athleteId}`;
    const current = map.get(id);
    const nowISO = new Date().toISOString();
    const todayISO = getTodayISO();

    if (customAmount === null) {
      // Reset to standard monthly fee
      const nextPaid = options?.paid ?? current?.paid ?? false;
      if (!nextPaid) {
        map.delete(id);
      } else {
        map.set(id, {
          id,
          yearMonth,
          athleteId,
          paid: true,
          amount: Math.max(0, Number(standardAmount) || 0),
          isCustomAmount: false,
          note: undefined,
          paidAt: current?.paidAt ?? todayISO,
          updatedAt: nowISO,
        });
      }
    } else {
      const nextPaid = options?.paid ?? current?.paid ?? false;
      const sanitizedAmount = Math.max(0, Math.round(Number(customAmount) || 0));
      const cleanNote =
        options?.note !== undefined
          ? options.note.trim() || undefined
          : current?.note;

      map.set(id, {
        id,
        yearMonth,
        athleteId,
        paid: nextPaid,
        amount: sanitizedAmount,
        isCustomAmount: true,
        note: cleanNote,
        paidAt: nextPaid ? current?.paidAt ?? todayISO : undefined,
        updatedAt: nowISO,
      });
    }

    const next = Array.from(map.values());
    safeWriteJSON(STORAGE_KEYS.DUES, next);
    return next;
  },
};

/**
 * Club metadata, backup JSON export/import, and seed reset/clear actions.
 */
export const clubDataService = {
  getMetadata(): ClubMetadata {
    return safeReadJSON<ClubMetadata>(STORAGE_KEYS.METADATA, DEFAULT_CLUB_METADATA);
  },

  updateMetadata(patch: Partial<ClubMetadata>): ClubMetadata {
    const next = { ...this.getMetadata(), ...patch };
    safeWriteJSON(STORAGE_KEYS.METADATA, next);
    return next;
  },

  createBackupPayload(): ClubDatabaseBackup {
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      metadata: this.getMetadata(),
      athletes: athleteService.getAll(),
      attendance: attendanceService.getAll(),
      duesPayments: duesService.getAll(),
    };
  },

  restoreFromBackup(rawData: unknown): {
    athletes: Athlete[];
    attendance: AttendanceRecord[];
    duesPayments: DuesPaymentRecord[];
    metadata: ClubMetadata;
  } {
    if (!rawData || typeof rawData !== 'object') {
      throw new Error('Geçersiz yedek dosya formatı.');
    }
    const parsed = rawData as Partial<ClubDatabaseBackup>;
    if (!Array.isArray(parsed.athletes) || !Array.isArray(parsed.attendance)) {
      throw new Error('Yedek dosyasında sporcu veya yoklama dizisi bulunamadı.');
    }

    const nextMetadata: ClubMetadata = {
      clubName: parsed.metadata?.clubName || DEFAULT_CLUB_METADATA.clubName,
      coachName: parsed.metadata?.coachName || DEFAULT_CLUB_METADATA.coachName,
      city: parsed.metadata?.city || '',
      phone: parsed.metadata?.phone || '',
      seedLoaded: Boolean(parsed.metadata?.seedLoaded),
    };

    const nextDues = Array.isArray(parsed.duesPayments) ? parsed.duesPayments : [];

    safeWriteJSON(STORAGE_KEYS.ATHLETES, parsed.athletes);
    safeWriteJSON(STORAGE_KEYS.ATTENDANCE, parsed.attendance);
    safeWriteJSON(STORAGE_KEYS.DUES, nextDues);
    safeWriteJSON(STORAGE_KEYS.METADATA, nextMetadata);
    window.localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');

    return {
      athletes: parsed.athletes,
      attendance: parsed.attendance,
      duesPayments: nextDues,
      metadata: nextMetadata,
    };
  },

  clearAllData(): {
    athletes: Athlete[];
    attendance: AttendanceRecord[];
    duesPayments: DuesPaymentRecord[];
    metadata: ClubMetadata;
  } {
    const nextMetadata: ClubMetadata = {
      ...this.getMetadata(),
      seedLoaded: false,
    };
    safeWriteJSON(STORAGE_KEYS.ATHLETES, []);
    safeWriteJSON(STORAGE_KEYS.ATTENDANCE, []);
    safeWriteJSON(STORAGE_KEYS.DUES, []);
    safeWriteJSON(STORAGE_KEYS.METADATA, nextMetadata);
    window.localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');

    return {
      athletes: [],
      attendance: [],
      duesPayments: [],
      metadata: nextMetadata,
    };
  },

  resetToSeedData(): {
    athletes: Athlete[];
    attendance: AttendanceRecord[];
    duesPayments: DuesPaymentRecord[];
    metadata: ClubMetadata;
  } {
    const seedAthletes = createSeedAthletes();
    const seedAttendance = createSeedAttendance(seedAthletes);
    const seedDues = createSeedDuesPayments(seedAthletes);
    const nextMetadata: ClubMetadata = {
      ...DEFAULT_CLUB_METADATA,
      seedLoaded: true,
    };
    safeWriteJSON(STORAGE_KEYS.ATHLETES, seedAthletes);
    safeWriteJSON(STORAGE_KEYS.ATTENDANCE, seedAttendance);
    safeWriteJSON(STORAGE_KEYS.DUES, seedDues);
    safeWriteJSON(STORAGE_KEYS.METADATA, nextMetadata);
    window.localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');

    return {
      athletes: seedAthletes,
      attendance: seedAttendance,
      duesPayments: seedDues,
      metadata: nextMetadata,
    };
  },
};
