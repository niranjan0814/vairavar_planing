import { setCachedAuthUser } from './authCache';

export function getApiBase(): string {
  // On HTTPS tunnels (e.g. Cloudflare Quick Tunnel) use same-origin Next.js proxy
  // so Sanctum cookies & CSRF work reliably on Safari/iPhone/iPad.
  if (
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' ||
      window.location.hostname.endsWith('.trycloudflare.com'))
  ) {
    return '';
  }

  const configured = (
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'
  ).replace(/\/$/, '');

  // In local dev, match the API hostname to the browser hostname (localhost vs LAN IP)
  // so Sanctum's XSRF-TOKEN cookie is always readable on both laptop and phone.
  if (typeof window !== 'undefined' && configured.startsWith('http://')) {
    try {
      const url = new URL(configured);
      const port = url.port || '8000';
      return `http://${window.location.hostname}:${port}`;
    } catch {
      return configured;
    }
  }

  return configured;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[2]) : null;
}

export async function ensureCsrfCookie(): Promise<void> {
  await fetch(`${getApiBase()}/sanctum/csrf-cookie`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
    },
  });
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  withCsrf?: boolean;
}

export async function apiRequest<T>(
  path: string,
  { body, withCsrf = false, headers, ...rest }: RequestOptions = {}
): Promise<T> {
  if (withCsrf) {
    await ensureCsrfCookie();
  }

  const xsrfToken = getCookie('XSRF-TOKEN');

  const response = await fetch(`${getApiBase()}${path}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(xsrfToken ? { 'X-XSRF-TOKEN': xsrfToken } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...rest,
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    if (
      response.status === 401 &&
      typeof window !== 'undefined' &&
      !['/login', '/forgot-password', '/verify-otp', '/reset-password'].includes(
        window.location.pathname
      )
    ) {
      setCachedAuthUser(null);
      window.location.href = '/login';
    }

    const rawMessage =
      typeof data.message === 'string'
        ? data.message
        : `Request failed with status ${response.status}`;
    // Never expose raw 5xx SQL / server exception details to users
    const safeMessage =
      response.status >= 500 ? 'SERVER_ERROR' : rawMessage;
    throw new ApiError(safeMessage, response.status, data);
  }

  return data as T;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  contract_hours: number | null;
  is_active: boolean;
  has_kiosk_pin?: boolean;
  locale: 'fr' | 'en';
  must_change_password: boolean;
  role: { id: number; name: string; label: string };
  permissions: string[];
  shop: { id: number; name: string; slug: string; timezone: string } | null;
  created_at?: string;
}

export interface LoginResponse {
  user: AuthUser;
  must_change_password: boolean;
}

export const authApi = {
  login: async (email: string, password: string) => {
    const res = await apiRequest<LoginResponse>('/api/login', {
      method: 'POST',
      withCsrf: true,
      body: { email, password },
    });
    setCachedAuthUser(res.user);
    return res;
  },

  logout: async () => {
    try {
      return await apiRequest<{ message: string }>('/api/logout', {
        method: 'POST',
        withCsrf: true,
      });
    } finally {
      setCachedAuthUser(null);
    }
  },

  me: async () => {
    const res = await apiRequest<LoginResponse>('/api/me');
    setCachedAuthUser(res.user);
    return res;
  },

  updatePreferences: async (locale: 'fr' | 'en') => {
    const res = await apiRequest<{ user: AuthUser; message: string }>(
      '/api/me/preferences',
      {
        method: 'PATCH',
        withCsrf: true,
        body: { locale },
      }
    );
    setCachedAuthUser(res.user);
    return res;
  },

  changePassword: (
    current_password: string,
    password: string,
    password_confirmation: string
  ) =>
    apiRequest<{ message: string; must_change_password: boolean }>(
      '/api/change-password',
      {
        method: 'POST',
        withCsrf: true,
        body: { current_password, password, password_confirmation },
      }
    ),

  sendResetOtp: (email: string) =>
    apiRequest<{ message: string }>('/api/forgot-password', {
      method: 'POST',
      body: { email },
    }),

  verifyResetOtp: (email: string, otp: string) =>
    apiRequest<{ message: string; reset_token: string }>(
      '/api/forgot-password/verify',
      {
        method: 'POST',
        body: { email, otp },
      }
    ),

  resetPassword: (
    email: string,
    reset_token: string,
    password: string,
    password_confirmation: string
  ) =>
    apiRequest<{ message: string }>('/api/reset-password', {
      method: 'POST',
      body: { email, reset_token, password, password_confirmation },
    }),
};

export interface ShiftRecord {
  id: number;
  shop_id: number;
  user_id: number;
  label: string | null;
  position: string | null;
  start_at: string;
  end_at: string;
  break_minutes: number;
  duration_minutes: number;
  status: 'draft' | 'published';
  notes: string | null;
  has_time_entries?: boolean;
  user?: {
    id: number;
    name: string;
  };
}

export interface ShiftWarning {
  code: string;
  message: string;
  limit: number;
  actual: number;
}

export interface ShiftMutationResponse {
  data: ShiftRecord;
  compliance: {
    weekly_minutes: number;
    max_weekly_hours: number;
    days_worked?: number;
    worked_days?: number;
    max_weekly_days: number;
    warnings: ShiftWarning[];
  };
  warnings: ShiftWarning[];
}

export interface CreateShiftPayload {
  shop_id?: number;
  user_id: number;
  label?: string;
  position?: string;
  start_at: string;
  end_at: string;
  break_minutes?: number;
  status?: 'draft' | 'published';
  notes?: string;
}

export interface UpdateShiftPayload {
  label?: string;
  position?: string;
  start_at?: string;
  end_at?: string;
  break_minutes?: number;
  status?: 'draft' | 'published';
  notes?: string;
}

export interface MyShiftsResponse {
  week: string | null;
  week_number: number | null;
  week_start: string | null;
  week_end: string | null;
  timezone: string;
  total_minutes: number;
  today_minutes: number;
  today_shifts: ShiftRecord[];
  shifts: ShiftRecord[];
}

export const shiftsApi = {
  my: (week?: string) =>
    apiRequest<MyShiftsResponse>(
      week ? `/api/shifts/my?week=${encodeURIComponent(week)}` : '/api/shifts/my'
    ),

  list: (params?: {
    shop_id?: number;
    week?: string;
    user_id?: number;
    status?: 'draft' | 'published';
  }) => {
    const query = new URLSearchParams();
    if (params?.shop_id) query.set('shop_id', String(params.shop_id));
    if (params?.week) query.set('week', params.week);
    if (params?.user_id) query.set('user_id', String(params.user_id));
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    return apiRequest<{ data: ShiftRecord[] }>(qs ? `/api/shifts?${qs}` : '/api/shifts');
  },

  create: (payload: CreateShiftPayload) =>
    apiRequest<ShiftMutationResponse>('/api/shifts', {
      method: 'POST',
      withCsrf: true,
      body: payload,
    }),

  update: (id: number, payload: UpdateShiftPayload) =>
    apiRequest<ShiftMutationResponse>(`/api/shifts/${id}`, {
      method: 'PUT',
      withCsrf: true,
      body: payload,
    }),

  remove: (id: number) =>
    apiRequest<{ message: string }>(`/api/shifts/${id}`, {
      method: 'DELETE',
      withCsrf: true,
    }),

  copyWeek: (payload: { shop_id?: number; source_week: string; target_week: string }) =>
    apiRequest<{ copied: number; skipped: number; skipped_past?: number }>(
      '/api/shifts/copy-week',
      {
        method: 'POST',
        withCsrf: true,
        body: payload,
      }
    ),

  publishWeek: (payload: { shop_id?: number; week: string }) =>
    apiRequest<{ published: number }>('/api/shifts/publish-week', {
      method: 'POST',
      withCsrf: true,
      body: payload,
    }),
};

export interface DashboardTodayResponse {
  shop: {
    id: number;
    name: string;
    timezone: string;
  };
  date: string;
  stats: {
    on_duty_count: number;
    scheduled_today_count: number;
    pending_approvals_count: number;
    week_scheduled_minutes: number;
  };
  on_duty: Array<{
    id: number;
    user: { id: number; name: string; email: string } | null;
    clock_in_at: string;
    shift_label: string | null;
    position: string | null;
  }>;
  scheduled_today: Array<{
    shift_id: number;
    user: { id: number; name: string; email: string } | null;
    label: string | null;
    position: string | null;
    start_at: string;
    end_at: string;
    duration_minutes: number;
    attendance_status: 'working' | 'done' | 'not_arrived';
  }>;
}

export const dashboardApi = {
  today: (shopId?: number) =>
    apiRequest<DashboardTodayResponse>(
      shopId
        ? `/api/dashboard/today?shop_id=${encodeURIComponent(String(shopId))}`
        : '/api/dashboard/today'
    ),
};

export interface QrTokenResponse {
  token: string;
  expires_at: string;
  rotation_seconds: number;
  shop: {
    id: number;
    name: string;
    timezone: string;
  };
}

export const qrApi = {
  current: (shopId?: number) =>
    apiRequest<QrTokenResponse>(
      shopId ? `/api/qr/current?shop_id=${encodeURIComponent(String(shopId))}` : '/api/qr/current'
    ),
};

export interface TimeEntryRecord {
  id: number;
  shop_id: number;
  user_id: number;
  shift_id: number | null;
  clock_in_at: string;
  clock_out_at: string | null;
  break_minutes: number;
  break_started_at?: string | null;
  is_on_break?: boolean;
  duration_minutes: number;
  status: 'pending' | 'approved' | 'rejected';
  approved_by?: number | null;
  approved_at?: string | null;
  notes: string | null;
  clock_method?: 'qr' | 'kiosk';
  auto_closed?: boolean;
  has_clock_in_photo?: boolean;
  has_clock_out_photo?: boolean;
  has_signature?: boolean;
  user?: {
    id: number;
    name: string;
    email: string;
  } | null;
  shift: {
    id: number;
    label: string | null;
    position: string | null;
    start_at: string;
    end_at: string;
  } | null;
}

export interface TimeEntriesListResponse {
  shop: {
    id: number;
    name: string;
    timezone: string;
  };
  month: string;
  timezone: string;
  stats: {
    total_count: number;
    pending_count: number;
    approved_count: number;
    rejected_count: number;
    total_minutes: number;
    approved_minutes: number;
    pending_minutes: number;
  };
  entries: TimeEntryRecord[];
}

export interface MyHoursResponse {
  month: string;
  timezone: string;
  total_minutes: number;
  validated_minutes: number;
  pending_minutes: number;
  services_count: number;
  active_entry: TimeEntryRecord | null;
  entries: TimeEntryRecord[];
}

export interface ClockResponse {
  action: 'clock_in' | 'clock_out';
  data: TimeEntryRecord;
}

export const timeEntriesApi = {
  my: (month?: string) =>
    apiRequest<MyHoursResponse>(
      month
        ? `/api/time-entries/my?month=${encodeURIComponent(month)}`
        : '/api/time-entries/my'
    ),

  clock: (token: string) =>
    apiRequest<ClockResponse>('/api/time-entries/clock', {
      method: 'POST',
      withCsrf: true,
      body: { token },
    }),

  list: (params?: {
    shop_id?: number;
    month?: string;
    user_id?: number;
    status?: 'pending' | 'approved' | 'rejected';
  }) => {
    const query = new URLSearchParams();
    if (params?.shop_id) query.set('shop_id', String(params.shop_id));
    if (params?.month) query.set('month', params.month);
    if (params?.user_id) query.set('user_id', String(params.user_id));
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    return apiRequest<TimeEntriesListResponse>(
      qs ? `/api/time-entries?${qs}` : '/api/time-entries'
    );
  },

  update: (
    id: number,
    payload: {
      clock_in_at?: string;
      clock_out_at?: string | null;
      break_minutes?: number;
      notes?: string;
    }
  ) =>
    apiRequest<{ data: TimeEntryRecord; message: string }>(
      `/api/time-entries/${id}`,
      {
        method: 'PUT',
        withCsrf: true,
        body: payload,
      }
    ),

  updateStatus: (
    id: number,
    payload: { status: 'approved' | 'rejected'; notes?: string }
  ) =>
    apiRequest<{ data: TimeEntryRecord; message: string }>(
      `/api/time-entries/${id}/status`,
      {
        method: 'PATCH',
        withCsrf: true,
        body: payload,
      }
    ),

  mediaUrl: (
    id: number,
    type: 'clock_in_photo' | 'clock_out_photo' | 'signature'
  ) => `${getApiBase()}/api/time-entries/${id}/media/${type}`,

  bulkApprove: (payload: { shop_id?: number; month: string; user_id?: number }) =>
    apiRequest<{ approved_count: number; message: string }>(
      '/api/time-entries/bulk-approve',
      {
        method: 'POST',
        withCsrf: true,
        body: payload,
      }
    ),
};

export interface KioskRosterItem {
  row_key: string;
  user: { id: number; name: string; email: string; has_kiosk_pin?: boolean };
  shift: {
    id: number;
    label: string | null;
    position: string | null;
    start_at: string;
    end_at: string;
  } | null;
  active_entry: {
    id: number;
    clock_in_at: string;
    break_started_at?: string | null;
    is_on_break?: boolean;
    break_minutes?: number;
  } | null;
  completed: boolean;
}

export interface KioskRosterResponse {
  shop: { id: number; name: string; timezone: string };
  date: string;
  roster: KioskRosterItem[];
}

export const kioskApi = {
  roster: (shopId?: number) =>
    apiRequest<KioskRosterResponse>(
      shopId
        ? `/api/kiosk/roster?shop_id=${encodeURIComponent(String(shopId))}`
        : '/api/kiosk/roster'
    ),

  clock: (payload: {
    shop_id?: number;
    user_id: number;
    pin?: string;
    photo_base64?: string | null;
    signature_base64?: string | null;
  }) =>
    apiRequest<{ action: 'clock_in' | 'clock_out'; data: TimeEntryRecord }>(
      '/api/kiosk/clock',
      {
        method: 'POST',
        withCsrf: true,
        body: payload,
      }
    ),

  toggleBreak: (payload: { shop_id?: number; user_id: number; pin?: string }) =>
    apiRequest<{ action: 'break_start' | 'break_end'; data: TimeEntryRecord }>(
      '/api/kiosk/break',
      {
        method: 'POST',
        withCsrf: true,
        body: payload,
      }
    ),
};

export interface ShopRecord {
  id: number;
  name: string;
  slug: string;
  address: string | null;
  timezone: string;
  max_weekly_hours: number;
  max_weekly_days: number;
  qr_rotation_seconds: number;
  is_active: boolean;
  staff_count: number;
  manager: {
    id: number;
    name: string;
    email: string;
    phone: string | null;
  } | null;
  created_at?: string;
}

export interface ShopsListResponse {
  stats: { total: number; active: number; suspended: number };
  data: ShopRecord[];
}

export interface CreateShopPayload {
  name: string;
  address?: string;
  manager_name?: string;
  manager_email?: string;
  manager_phone?: string;
}

export const shopsApi = {
  list: (params?: { status?: 'active' | 'suspended'; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return apiRequest<ShopsListResponse>(qs ? `/api/shops?${qs}` : '/api/shops');
  },

  create: (payload: CreateShopPayload) =>
    apiRequest<{ data: ShopRecord; message: string }>('/api/shops', {
      method: 'POST',
      withCsrf: true,
      body: payload,
    }),

  update: (id: number, payload: Partial<Pick<ShopRecord, 'name' | 'address' | 'is_active'>>) =>
    apiRequest<{ data: ShopRecord }>(`/api/shops/${id}`, {
      method: 'PUT',
      withCsrf: true,
      body: payload,
    }),

  updateStatus: (id: number, is_active: boolean) =>
    apiRequest<{ data: ShopRecord; message: string }>(`/api/shops/${id}/status`, {
      method: 'PATCH',
      withCsrf: true,
      body: { is_active },
    }),

  remove: (id: number) =>
    apiRequest<{ message: string }>(`/api/shops/${id}`, {
      method: 'DELETE',
      withCsrf: true,
    }),
};

export interface PermissionRecord {
  id: number;
  name: string;
  group: string;
  label: string;
}

export interface RoleRecord {
  id: number;
  name: string;
  label: string;
  description: string | null;
  is_system: boolean;
  users_count: number;
  permissions: PermissionRecord[];
}

export const rolesApi = {
  list: () => apiRequest<{ data: RoleRecord[] }>('/api/roles'),

  permissions: () =>
    apiRequest<{ data: Record<string, PermissionRecord[]> }>('/api/permissions'),

  create: (payload: {
    name: string;
    label: string;
    description?: string;
    permission_ids?: number[];
  }) =>
    apiRequest<{ data: RoleRecord }>('/api/roles', {
      method: 'POST',
      withCsrf: true,
      body: payload,
    }),

  update: (
    id: number,
    payload: { name?: string; label?: string; description?: string }
  ) =>
    apiRequest<{ data: RoleRecord }>(`/api/roles/${id}`, {
      method: 'PUT',
      withCsrf: true,
      body: payload,
    }),

  remove: (id: number) =>
    apiRequest<{ message: string }>(`/api/roles/${id}`, {
      method: 'DELETE',
      withCsrf: true,
    }),

  syncPermissions: (id: number, permission_ids: number[]) =>
    apiRequest<{ data: RoleRecord }>(`/api/roles/${id}/permissions`, {
      method: 'PUT',
      withCsrf: true,
      body: { permission_ids },
    }),
};

export interface CreateUserPayload {
  name: string;
  email: string;
  phone?: string;
  role_id: number;
  shop_id?: number | null;
  contract_hours?: number | null;
  is_active?: boolean;
  kiosk_pin?: string;
}

export const usersApi = {
  list: (params?: { shop_id?: number; role_id?: number }) => {
    const query = new URLSearchParams();
    if (params?.shop_id) query.set('shop_id', String(params.shop_id));
    if (params?.role_id) query.set('role_id', String(params.role_id));
    const qs = query.toString();
    return apiRequest<{ data: AuthUser[] }>(qs ? `/api/users?${qs}` : '/api/users');
  },

  create: (payload: CreateUserPayload) =>
    apiRequest<{ data: AuthUser; message: string }>('/api/users', {
      method: 'POST',
      withCsrf: true,
      body: payload,
    }),

  update: (id: number, payload: Partial<CreateUserPayload>) =>
    apiRequest<{ data: AuthUser }>(`/api/users/${id}`, {
      method: 'PUT',
      withCsrf: true,
      body: payload,
    }),

  updateStatus: (id: number, is_active: boolean) =>
    apiRequest<{ data: AuthUser; message: string }>(`/api/users/${id}/status`, {
      method: 'PATCH',
      withCsrf: true,
      body: { is_active },
    }),

  remove: (id: number) =>
    apiRequest<{ message: string }>(`/api/users/${id}`, {
      method: 'DELETE',
      withCsrf: true,
    }),
};
