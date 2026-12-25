import axios from 'axios';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

api.interceptors.request.use((config) => {
  // When sending FormData let the browser set Content-Type + boundary.
  // Deleting here (after header merge) is the only reliable way to clear
  // the 'application/json' instance default across all axios versions.
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('hontal_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;

    // Super admin merchant viewing mode: inject ?merchant_id on BI and merchant-settings reads
    const needsMerchantCtx =
      config.url?.startsWith('/bi/') ||
      config.url?.startsWith('/billing/') ||
      config.url?.startsWith('/settings/platform/');
    if (needsMerchantCtx) {
      try {
        const raw = localStorage.getItem('hontal_platform_merchant');
        if (raw) {
          const pm = JSON.parse(raw);
          const merchantId = pm?.state?.selectedMerchant?.id;
          if (merchantId) {
            config.params = { ...config.params, merchant_id: merchantId };
          }
        }
      } catch {}
    }
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('hontal_token');
      localStorage.removeItem('hontal_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Order via WhatsApp chat
export const chatOrdersApi = {
  list:        (status: 'active' | 'closed' | 'all' = 'active') => api.get('/whatsapp/intakes', { params: { status } }),
  show:        (id: string) => api.get(`/whatsapp/intakes/${id}`),
  chats:       () => api.get('/whatsapp/chats'),
  start:       (conversationId: number) => api.post(`/whatsapp/chats/${conversationId}/start-order`),
  handled:     (conversationId: number) => api.post(`/whatsapp/chats/${conversationId}/handled`),
  setPrices:   (id: string, prices: Record<number, number | { price: number; name?: string; unit?: string; save_as_product?: boolean }>) =>
    api.post(`/whatsapp/intakes/${id}/prices`, { prices }),
  approveArea: (id: string) => api.post(`/whatsapp/intakes/${id}/approve-area`),
  markPaid:    (id: string) => api.post(`/whatsapp/intakes/${id}/mark-paid`),
  resume:      (id: string) => api.post(`/whatsapp/intakes/${id}/resume`),
  cancel:      (id: string) => api.post(`/whatsapp/intakes/${id}/cancel`),
  closeFollowUp: (id: string) => api.post(`/whatsapp/intakes/${id}/close-followup`),
  proof:       (id: string) => api.get(`/whatsapp/intakes/${id}/proof`, { responseType: 'blob' }),
  media:       (messageId: number) => api.get(`/whatsapp/messages/${messageId}/media`, { responseType: 'blob' }),
};

export default api;

// Auth — KL v2 requires terminal_id, branch_id, app_version for all logins
export const authApi = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password, terminal_id: 'pwa-dispatch', branch_id: 1, app_version: '1.0.0' }),
  me: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
  // The signed-in user's own password; other devices are signed out
  changePassword: (current: string, next: string, confirm: string) =>
    api.post('/auth/change-password', { current_password: current, new_password: next, new_password_confirmation: confirm }),
};

// Customers
export const customersApi = {
  list: (params?: Record<string, unknown>) => api.get('/customers', { params }),
  search: (q: string) => api.get('/customers/search', { params: { q } }),
  get: (id: number) => api.get(`/customers/${id}`),
  create: (data: Record<string, unknown>) => api.post('/customers', data),
  update: (id: number, data: Record<string, unknown>) => api.put(`/customers/${id}`, data),
  remove: (id: number) => api.delete(`/customers/${id}`),
  bulkDelete: (ids: number[]) => api.post('/customers/bulk-delete', { ids }),
  import: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/customers/import', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  downloadTemplate: () =>
    api.get('/customers/template', { responseType: 'arraybuffer' }),
  bulkUpdateCluster: (ids: number[], cluster: string) =>
    api.post('/customers/bulk-update-cluster', { customer_ids: ids, cluster }),
  deduplicate: () =>
    api.post('/customers/deduplicate'),
  resolveMapsLink: (url: string) =>
    api.post('/customers/resolve-maps-link', { url }),
};

// Drivers
export const driversApi = {
  list: (params?: Record<string, unknown>) => api.get('/drivers', { params }),
  live: () => api.get('/drivers/live'),
  get: (id: number) => api.get(`/drivers/${id}`),
  create: (data: Record<string, unknown>) => api.post('/drivers', data),
  update: (id: number, data: Record<string, unknown>) => api.put(`/drivers/${id}`, data),
  remove: (id: number) => api.delete(`/drivers/${id}`),
  updateStatus: (id: number, status: string) => api.patch(`/drivers/${id}/status`, { status }),
  locationHistory: (id: number) => api.get(`/drivers/${id}/location-history`),
};

// Delivery Orders
export const ordersApi = {
  list: (params?: Record<string, unknown>) => api.get('/orders', { params }),
  get: (id: number) => api.get(`/orders/${id}`),
  create: (data: Record<string, unknown>) => api.post('/orders', data),
  update: (id: number, data: Record<string, unknown>) => api.put(`/orders/${id}`, data),
  remove: (id: number) => api.delete(`/orders/${id}`),
  assign: (id: number, driverId: number) => api.post(`/orders/${id}/assign`, { driver_id: driverId }),
  unassign: (id: number) => api.post(`/orders/${id}/unassign`),
  bulkAssign: (orderIds: number[], driverId: number) =>
    api.post('/orders/bulk-assign', { order_ids: orderIds, driver_id: driverId }),
  bulkDelete: (orderIds: number[]) =>
    api.post('/orders/bulk-delete', { order_ids: orderIds }),
  bulkUnassign: (orderIds: number[]) =>
    api.post('/orders/bulk-unassign', { order_ids: orderIds }),
  updateStatus: (id: number, status: string, reason?: string) =>
    api.post(`/orders/${id}/status`, { status, reason }),
  history: (id: number) => api.get(`/orders/${id}/history`),
  fulfilment: (id: number) => api.get(`/orders/${id}/fulfilment`),
  setFulfilment: (id: number, fulfilment: 'delivery' | 'pickup') => api.patch(`/orders/${id}/fulfilment`, { fulfilment }),
  geocode: (address: string) => api.post('/geocode/address', { address }),
  nextNumber: () => api.get('/orders/next-number'),
  klotters: (date?: string) => api.get('/orders/klotters', { params: { date } }),
  productSuggestions: (q: string) => api.get('/orders/product-suggestions', { params: { q } }),
  bulkUpdateCashier: (ids: number[], cashier_name: string) =>
    api.post('/orders/bulk-update-cashier', { order_ids: ids, cashier_name }),
  bulkUpdateStatus: (ids: number[], status: string, reason?: string) =>
    api.post<{ data: BulkStatusResult }>('/orders/bulk-status', { order_ids: ids, status, reason }),
};

export interface BulkStatusResult {
  updated: number;
  skipped: number;
  not_found: number;
  failed: { id: number; order_number: string; message: string }[];
}

// Hontal Kirim
export const kirimApi = {
  depots: {
    list:    (includeInactive = false) => api.get('/kirim/depots', { params: includeInactive ? { include_inactive: 1 } : {} }),
    create:  (data: Record<string, unknown>) => api.post('/kirim/depots', data),
    update:  (id: number, data: Record<string, unknown>) => api.put(`/kirim/depots/${id}`, data),
    archive: (id: number) => api.delete(`/kirim/depots/${id}`),
  },
  orders: {
    create: (data: Record<string, unknown>) => api.post('/kirim/orders', data),
    list:   (params?: Record<string, unknown>) => api.get('/kirim/orders', { params }),
  },
  credit: {
    balance:      () => api.get('/kirim/balance'),
    transactions: (page = 1) => api.get('/kirim/transactions', { params: { page } }),
  },
  dispatch: {
    deliveryDates: () => api.get('/kirim/dispatch/delivery-dates'),
    ordersByDate:  (date: string) => api.get('/kirim/dispatch/orders-by-date', { params: { date } }),
    batches:       () => api.get('/kirim/dispatch/batches'),
    batchOrders:   (batchId: number) => api.get(`/kirim/dispatch/batches/${batchId}/orders`),
    closeBatch:    (batchId: number) => api.post(`/kirim/dispatch/batches/${batchId}/close`),
    drivers:       () => api.get('/kirim/dispatch/drivers'),
    previewRoute:  (data: { order_ids: number[] }) => api.post('/kirim/dispatch/preview-route', data),
    createRoute:   (data: Record<string, unknown>) => api.post('/kirim/dispatch/routes', data),
    cancelRoute:   (routeId: number) => api.delete(`/kirim/dispatch/routes/${routeId}`),
    activeRoutes:  () => api.get('/kirim/dispatch/active-routes'),
    topup:         (merchantId: number, amountIdr: number, note: string) =>
                     api.post('/kirim/dispatch/topup', { merchant_id: merchantId, amount_idr: amountIdr, note }),
  },
  resolveMapsLink: (url: string) => api.post('/customers/resolve-maps-link', { url }),
};

// Reports
export const reportsApi = {
  deliverySummary: (params?: Record<string, unknown>) => api.get('/reports/delivery-summary', { params }),
  salesSummary: (params?: Record<string, unknown>) => api.get('/reports/sales', { params }),
  cashierSummary: (params?: Record<string, unknown>) => api.get('/reports/cashier-summary', { params }),
  productSummary: (params?: Record<string, unknown>) => api.get('/reports/product-summary', { params }),
};

// Delivery Settings
export const settingsApi = {
  get: () => api.get('/settings'),
  update: (data: Record<string, unknown>) => api.patch('/settings', data),
  getPaymentMethods: () => api.get('/settings/payment-methods'),
  vipIndex: () => api.get('/vip-configs'),
  vipUpdate: (configs: Array<{ vip_level: string; score_value: number }>) =>
    api.patch('/vip-configs', { configs }),
};

// Users (developer / super_admin / merchant_owner)
export const usersApi = {
  list: (params?: Record<string, unknown>) => api.get('/users', { params }),
  get: (id: number) => api.get(`/users/${id}`),
  create: (data: Record<string, unknown>) => api.post('/users', data),
  update: (id: number, data: Record<string, unknown>) => api.put(`/users/${id}`, data),
  remove: (id: number) => api.delete(`/users/${id}`),
  resetPassword: (id: number, password?: string) =>
    api.post(`/users/${id}/reset-password`, { password }),
};

// Routes
export const routesApi = {
  list: (params?: Record<string, unknown>) => api.get('/routes', { params }),
  get: (id: number) => api.get(`/routes/${id}`),
  generate: (data: { route_date: string }) =>
    api.post('/routes/generate', data),
  assignOrder: (data: { order_id: number; driver_id: number }) =>
    api.post('/routes/assign-order', data),
  assignOrders: (data: { order_ids: number[]; driver_id: number }) =>
    api.post('/routes/assign-orders', data),
  lock: (id: number) => api.post(`/routes/${id}/lock`),
  unlock: (id: number) => api.post(`/routes/${id}/unlock`),
  reset: (id: number) => api.post(`/routes/${id}/reset`),
  resetUnassigned: (id: number) => api.post(`/routes/${id}/reset-unassigned`),
  remove: (id: number) => api.delete(`/routes/${id}`),
  reoptimize: (id: number, orderIds: number[]) =>
    api.post(`/routes/${id}/reoptimize`, { order_ids: orderIds }),
  updateStop: (routeId: number, stopId: number, data: Record<string, unknown>) =>
    api.patch(`/routes/${routeId}/stops/${stopId}`, data),
  // Full new order of one driver's stops (every stop of the assignment, once)
  reorderStops: (routeId: number, assignmentId: number, stopIds: number[]) =>
    api.post(`/routes/${routeId}/assignments/${assignmentId}/reorder`, { stop_ids: stopIds }),
  // "Optimise again": apply=false shows the distance before and after; apply=true saves it
  optimise: (routeId: number, assignmentId: number, apply: boolean) =>
    api.post(`/routes/${routeId}/assignments/${assignmentId}/optimise`, { apply }),
  undoSequenceChange: (routeId: number, changeId: number) =>
    api.post(`/routes/${routeId}/sequence-changes/${changeId}/undo`),
  // Street routes for the live map: each path is [lat, lng] points in visiting order
  roadPaths: (paths: [number, number][][]) =>
    api.post('/routes/road-paths', { paths }),
  removeStop: (routeId: number, stopId: number) =>
    api.delete(`/routes/${routeId}/stops/${stopId}`),
};

// Feature flags for current merchant
export const featuresApi = {
  list: () => api.get('/features'),
};

// Executive Dashboard (Phase 2B)
export const executiveDashboardApi = {
  summary: () => api.get('/dashboard/executive'),
};

// Customer Domain (Phase 2A) — routes live at /api/v1/customer-domain/
export const customerDomainApi = {
  profile:      (customerId: number) =>
    api.get(`/customer-domain/customers/${customerId}/profile`),
  timeline:     (customerId: number, params?: Record<string, unknown>) =>
    api.get(`/customer-domain/customers/${customerId}/timeline`, { params }),
  metrics:      (customerId: number) =>
    api.get(`/customer-domain/customers/${customerId}/metrics`),
  customerTags: (customerId: number) =>
    api.get(`/customer-domain/customers/${customerId}/tags`),
  assignTag:    (customerId: number, tagId: number) =>
    api.post(`/customer-domain/customers/${customerId}/tags/${tagId}`),
  removeTag:    (customerId: number, tagId: number) =>
    api.delete(`/customer-domain/customers/${customerId}/tags/${tagId}`),
  tags:         () => api.get('/customer-domain/tags'),
  createTag:    (data: { name: string; color?: string }) =>
    api.post('/customer-domain/tags', data),
  updateTag:    (id: number, data: { name?: string; color?: string; is_active?: boolean }) =>
    api.put(`/customer-domain/tags/${id}`, data),
  deleteTag:    (id: number) => api.delete(`/customer-domain/tags/${id}`),
};

// Merchant Platform (Phase 3) — settings/platform/*
export const merchantPlatformApi = {
  // Business Profile (company identity — merchants table)
  getProfile:         () => api.get('/settings/platform/profile'),
  updateProfile:      (data: Record<string, unknown>) => api.patch('/settings/platform/profile', data),

  // Business Identity (industry config — merchant_settings, Phase 6.2)
  getBusinessProfile:    () => api.get('/settings/platform/business'),
  updateBusinessProfile: (data: Record<string, unknown>) => api.patch('/settings/platform/business', data),

  // Operational
  getOperational:     () => api.get('/settings/platform/operational'),
  updateOperational:  (data: Record<string, unknown>) => api.patch('/settings/platform/operational', data),

  // Business Hours
  getHours:           () => api.get('/settings/platform/hours'),
  updateHours:        (data: Record<string, unknown>) => api.patch('/settings/platform/hours', data),

  // Invoice
  getInvoice:         () => api.get('/settings/platform/invoice'),
  updateInvoice:      (data: Record<string, unknown>) => api.patch('/settings/platform/invoice', data),

  // Tracking
  getTracking:        () => api.get('/settings/platform/tracking'),
  updateTracking:     (data: Record<string, unknown>) => api.patch('/settings/platform/tracking', data),

  // Notifications
  getNotifications:   () => api.get('/settings/platform/notifications'),
  updateNotifications:(data: Record<string, unknown>) => api.patch('/settings/platform/notifications', data),

  // Payment Methods
  getPaymentMethods:  () => api.get('/settings/platform/payment-methods'),
  storePaymentMethod: (data: Record<string, unknown>) => api.post('/settings/platform/payment-methods', data),
  updatePaymentMethod:(id: number, data: Record<string, unknown>) => api.patch(`/settings/platform/payment-methods/${id}`, data),
  reorderPaymentMethods:(ids: number[]) => api.patch('/settings/platform/payment-methods/reorder', { ids }),

  // Cashiers (use existing SettingsController endpoints)
  getCashiers:        () => api.get('/settings/cashiers'),
  storeCashier:       (name: string) => api.post('/settings/cashiers', { name }),
  destroyCashier:     (id: number) => api.delete(`/settings/cashiers/${id}`),

  // Clusters (use existing SettingsController endpoints)
  getClusters:        () => api.get('/settings/clusters'),
  storeCluster:       (name: string) => api.post('/settings/clusters', { name }),
  destroyCluster:     (id: number) => api.delete(`/settings/clusters/${id}`),

  // Branches
  getBranches:        () => api.get('/settings/platform/branches'),
  storeBranch:        (data: Record<string, unknown>) => api.post('/settings/platform/branches', data),
  updateBranch:       (id: number, data: Record<string, unknown>) => api.patch(`/settings/platform/branches/${id}`, data),
  destroyBranch:      (id: number) => api.delete(`/settings/platform/branches/${id}`),
};

// ─── Super Admin Platform (Phase 5.2 / 5.2A) ──────────────────────────────

export const adminApi = {
  // Applications
  listApplications: (params?: Record<string, unknown>) =>
    api.get('/admin/applications', { params }),
  createApplication: (data: Record<string, unknown>) =>
    api.post('/admin/applications', data),
  getApplication: (id: number) =>
    api.get(`/admin/applications/${id}`),
  updateApplication: (id: number, data: Record<string, unknown>) =>
    api.patch(`/admin/applications/${id}`, data),
  approveApplication: (id: number) =>
    api.patch(`/admin/applications/${id}/approve`),
  approveApplicationAsKirim: (id: number) =>
    api.patch(`/admin/applications/${id}/approve-kirim`),
  rejectApplication: (id: number, rejection_reason: string) =>
    api.patch(`/admin/applications/${id}/reject`, { rejection_reason }),
  requestInfoApplication: (id: number, notes?: string) =>
    api.patch(`/admin/applications/${id}/request-info`, { notes }),
  updateApplicationNotes: (id: number, notes: string) =>
    api.patch(`/admin/applications/${id}/notes`, { notes }),
  deleteApplication: (id: number) =>
    api.delete(`/admin/applications/${id}`),

  convertMerchantToKirim: (id: number) =>
    api.post(`/admin/merchants/${id}/convert-kirim`),

  // Merchant directory
  listMerchants: (params?: Record<string, unknown>) =>
    api.get('/admin/merchants', { params }),
  getMerchant: (id: number) =>
    api.get(`/admin/merchants/${id}`),
  updateMerchantStatus: (id: number, status: string) =>
    api.patch(`/admin/merchants/${id}/status`, { status }),
  getMerchantUsers: (id: number, params?: Record<string, unknown>) =>
    api.get(`/admin/merchants/${id}/users`, { params }),
  getMerchantDeliverySummary: (id: number) =>
    api.get(`/admin/merchants/${id}/delivery-summary`),
  getMerchantFeatures: (id: number) =>
    api.get(`/admin/merchants/${id}/features`),
  updateMerchantFeature: (id: number, featureKey: string, enabled: boolean) =>
    api.patch(`/admin/merchants/${id}/features/${featureKey}`, { enabled }),
  getMerchantUsage: (id: number) =>
    api.get(`/admin/merchants/${id}/usage`),
  getMerchantActivity: (id: number, params?: Record<string, unknown>) =>
    api.get(`/admin/merchants/${id}/activity`, { params }),
  resetMerchantUserPassword: (merchantId: number, userId: number) =>
    api.patch(`/admin/merchants/${merchantId}/users/${userId}/reset-password`),
  deactivateMerchantUser: (merchantId: number, userId: number) =>
    api.patch(`/admin/merchants/${merchantId}/users/${userId}/deactivate`),
  reactivateMerchantUser: (merchantId: number, userId: number) =>
    api.patch(`/admin/merchants/${merchantId}/users/${userId}/reactivate`),
  deleteMerchantUser: (merchantId: number, userId: number) =>
    api.delete(`/admin/merchants/${merchantId}/users/${userId}`),

  // Plans (CRUD + lifecycle)
  listPlans: (params?: Record<string, unknown>) => api.get('/admin/plans', { params }),
  getPlan: (id: number) => api.get(`/admin/plans/${id}`),
  createPlan: (data: Record<string, unknown>) => api.post('/admin/plans', data),
  updatePlan: (id: number, data: Record<string, unknown>) => api.patch(`/admin/plans/${id}`, data),
  togglePlan: (id: number) => api.patch(`/admin/plans/${id}/toggle`),
  duplicatePlan: (id: number) => api.post(`/admin/plans/${id}/duplicate`),
  archivePlan: (id: number) => api.patch(`/admin/plans/${id}/archive`),
  restorePlan: (id: number) => api.patch(`/admin/plans/${id}/restore`),
  deletePlan: (id: number) => api.delete(`/admin/plans/${id}`),

  // Subscriptions (view + lifecycle)
  listSubscriptions: (params?: Record<string, unknown>) =>
    api.get('/admin/subscriptions', { params }),
  getSubscription: (id: number) =>
    api.get(`/admin/subscriptions/${id}`),
  changePlan: (subId: number, planId: number) =>
    api.patch(`/admin/subscriptions/${subId}/change-plan`, { plan_id: planId }),
  pauseSubscription: (subId: number) =>
    api.patch(`/admin/subscriptions/${subId}/pause`),
  resumeSubscription: (subId: number) =>
    api.patch(`/admin/subscriptions/${subId}/resume`),
  extendTrial: (subId: number, days: number) =>
    api.patch(`/admin/subscriptions/${subId}/extend-trial`, { days }),
  activateSubscription: (subId: number) =>
    api.patch(`/admin/subscriptions/${subId}/activate`),
  expireSubscription: (subId: number) =>
    api.patch(`/admin/subscriptions/${subId}/expire`),
  cancelSubscription: (subId: number) =>
    api.patch(`/admin/subscriptions/${subId}/cancel`),

  // Platform Dashboard (Phase 5.3)
  getDashboard: () =>
    api.get('/admin/dashboard'),
  getHealth: () =>
    api.get('/admin/health'),
  getActivity: (params?: Record<string, unknown>) =>
    api.get('/admin/activity', { params }),
  globalSearch: (q: string) =>
    api.get('/admin/search', { params: { q } }),
  getGoogleApiAnalytics: () =>
    api.get('/admin/analytics/google-api'),

  // Platform Settings (Phase 5.3)
  getPlatformSettings: () =>
    api.get('/admin/platform/settings'),
  updatePlatformSettings: (settings: Record<string, unknown>) =>
    api.patch('/admin/platform/settings', { settings }),

  // Merchant Support Console (Phase 5.3)
  getMerchantSupport: (id: number) =>
    api.get(`/admin/merchants/${id}/support`),
  updateMerchantSupportNotes: (id: number, data: { support_notes?: string | null; internal_notes?: string | null }) =>
    api.patch(`/admin/merchants/${id}/support-notes`, data),

  // Trial Merchant provisioning (RC1)
  createTrialMerchant: (data: Record<string, unknown>) =>
    api.post('/admin/trial-merchants', data),
  deleteTrialMerchant: (merchantId: number) =>
    api.delete(`/admin/trial-merchants/${merchantId}`),

  // CRM Prospects
  listCrmProspects: (params?: Record<string, unknown>) =>
    api.get('/admin/crm', { params }),
  getCrmStats: () =>
    api.get('/admin/crm/stats'),
  createCrmProspect: (data: Record<string, unknown>) =>
    api.post('/admin/crm', data),
  updateCrmProspect: (id: number, data: Record<string, unknown>) =>
    api.patch(`/admin/crm/${id}`, data),
  deleteCrmProspect: (id: number) =>
    api.delete(`/admin/crm/${id}`),
  importCrmProspects: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/admin/crm/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  previewCrmImport: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/admin/crm/import/preview', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  downloadCrmTemplate: () =>
    api.get('/admin/crm/template', { responseType: 'blob' }),

  // CRM Activities
  listCrmActivities: (prospectId: number) =>
    api.get(`/admin/crm/${prospectId}/activities`),
  addCrmActivity: (prospectId: number, data: { type: string; content: string }) =>
    api.post(`/admin/crm/${prospectId}/activities`, data),
  deleteCrmActivity: (prospectId: number, activityId: number) =>
    api.delete(`/admin/crm/${prospectId}/activities/${activityId}`),

  // CRM Message Templates
  listCrmTemplates: () =>
    api.get('/admin/crm-templates'),
  createCrmTemplate: (data: Record<string, unknown>) =>
    api.post('/admin/crm-templates', data),
  updateCrmTemplate: (id: number, data: Record<string, unknown>) =>
    api.patch(`/admin/crm-templates/${id}`, data),
  deleteCrmTemplate: (id: number) =>
    api.delete(`/admin/crm-templates/${id}`),
  previewCrmTemplate: (id: number, vars: Record<string, string>) =>
    api.post(`/admin/crm-templates/${id}/preview`, vars),

  // Customer Intelligence (cross-merchant, super_admin only)
  searchCustomers: (params?: Record<string, unknown>) =>
    api.get('/admin/customers/search', { params }),

  // Platform Growth — compact merchant list for the merchant selector
  merchantGrowthTargets: () =>
    api.get('/admin/merchants/growth-targets'),

  // Credit packs
  listCreditPacks: () =>
    api.get('/admin/credit-packs'),
  grantCredits: (subscriptionId: number, pack_slug: string, note?: string) =>
    api.post(`/admin/subscriptions/${subscriptionId}/grant-credits`, { pack_slug, note }),

  // Release checklist
  getReleaseChecklist: () =>
    api.get('/admin/release-checklist'),

  // Hontal Kirim admin
  kirim: {
    merchants:        ()                                         => api.get('/admin/kirim/merchants'),
    merchantDetail:   (id: number)                              => api.get(`/admin/kirim/merchants/${id}`),
    createMerchant:   (data: Record<string, unknown>)           => api.post('/admin/kirim/merchants', data),
    topup:            (merchantId: number, amountIdr: number, note?: string) =>
      api.post('/admin/kirim/merchants/topup', { merchant_id: merchantId, amount_idr: amountIdr, note }),
    convertToSistem:  (id: number)                              => api.post(`/admin/kirim/merchants/${id}/convert-sistem`),
    dispatchers:      ()                                         => api.get('/admin/kirim/team/dispatchers'),
    mitraDrivers:     ()                                         => api.get('/admin/kirim/team/drivers'),
    createDispatcher: (data: Record<string, unknown>)           => api.post('/admin/kirim/team/dispatchers', data),
    createDriver:     (data: Record<string, unknown>)           => api.post('/admin/kirim/team/drivers', data),
  },
};

// Public API — no auth token, different base path
const publicHttp = axios.create({
  baseURL: (process.env.NEXT_PUBLIC_API_URL?.replace('/api/v1', '') ?? 'http://localhost:8000') + '/api/public',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

export const publicApi = {
  registerInterest: (data: Record<string, unknown>) =>
    publicHttp.post('/register-interest', data),
  plans:        () => publicHttp.get('/plans'),
  features:     () => publicHttp.get('/features'),
  faq:          () => publicHttp.get('/faq'),
  testimonials: () => publicHttp.get('/testimonials'),
};

// Merchant Subscription (merchant-facing)
export const subscriptionApi = {
  getOwn: () => api.get('/subscription'),
};

// WhatsApp notifications (owner) — everything off until switched on
export const whatsappApi = {
  overview:       () => api.get('/whatsapp/settings'),
  updateSettings: (data: Record<string, unknown>) => api.put('/whatsapp/settings', data),
  connect:        (data: { phone_number_id: string; waba_id?: string | null; access_token?: string; app_secret?: string }) =>
    api.post('/whatsapp/account', data),
  refresh:        () => api.post('/whatsapp/account/refresh'),
  metaCheck:      () => api.post('/whatsapp/account/meta-check'),
  disconnect:     () => api.delete('/whatsapp/account'),
  test:           (data: { to: string; template_id?: number | null }) => api.post('/whatsapp/test', data),
  templates:      () => api.get('/whatsapp/templates'),
  createTemplate: (data: Record<string, unknown>) => api.post('/whatsapp/templates', data),
  updateTemplate: (id: number, data: Record<string, unknown>) => api.put(`/whatsapp/templates/${id}`, data),
  deleteTemplate: (id: number) => api.delete(`/whatsapp/templates/${id}`),
  syncTemplates:  () => api.post('/whatsapp/templates/sync'),
  copyStandardTemplates: () => api.post('/whatsapp/templates/copy-standard'),
  submitTemplate: (id: number) => api.post(`/whatsapp/templates/${id}/submit`),
  // "Hubungkan WhatsApp": the Embedded Signup result (the code is exchanged on the server at once)
  completeSignup: (data: { event: string; data: Record<string, unknown>; code: string | null }) => api.post('/whatsapp/embedded-signup', data),
  attention:      () => api.get('/whatsapp/attention'),
  resolveAttention: (conversationId: number) => api.post(`/whatsapp/conversations/${conversationId}/resolve`),
  orderMessages:  (orderId: number) => api.get(`/orders/${orderId}/whatsapp-messages`),
  startOrder:     (conversationId: number) => api.post(`/whatsapp/chats/${conversationId}/start-order`),
};

// Admin alerts: the dashboard bell and web push devices
export const alertsApi = {
  list:     () => api.get('/alerts'),
  markRead: (ids?: number[]) => api.post('/alerts/read', ids ? { ids } : {}),
};

export const pushApi = {
  key:         () => api.get('/push/key'),
  subscribe:   (subscription: PushSubscriptionJSON) => api.post('/push/subscriptions', subscription),
  unsubscribe: (endpoint: string) => api.delete('/push/subscriptions', { data: { endpoint } }),
  test:        () => api.post('/push/test'),
};

// CRM — customer buying habits
// Follow-up & promo from the admins' own WhatsApp (click-to-chat): owner settings and the CRM buttons
export const outreachApi = {
  overview:    () => api.get('/whatsapp/outreach'),
  update:      (data: Record<string, unknown>) => api.put('/whatsapp/outreach', data),
  savePromo:   (data: Record<string, unknown>, id?: number) => (id ? api.put(`/whatsapp/outreach/promos/${id}`, data) : api.post('/whatsapp/outreach/promos', data)),
  deletePromo: (id: number) => api.delete(`/whatsapp/outreach/promos/${id}`),
  options:     (customerId: number) => api.get(`/crm/outreach/customers/${customerId}`),
  open:        (customerId: number, kind: string, promoId: number | null) => api.post('/crm/outreach/open', { customer_id: customerId, kind, promo_id: promoId }),
  consent:     (customerId: number, status: 'yes' | 'no' | null) => api.put(`/crm/outreach/customers/${customerId}/consent`, { status }),
};

export const crmApi = {
  customerHabits: (refresh = false) =>
    api.get('/crm/customer-habits', { params: refresh ? { refresh: 1 } : undefined }),
  // "Follow up today": the day's most urgent due and overdue customers (capped; `limit` shows more);
  // tick them "OK" (done) or untick
  followUps: (limit?: number) => api.get('/crm/follow-ups', { params: limit ? { limit } : undefined }),
  markFollowUps: (customerIds: number[], done: boolean, limit?: number) =>
    api.post('/crm/follow-ups', { customer_ids: customerIds, done, ...(limit ? { limit } : {}) }),
};

// Business Intelligence (Phase 4.1) — existing endpoints untouched
export const biApi = {
  overview:   (month?: string) => api.get('/bi/overview', { params: month ? { month } : undefined }),
  customers:  () => api.get('/bi/customers'),
  operations: () => api.get('/bi/operations'),
  drivers:    () => api.get('/bi/drivers'),
  branches:   () => api.get('/bi/branches'),
  products:   () => api.get('/bi/products'),
  areas:      () => api.get('/bi/areas'),
  attention:  () => api.get('/bi/attention'),
};

// Growth Dashboard V1 (GD1)
// Hontal Delivery billing — the merchant's own sales summary, agreement, commission and invoices
export const billingApi = {
  summary: (month: string) => api.get('/billing/summary', { params: { month } }),
  account: (month: string) => api.get('/billing/account', { params: { month } }),
  invoice: (id: number) => api.get(`/billing/invoices/${id}`),
  reportPayment: (id: number, reference: string) => api.post(`/billing/invoices/${id}/payment`, { reference }),
};

// Hontal Delivery billing across merchants (super admin)
export const adminBillingApi = {
  overview: (month: string) => api.get('/admin/billing/overview', { params: { month } }),
  merchant: (id: number, month: string) => api.get(`/admin/billing/merchants/${id}`, { params: { month } }),
  createAgreement: (merchantId: number, data: Record<string, unknown>) => api.post(`/admin/billing/merchants/${merchantId}/agreements`, data),
  updateAgreement: (id: number, data: Record<string, unknown>) => api.patch(`/admin/billing/agreements/${id}`, data),
  activate: (id: number) => api.post(`/admin/billing/agreements/${id}/activate`),
  end: (id: number, data: { last_day: string; reason?: string }) => api.post(`/admin/billing/agreements/${id}/end`, data),
  preview: (id: number, month: string) => api.get(`/admin/billing/agreements/${id}/preview`, { params: { month } }),
  issue: (id: number, month: string) => api.post(`/admin/billing/agreements/${id}/invoices`, { month }),
  issueSetup: (id: number, installment: number | null) => api.post(`/admin/billing/agreements/${id}/setup-invoices`, { installment }),
  invoice: (id: number) => api.get(`/admin/billing/invoices/${id}`),
  markPaid: (id: number, data: { paid_on: string; reference?: string }) => api.post(`/admin/billing/invoices/${id}/paid`, data),
  void: (id: number, reason: string) => api.post(`/admin/billing/invoices/${id}/void`, { reason }),
  settings: () => api.get('/admin/billing/settings'),
  updateSettings: (data: { bank_name: string; bank_account_holder: string; bank_account_number: string; payment_note: string }) => api.put('/admin/billing/settings', data),
  baseline: (agreementId: number) => api.get(`/admin/billing/agreements/${agreementId}/baseline`),
  startBaseline: (agreementId: number) => api.post(`/admin/billing/agreements/${agreementId}/baseline/start`),
  lockBaseline: (agreementId: number, acquisitionLaunchedOn: string) => api.post(`/admin/billing/agreements/${agreementId}/baseline/lock`, { acquisition_launched_on: acquisitionLaunchedOn, confirm: true }),
  correctBaseline: (agreementId: number, data: { action: 'add' | 'remove'; customer_ids: number[]; reason: string }) => api.post(`/admin/billing/agreements/${agreementId}/baseline/correct`, data),
  customerImport: (merchantId: number, enabled: boolean, reason: string) => api.post(`/admin/billing/merchants/${merchantId}/customer-import`, { enabled, reason }),
};

export const growthApi = {
  executive:  () => api.get('/bi/growth/executive'),
  sales:      (period?: 'weekly' | 'monthly') =>
    api.get('/bi/growth/sales', { params: period ? { period } : undefined }),
  // Revenue per month for the progress chart (6 or 12 months)
  revenueTrend:      (months: 6 | 12) => api.get('/bi/growth/revenue-trend', { params: { months } }),
  customers:         () => api.get('/bi/growth/customers'),
  operationsMetrics: () => api.get('/bi/growth/operations'),
  reports:           (period?: 'monthly' | 'quarterly' | 'yearly') =>
    api.get('/bi/growth/reports', { params: period ? { period } : undefined }),

  // Marketing Campaigns
  listMarketing:    () => api.get('/bi/growth/marketing'),
  whatsappAds:      (days: number) => api.get('/bi/growth/whatsapp-ads', { params: { days } }),
  createCampaign:   (data: Record<string, unknown>) => api.post('/bi/growth/marketing', data),
  updateCampaign:   (id: number, data: Record<string, unknown>) =>
    api.put(`/bi/growth/marketing/${id}`, data),
  deleteCampaign:   (id: number) => api.delete(`/bi/growth/marketing/${id}`),

  // Goals
  listGoals:   () => api.get('/bi/growth/goals'),
  createGoal:  (data: Record<string, unknown>) => api.post('/bi/growth/goals', data),
  updateGoal:  (id: number, data: Record<string, unknown>) =>
    api.put(`/bi/growth/goals/${id}`, data),
  deleteGoal:  (id: number) => api.delete(`/bi/growth/goals/${id}`),
};

// Driver App
export const driverApi = {
  me: () => api.get('/driver/me'),
  today: () => api.get('/driver/today'),
  updateLocation: (lat: number, lng: number, accuracy?: number) =>
    api.patch('/driver/location', { latitude: lat, longitude: lng, accuracy_m: accuracy }),
  updateStatus: (status: string) => api.patch('/driver/status', { status }),
  deliver: (stopId: number, formData: FormData) =>
    api.post(`/driver/stops/${stopId}/deliver`, formData),
  fail: (stopId: number, reason: string) =>
    api.post(`/driver/stops/${stopId}/fail`, { reason }),
  history: () => api.get('/driver/history'),
};

// Inventory — products, units, and the stock ledger (feature flag: `inventory`)
export const inventoryApi = {
  summary:   () => api.get('/inventory/summary'),
  products:  (params?: Record<string, unknown>) => api.get('/inventory/products', { params }),
  product:   (id: number) => api.get(`/inventory/products/${id}`),
  create:    (data: Record<string, unknown>) => api.post('/inventory/products', data),
  update:    (id: number, data: Record<string, unknown>) => api.put(`/inventory/products/${id}`, data),
  remove:    (id: number) => api.delete(`/inventory/products/${id}`),
  bulk:      (action: 'activate' | 'deactivate' | 'delete', ids: number[]) =>
    api.post('/inventory/products/bulk', { action, ids }),
  stockIn:   (data: Record<string, unknown>) => api.post('/inventory/stock-in', data),
  stockOut:  (data: Record<string, unknown>) => api.post('/inventory/stock-out', data),
  adjust:    (data: Record<string, unknown>) => api.post('/inventory/adjustments', data),
  movements: (params?: Record<string, unknown>) => api.get('/inventory/movements', { params }),
};

// POS / Kasir (feature flag: `pos`)
export const posApi = {
  products:     (search?: string) => api.get('/pos/products', { params: search ? { search } : {} }),
  transactions: (params?: Record<string, unknown>) => api.get('/pos/transactions', { params }),
  transaction:  (id: number) => api.get(`/pos/transactions/${id}`),
  create:       (data: Record<string, unknown>) => api.post('/pos/transactions', data),
};

// The owner's chatbot texts (the page Hontal shows per merchant; every change waits for Hontal)
export const chatbotApi = {
  overview:       () => api.get('/chatbot'),
  saveText:       (key: string, text: string | null) => api.put(`/chatbot/texts/${key}`, { text }),
  switchText:     (key: string, enabled: boolean) => api.put(`/chatbot/texts/${key}/switch`, { enabled }),
  addQuestion:    (data: { title: string; phrases: string[]; reply: string }) => api.post('/chatbot/questions', data),
  updateQuestion: (id: number, data: { title: string; phrases: string[]; reply: string }) => api.put(`/chatbot/questions/${id}`, data),
  deleteQuestion: (id: number) => api.delete(`/chatbot/questions/${id}`),
  cancel:         (id: number) => api.delete(`/chatbot/${id}/pending`),
  test:           (text: string) => api.post('/chatbot/test', { text }),
};

// Chat data, merchant owner: consent, retention, own export, delete all
export const chatDataApi = {
  overview:      () => api.get('/chat-data'),
  settings:      (data: { training_consent?: boolean; retention_months?: number }) => api.put('/chat-data/settings', data),
  exportPreview: (data: Record<string, unknown>) => api.post('/chat-data/export/preview', data),
  exportFile:    (data: Record<string, unknown>) => api.post('/chat-data/export', data, { responseType: 'blob' }),
  deleteAll:     (confirm: string) => api.post('/chat-data/delete-all', { confirm }),
};

// Chat data, Hontal admin: imports, exports, Hontal's switches per merchant
export const adminChatDataApi = {
  merchants:     () => api.get('/admin/chat-data/merchants'),
  merchant:      (id: number) => api.get(`/admin/chat-data/merchants/${id}`),
  settings:      (id: number, data: Record<string, unknown>) => api.put(`/admin/chat-data/merchants/${id}/settings`, data),
  importPreview: (id: number, files: File[], dateOrder?: string) => {
    const form = new FormData();
    files.forEach((f) => form.append('files[]', f));
    if (dateOrder) form.append('date_order', dateOrder);
    return api.post(`/admin/chat-data/merchants/${id}/import/preview`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  importAgain:   (id: number, token: string, dateOrder: string) => api.post(`/admin/chat-data/merchants/${id}/import/again`, { token, date_order: dateOrder }),
  importSave:    (id: number, data: { token: string; business_senders: string[]; date_order?: string }) => api.post(`/admin/chat-data/merchants/${id}/import`, data),
  deleteBatch:   (batchId: number) => api.delete(`/admin/chat-data/batches/${batchId}`),
  exportPreview: (id: number, data: Record<string, unknown>) => api.post(`/admin/chat-data/merchants/${id}/export/preview`, data),
  exportFile:    (id: number, data: Record<string, unknown>) => api.post(`/admin/chat-data/merchants/${id}/export`, data, { responseType: 'blob' }),
};

// Bot training per merchant (Hontal admin)
const bt = (id: number, path = '') => `/admin/bot-training/merchants/${id}${path ? `/${path}` : ''}`;
export const adminBotTrainingApi = {
  overview:     (id: number) => api.get(bt(id)),
  analyze:      (id: number, limit?: number) => api.post(bt(id, 'analyze'), limit ? { limit } : {}),
  labels:       (id: number, intent?: string, uncertain?: boolean) => api.get(bt(id, 'labels'), { params: { ...(intent ? { intent } : {}), ...(uncertain ? { uncertain: 1 } : {}) } }),
  relabel:      (id: number, labelId: number, intent: string) => api.put(bt(id, `labels/${labelId}`), { intent }),
  drafts:       (id: number) => api.post(bt(id, 'drafts')),
  saveEntry:    (id: number, data: { intent?: string | null; questions: string[]; answer: string }, entryId?: number) =>
    entryId ? api.put(bt(id, `kb/${entryId}`), data) : api.post(bt(id, 'kb'), data),
  entryAction:  (id: number, entryId: number, action: 'approve' | 'reject' | 'archive') => api.post(bt(id, `kb/${entryId}/${action}`)),
  bulkEntries:  (id: number, ids: number[], action: 'approve' | 'reject' | 'archive') => api.post(bt(id, 'kb-bulk'), { ids, action }),
  bulkExamples: (id: number, ids: number[], action: 'approve' | 'reject' | 'archive') => api.post(bt(id, 'examples-bulk'), { ids, action }),
  versions:     (id: number, key: string) => api.get(bt(id, `kb-versions/${key}`)),
  saveStyle:    (id: number, data: Record<string, unknown>) => api.put(bt(id, 'style'), data),
  approveStyle: (id: number, styleId: number) => api.post(bt(id, `style/${styleId}/approve`)),
  saveExample:  (id: number, data: Record<string, unknown>) => api.post(bt(id, 'examples'), data),
  exampleAction: (id: number, exampleId: number, action: 'approve' | 'reject' | 'archive') => api.post(bt(id, `examples/${exampleId}/${action}`)),
  createEvalSet: (id: number, size: number) => api.post(bt(id, 'eval-sets'), { size }),
  runEval:      (id: number, setId: number, includeDrafts: boolean) => api.post(bt(id, `eval-sets/${setId}/run`), { include_drafts: includeDrafts }),
  evalRun:      (id: number, runId: number) => api.get(bt(id, `eval-runs/${runId}`)),
  rate:         (id: number, resultId: number, rating: string) => api.put(bt(id, `eval-results/${resultId}`), { rating }),
  shadow:       (id: number) => api.get(bt(id, 'shadow')),
  rateShadow:   (id: number, draftId: number, rating: string) => api.put(bt(id, `shadow/${draftId}`), { rating }),
};

/** Saves a blob response as a file (the name from Content-Disposition) */
export function saveDownload(res: { data: Blob; headers: Record<string, unknown> }, fallback: string) {
  const disposition = String(res.headers['content-disposition'] ?? '');
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallback;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The merchant's public business page (app.hontal.id/toko/…), owner only
export const businessPageApi = {
  get:    () => api.get('/business-page'),
  update: (data: Record<string, unknown>) => api.put('/business-page', data),
};

// Hontal admin: WhatsApp accounts shared through Embedded Signup, and Hontal's Meta app
export const adminWhatsappApi = {
  overview:      () => api.get('/admin/whatsapp/onboarding'),
  metaCheck:     (accountId: number) => api.post(`/admin/whatsapp/accounts/${accountId}/meta-check`),
  saveMeta:      (data: Record<string, unknown>) => api.put('/admin/whatsapp/onboarding/meta', data),
  discover:      () => api.post('/admin/whatsapp/onboarding/discover'),
  refresh:       (id: number) => api.post(`/admin/whatsapp/onboarding/${id}/refresh`),
  attach:        (id: number, data: { merchant_id: number; phone_number_id?: string | null; pin?: string | null; replace?: boolean }) =>
    api.post(`/admin/whatsapp/onboarding/${id}/attach`, data),
  sync:          (id: number) => api.post(`/admin/whatsapp/onboarding/${id}/sync`),
  copyTemplates: (id: number) => api.post(`/admin/whatsapp/onboarding/${id}/templates`),
  templates:     (id: number) => api.get(`/admin/whatsapp/onboarding/${id}/templates`),
  ignore:        (id: number) => api.post(`/admin/whatsapp/onboarding/${id}/ignore`),
};

// Hontal: which merchants see the chatbot page, and approving their changes (super admin)
export const adminChatbotApi = {
  merchants:  () => api.get('/admin/chatbot/merchants'),
  merchant:   (id: number) => api.get(`/admin/chatbot/merchants/${id}`),
  visibility: (id: number, visible: boolean, reason: string) => api.post(`/admin/chatbot/merchants/${id}/visibility`, { visible, reason }),
  pending:    (merchantId?: number) => api.get('/admin/chatbot/pending', { params: merchantId ? { merchant_id: merchantId } : {} }),
  approve:    (id: number) => api.post(`/admin/chatbot/${id}/approve`),
  approveMany: (ids: number[]) => api.post('/admin/chatbot/approve', { ids }),
  reject:     (id: number, note: string) => api.post(`/admin/chatbot/${id}/reject`, { note }),
};
