export type UserRole = 'super_admin' | 'developer' | 'owner' | 'merchant_owner' | 'dispatcher' | 'driver' | 'kasir' | 'merchant_ops' | 'hontal_dispatcher';

export interface User {
  id: number;
  ulid: string;
  merchant_id?: number | null;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  is_active: boolean;
  can_logout?: boolean;
  last_login_at?: string | null;
  merchant?: Merchant;
}

export interface Merchant {
  id: number;
  ulid: string;
  company_name: string;
  slug: string;
  address: string;
  phone: string;
  email: string;
  timezone: string;
  merchant_type?: 'sistem' | 'kirim' | 'internal' | null;
  settings?: MerchantSetting;
}

export interface MerchantSetting {
  depot_address: string;
  depot_latitude: number | null;
  depot_longitude: number | null;
  max_stops_per_driver: number;
  klotter_size: number;
  working_hours_start: string;
  working_hours_end: string;
  routing_algorithm: string;
  routing_mode: string;
  two_opt_enabled: boolean;
  batch_enforcement: boolean;
  distance_matrix_cache_ttl: number | null;
  location_validation_radius: number;
  location_change_warning_radius: number;
}

export type LocationSource = 'google_maps_link' | 'manual_pin' | 'address_geocoding' | 'unknown';
export type LocationConfidence = 'high' | 'medium' | 'low';

export interface DepotDistance {
  distance_km: number;
  radius_km: number;
  exceeds_radius: boolean;
}

export interface Customer {
  id: number;
  ulid: string;
  customer_name: string;
  phone: string;
  default_address: string;
  default_latitude: number | null;
  default_longitude: number | null;
  location_source: LocationSource;
  location_last_verified_at: string | null;
  vip_level: 'standard' | 'silver' | 'gold' | 'platinum';
  is_active: boolean;
  notes: string | null;
  created_at: string;
  total_belanja?: number;
  avg_belanja_per_month?: number;
  cluster?: string | null;
}

export interface Driver {
  id: number;
  ulid: string;
  driver_name: string;
  phone: string;
  vehicle_type: string;
  vehicle_plate: string;
  vehicle_nickname?: string | null;
  vehicle_image_path?: string | null;
  status: 'available' | 'on_delivery' | 'delivering' | 'break' | 'off_duty' | 'offline';
  current_lat: number | null;
  current_lng: number | null;
  last_seen: string | null;
  user?: User;
}

export type OrderStatus = 'pending' | 'assigned' | 'in_transit' | 'delivered' | 'failed' | 'cancelled';

export type CashierName = string;

export type PaymentMethod = string;

export interface OrderItem {
  name: string;
  quantity?: number | null;
  notes?: string | null;
}

export interface DeliveryOrder {
  id: number;
  ulid: string;
  /** Delivered (every order before pricing v2, and chat orders) or picked up at the store */
  fulfilment?: 'delivery' | 'pickup';
  delivery_type?: 'merchant_managed' | 'hontal_kirim' | null;
  /** Random token for public tracking links (/track/{token}) */
  tracking_token?: string | null;
  order_number: string;
  customer_id: number;
  customer_name: string;
  customer_phone: string;
  product_name: string;
  items?: OrderItem[] | null;
  order_value: number;
  delivery_address: string;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  requested_delivery_date: string;
  requested_delivery_start: string | null;
  requested_delivery_end: string | null;
  status: OrderStatus;
  notes: string | null;
  delivery_notes?: string | null;
  /** Block, house number, landmark the customer gave (chat orders), apart from the map address */
  address_detail?: string | null;
  cashier_name: CashierName | null;
  payment_method: PaymentMethod | null;
  order_created_at: string;
  assigned_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  failed_at: string | null;
  driver_id: number | null;
  route_sequence: number | null;
  driver?: Driver | null;
  customer?: Customer;
}

export interface RouteStop {
  id: number;
  stop_sequence: number;
  order: DeliveryOrder;
  distance_score: number;
  waiting_score: number;
  window_score: number;
  vip_score: number;
  total_score: number;
  is_locked: boolean;
  is_manually_placed: boolean;
  estimated_arrival?: string;
}

export interface RouteAssignment {
  id: number;
  driver: Pick<Driver, 'id' | 'driver_name' | 'phone' | 'status' | 'current_lat' | 'current_lng' | 'last_seen'> | null;
  stops: RouteStop[];
  total_distance_m: number;
  total_stops: number;
  status: string;
}

export type RoutingMode = 'economy' | 'balanced' | 'optimized';

export interface Route {
  id: number;
  ulid: string;
  route_date: string;
  status: 'draft' | 'active' | 'completed' | 'cancelled';
  generation_method: string;
  total_stops: number;
  total_drivers: number;
  total_distance_m: number | null;
  locked_at: string | null;
  assignments: RouteAssignment[];
  created_at: string;
  // V2 analytics
  routing_mode: RoutingMode | null;
  distance_before_optimization_m: number | null;
  optimization_saving_m: number | null;
  google_calls: number;
  cache_hits: number;
  quality_score: number | null;
  batch_count: number;
}

export interface LiveDriver {
  driver_id: number;
  driver_name: string;
  vehicle_plate?: string;
  vehicle_type: string;
  status: Driver['status'];
  lat: number | null;
  lng: number | null;
  last_seen: string | null;
  today_stops?: number;
  delivered_stops?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
}

export interface ApiResponse<T> {
  data: T;
}

// ─── Customer Domain (Phase 2A) ───────────────────────────────────

export type HealthStatus = 'healthy' | 'active' | 'at_risk' | 'dormant' | 'lost';
export type CustomerSegmentKey = 'vip' | 'high_value' | 'returning' | 'new' | 'dormant';

export interface CustomerTag {
  id: number;
  merchant_id: number;
  name: string;
  color: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerProfile {
  id: number;
  customer_id: number;
  merchant_id: number;
  first_order_at: string | null;
  last_order_at: string | null;
  total_orders: number;
  total_deliveries: number;
  total_failed: number;
  total_spending: number;
  avg_order_value: number;
  avg_delivery_time_hours: number | null;
  preferred_payment: string | null;
  preferred_delivery_time: string | null;
  health_status: HealthStatus;
  segment: CustomerSegmentKey;
  last_health_check_at: string | null;
  last_segment_check_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerTimeline {
  id: number;
  customer_id: number;
  merchant_id: number;
  event_type: string;
  event_data: Record<string, unknown> | null;
  actor_id: number | null;
  actor_role: string | null;
  occurred_at: string;
  created_at: string;
}

export interface CustomerMetrics {
  total_spending: number;
  avg_order_value: number;
  avg_delivery_time_hours: number | null;
  total_deliveries: number;
  total_orders: number;
  total_failed: number;
  success_rate: number | null;
  first_order_at: string | null;
  last_order_at: string | null;
  preferred_payment: string | null;
  preferred_delivery_time: string | null;
  health_status: HealthStatus;
  segment: CustomerSegmentKey;
}

// ─── Executive Dashboard (Phase 2B) ──────────────────────────────

export interface DashboardOperationsToday {
  revenue: number;
  orders: number;
  deliveries_completed: number;
  active_drivers: number;
  success_rate: number | null;
}

export interface DashboardBusinessMonth {
  revenue: number;
  orders: number;
  avg_order_value: number;
  repeat_customers: number;
  new_customers: number;
  customer_growth_pct: number;
}

export interface DashboardCustomerHealth {
  total: number;
  new_this_month: number;
  repeat: number | null;
  dormant: number | null;
  growth_pct: number;
}

export interface DashboardClusterRow {
  cluster: string;
  total_orders: number;
  revenue: number;
  deliveries: number;
  success_rate: number | null;
}

export interface DashboardActivity {
  id: number;
  order_number: string;
  customer_name: string;
  status: string;
  driver_name: string | null;
  occurred_at: string;
}

export interface DashboardAttentionItem {
  type: string;
  label: string;
  count: number;
  severity: 'error' | 'warning' | 'info';
}

export interface ExecutiveDashboardData {
  operations_today: DashboardOperationsToday;
  business_this_month: DashboardBusinessMonth;
  customer_health: DashboardCustomerHealth;
  cluster_summary: DashboardClusterRow[];
  recent_activity: DashboardActivity[];
  requires_attention: DashboardAttentionItem[];
}

// ─── Platform (Phase 5.2 / 5.2A) — Super Admin ───────────────────

export interface PlatformPlan {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  monthly_price: number;
  trial_days: number;
  delivery_limit: number | null;
  branch_limit: number | null;
  driver_limit: number | null;
  customer_limit: number | null;
  features: string[] | null;
  is_active: boolean;
  display_order: number;
  deleted_at: string | null;
  subscriber_count?: number;
}

export type ApplicationStatus = 'pending' | 'review' | 'approved' | 'rejected' | 'cancelled' | 'converted';

export interface MerchantApplication {
  id: number;
  company_name: string;
  owner_name: string;
  email: string;
  phone: string;
  city: string | null;
  business_type: string | null;
  branch_count: number | null;
  estimated_monthly_deliveries: number | null;
  selected_plan: string | null;
  merchant_type_requested: 'sistem' | 'kirim' | null;
  notes: string | null;
  rejection_reason: string | null;
  internal_notes: string | null;
  status: ApplicationStatus;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  approved_by_user?: { id: number; name: string } | null;
}

export type SubscriptionStatus = 'trial' | 'active' | 'paused' | 'suspended' | 'expired' | 'cancelled';

export interface MerchantSubscription {
  id: number;
  merchant_id: number;
  plan_id: number | null;
  status: SubscriptionStatus;
  started_at: string | null;
  expires_at: string | null;
  trial_ends_at: string | null;
  paused_at: string | null;
  resumed_at: string | null;
  billing_cycle: 'monthly' | 'annual' | null;
  next_invoice_date: string | null;
  credits_used: number;
  extra_credits: number;
  credits_reset_at: string | null;
  created_at: string;
  plan?: PlatformPlan | null;
  merchant?: { id: number; company_name: string; email: string } | null;
}

export interface AdminMerchantSummary {
  id: number;
  company_name: string;
  email: string;
  created_at: string;
  owner: { name: string; email: string; last_login_at: string | null } | null;
  subscription: {
    id: number;
    status: SubscriptionStatus;
    plan_name: string | null;
    plan_slug: string | null;
    trial_ends_at: string | null;
    expires_at: string | null;
  } | null;
  branches_count: number;
  monthly_deliveries: number;
  monthly_revenue: number;
}

export interface MerchantFeatureFlag {
  key: string;
  label: string;
  is_enabled: boolean;
}

export interface MerchantUsageMetric {
  used: number;
  limit: number | null;
}

export interface MerchantUsage {
  plan: { name: string; slug: string } | null;
  subscription_status: SubscriptionStatus | null;
  deliveries: MerchantUsageMetric;
  drivers: MerchantUsageMetric;
  branches: MerchantUsageMetric;
  customers: MerchantUsageMetric;
}

export interface MerchantActivityLogEntry {
  id: number;
  merchant_id: number;
  event_type: string;
  description: string;
  context: Record<string, unknown> | null;
  actor_id: number | null;
  created_at: string;
  actor?: { id: number; name: string; email: string } | null;
}

export interface MerchantBillingRecord {
  id: number;
  merchant_id: number;
  subscription_id: number | null;
  invoice_number: string | null;
  invoice_amount: number | null;
  due_date: string | null;
  payment_status: string;
  last_payment_at: string | null;
  outstanding_balance: number;
  renewal_date: string | null;
  billing_notes: string | null;
}

// ─── Merchant Platform (Phase 3) ──────────────────────────────────

export interface MerchantProfile {
  company_name: string;
  slug: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  timezone: string;
  logo_path: string | null;
  tax_number: string | null;
  invoice_footer: string | null;
  brand_color: string | null;
}

export interface OperationalSettings {
  depot_address: string | null;
  depot_latitude: number | null;
  depot_longitude: number | null;
  routing_algorithm: string;
  routing_mode: string;
  max_stops_per_driver: number;
  klotter_size: number;
  /** The driver fuel estimate on the klotter page */
  fuel_km_per_litre: number;
  fuel_price_per_litre: number;
  max_delivery_radius_km: number | null;
  auto_dispatch: boolean;
  auto_geocode_enabled: boolean;
  hide_driver_logout: boolean;
  order_edit_pin: string | null;
  location_validation_radius: number;
  location_change_warning_radius: number;
  batch_enforcement: boolean;
  two_opt_enabled: boolean;
  distance_matrix_cache_ttl: number | null;
}

export interface BusinessHours {
  working_hours_start: string;
  working_hours_end: string;
  working_days: string[];
  holiday_mode_enabled: boolean;
}

export interface InvoiceSettings {
  invoice_prefix: string;
  invoice_date_format: string;
  invoice_footer: string | null;
}

export interface TrackingSettings {
  tracking_expiry_hours: number;
  public_tracking_enabled: boolean;
  show_estimated_arrival: boolean;
  driver_location_visible: boolean;
}

export interface NotificationSettings {
  whatsapp_notifications_enabled: boolean;
  email_notifications_enabled: boolean;
  push_notifications_enabled: boolean;
}

// Phase 6.2 — Business Identity
export type BusinessUnit = 'kg' | 'tray' | 'box' | 'pcs' | 'bottle' | 'gallon' | 'package' | 'order' | 'custom';

export interface BusinessProfile {
  business_type:     string | null;
  business_unit:     BusinessUnit;
  business_category: string | null;
  operating_region:  string | null;
  currency:          string;
}

export interface MerchantPaymentMethod {
  id: number;
  merchant_id: number;
  method_key: string;
  label: string;
  is_enabled: boolean;
  is_default: boolean;
  sort_order: number;
}

export interface MerchantBranch {
  id: number;
  merchant_id: number;
  name: string;
  address: string | null;
  depot_latitude: number | null;
  depot_longitude: number | null;
  working_hours_start: string | null;
  working_hours_end: string | null;
  working_days: string[] | null;
  max_stops_per_driver: number | null;
  is_active: boolean;
  sort_order: number;
}

// ─── Phase 5.3: Platform Operations ───────────────────────────────────────────

export interface PlatformDashboardStats {
  merchants: {
    total: number;
    active: number;
    trial: number;
    paid: number;
    suspended: number;
    expired: number;
    cancelled: number;
  };
  active_users: number;
  orders_today: number;
  deliveries_today: number;
  orders_this_month: number;
  google_api: {
    requests_this_month: number;
    estimated_units_this_month: number;
    cache_hit_rate: number;
  };
  platform_health: 'healthy' | 'warning' | 'maintenance';
}

export type MerchantHealthStatus = 'healthy' | 'needs_attention' | 'inactive';

export interface MerchantHealthRecord {
  id: number;
  company_name: string;
  email: string;
  subscription_status: SubscriptionStatus | null;
  last_login_at: string | null;
  last_order_at: string | null;
  monthly_orders: number;
  active_drivers: number;
  active_dispatchers: number;
  delivery_success_rate: number | null;
  customer_count: number;
  health: MerchantHealthStatus;
}

export interface GoogleApiAnalyticsPeriod {
  requests: number;
  estimated_units: number;
  cache_hits: number;
  cache_hit_rate: number;
  estimated_cost_usd?: number;
}

export interface GoogleApiTopConsumer {
  merchant_id: number;
  merchant_name: string;
  requests: number;
  estimated_units: number;
  cache_hits: number;
}

export interface GoogleApiTypeBreakdown {
  api_type: string;
  requests: number;
  estimated_units: number;
  cache_hits: number;
  estimated_cost_usd: number;
}

export interface GoogleApiAnalytics {
  today: GoogleApiAnalyticsPeriod;
  this_month: GoogleApiAnalyticsPeriod;
  by_api_type: GoogleApiTypeBreakdown[];
  top_consumers: GoogleApiTopConsumer[];
  daily_trend: { date: string; requests: number; estimated_units: number; cache_hits?: number }[];
}

export interface PlatformSettingRow {
  key: string;
  value: string | number | boolean;
  type: 'string' | 'integer' | 'boolean' | 'json';
  description: string | null;
}

export interface SearchResult {
  type: 'merchant' | 'user' | 'application' | 'subscription';
  id: number;
  label: string;
  sub: string | null;
  url: string;
}

export type CrmPipelineStage =
  | 'new' | 'contacted' | 'interested' | 'demo_scheduled'
  | 'trial_running' | 'negotiation' | 'converted' | 'won' | 'lost';

export interface CrmProspect {
  id: number;
  business_name: string;
  category: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  contact_person: string | null;
  contact_role: string | null;
  pipeline_stage: CrmPipelineStage;
  notes: string | null;
  last_contact_at: string | null;
  next_followup_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface CrmActivity {
  id: number;
  type: 'note' | 'call' | 'whatsapp' | 'email' | 'demo';
  content: string;
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
}

export interface AdminCustomer {
  id: number;
  ulid: string;
  customer_name: string;
  phone: string | null;
  merchant_id: number;
  merchant_name: string;
  vip_level: string;
  total_orders: number;
  last_order_at: string | null;
  default_address: string;
  is_active: boolean;
  health_status: string | null;
  segment: string | null;
  total_spending: number | null;
}

export interface CrmMessageTemplate {
  id: number;
  name: string;
  content: string;
  category: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface MerchantSupportConsole {
  support_notes: string | null;
  internal_notes: string | null;
  recent_activity: {
    id: number;
    event_type: string;
    description: string;
    actor_name: string | null;
    created_at: string;
  }[];
  api_usage_summary: {
    requests_this_month: number;
    estimated_units_this_month: number;
    cache_hit_rate: number;
  };
}

// ─── Growth Dashboard V1 ──────────────────────────────────────────

// Health Score
export interface HealthPillar {
  name: string;
  score: number;
  max: number;
  description: string;
  value: number | null;
}

export interface BusinessHealthScore {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  grade_label: string;
  pillars: HealthPillar[];
}

// Month Comparison
export interface GrowthKpiItem {
  current: number;
  prior: number;
  growth_pct: number | null;
}

export interface GrowthSuccessRateItem {
  current: number;
  prior: number;
  delta: number;
}

export interface MonthComparison {
  period: { current_label: string; prior_label: string };
  revenue: GrowthKpiItem;
  orders: GrowthKpiItem;
  delivered: GrowthKpiItem;
  new_customers: GrowthKpiItem;
  success_rate: GrowthSuccessRateItem;
}

// Sales trends
export interface WeeklyTrendRow {
  week_start: string;
  week_end: string;
  week_label: string;
  revenue: number;
  orders: number;
  delivered: number;
  new_customers: number;
  success_rate: number;
}

export interface MonthlyTrendRow {
  year_month: string;
  month_label: string;
  revenue: number;
  orders: number;
  new_customers: number;
}

export interface CustomerTypeRow {
  customer_type: string;
  revenue: number;
  orders: number;
  unique_customers: number;
}

// Customer Growth
export interface CustomerSegmentCounts {
  healthy: number;
  active: number;
  at_risk: number;
  dormant: number;
  lost: number;
  total: number;
}

export interface ClvBuckets {
  under_100k: number;
  k100_500k: number;
  k500_1m: number;
  over_1m: number;
  avg_clv: number;
}

// Marketing Campaigns
export type CampaignPlatform = 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | 'google' | 'offline' | 'other';
export type LeadSource = 'google' | 'meta' | 'instagram' | 'whatsapp' | 'tiktok' | 'referral' | 'marketplace' | 'offline' | 'walk_in' | 'other';
export type CampaignType = 'broadcast' | 'promo' | 'referral' | 'seasonal' | 'retention' | 'acquisition';

export interface MarketingCampaign {
  id: number;
  merchant_id: number;
  name: string;
  platform: CampaignPlatform;
  lead_source: LeadSource;
  campaign_type: CampaignType;
  start_date: string;
  end_date: string | null;
  budget: number;
  spend: number;
  reach: number;
  clicks: number;
  wa_conversations: number;
  leads: number;
  orders: number;
  customers_acquired: number;
  attributed_revenue: number;
  notes: string | null;
  // Calculated KPIs (appended by API)
  cac: number | null;
  cost_per_lead: number | null;
  cost_per_conversation: number | null;
  roas: number | null;
  conversion_rate: number | null;
  created_at: string;
  updated_at: string;
}

export interface MarketingAggregate {
  total_campaigns: number;
  total_budget: number;
  total_spend: number;
  total_reach: number;
  total_clicks: number;
  total_conversations: number;
  total_leads: number;
  total_orders: number;
  total_customers_acquired: number;
  total_attributed_revenue: number;
  overall_cac: number | null;
  overall_roas: number | null;
  overall_conversion_rate: number | null;
}

export interface MarketingLeadSourceRow {
  lead_source: string;
  campaigns: number;
  total_spend: number;
  total_leads: number;
  total_orders: number;
  total_revenue: number;
}

// Goals
export type GoalMetric = 'revenue' | 'orders' | 'customers' | 'success_rate' | 'new_customers';
export type GoalPeriodType = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type GoalStatus = 'achieved' | 'on_track' | 'in_progress' | 'behind' | 'ended';

export interface MerchantGoal {
  id: number;
  metric: GoalMetric;
  target_value: number;
  current: number;
  pct: number;
  raw_pct: number;
  period_type: GoalPeriodType;
  period_start: string;
  period_end: string;
  notes: string | null;
  is_active: boolean;
  status: GoalStatus;
}

// Reports
export interface ReportRecommendation {
  priority: 'high' | 'medium' | 'low';
  category: string;
  text: string;
}

// CRM — GET /crm/customer-habits
export type HabitCategory = 'frequent' | 'weekly' | 'biweekly' | 'monthly' | 'occasional' | 'one_time' | 'new';
export type HabitStatus = 'due' | 'overdue' | 'on_track' | 'scheduled' | 'one_time' | 'lapsed';

/** A customer on the CRM's "Follow up today" list */
export interface CrmFollowUpItem {
  customer_id: number;
  customer_name: string;
  phone: string | null;
  address: string | null;
  status: 'overdue' | 'due';
  /** Days after their expected purchase date (0 when due today) */
  days_late: number;
  next_expected_date: string | null;
  last_purchase_date: string | null;
  days_since_last: number | null;
  avg_gap_days: number | null;
  top_products: { name: string; count: number; share: number }[];
  total_value: number;
  /** An earlier follow-up (they still have not ordered since) */
  last_followed_up: string | null;
  /** Ticked "OK" today */
  done: boolean;
  done_at: string | null;
  done_by: string | null;
}

export interface CrmFollowUpList {
  date: string;
  items: CrmFollowUpItem[];
  total: number;
  done: number;
  /** The day's cap: everyone ticked today, then the most urgent of the rest up to it */
  limit: number | null;
  /** Due or overdue today, ticked or not */
  eligible: number;
  /** Due or overdue but not on today's list: they come up on the next days */
  waiting: number;
}

export interface CustomerHabit {
  customer_id: number;
  customer_name: string;
  phone: string | null;
  address: string | null;
  cluster: string | null;
  purchase_days: number;
  total_orders: number;
  total_value: number;
  first_purchase_date: string | null;
  last_purchase_date: string | null;
  days_since_last: number | null;
  avg_gap_days: number | null;
  category: HabitCategory;
  /** index 0 = Monday … 6 = Sunday */
  weekday_counts: number[];
  /** ISO weekdays, 1 = Monday … 7 = Sunday, most frequent first */
  usual_weekdays: number[];
  top_products: { name: string; count: number; share: number }[];
  next_expected_date: string | null;
  upcoming_order_date: string | null;
  status: HabitStatus;
}

export interface CustomerHabitsResponse {
  today: string;
  generated_at: string;
  habit_window: number;
  summary: {
    customers: number;
    by_category: Partial<Record<HabitCategory, number>>;
    by_status: Partial<Record<HabitStatus, number>>;
    never_purchased: number;
  };
  customers: CustomerHabit[];
}

// WhatsApp notifications — /whatsapp/*
export type WaEvent = 'assigned' | 'arriving' | 'delivered' | 'failed' | 'failed_admin' | 'inquiry_admin';

export interface WaSettings {
  enabled: boolean;
  notify_assigned: boolean;
  notify_arriving: boolean;
  notify_delivered: boolean;
  notify_failed: boolean;
  eta_minutes: number;
  avg_speed_kmh: number;
  stop_minutes: number;
  eta_fallback_minutes: number;
  failure_messages: Record<string, string> | null;
  admin_wa_number: string | null;
  auto_reply_enabled: boolean;
  auto_reply_keywords: string[] | null; // null = the defaults
  auto_reply_text: string | null;       // null = the default reply
  alert_in_app: boolean;
  alert_push: boolean;
  alert_email: boolean;
  alert_emails: string[] | null;
  /** Alert the admins when a customer's message waits this long for a reply */
  unanswered_alert_enabled: boolean;
  unanswered_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_start: string | null; // "21:00", merchant's local time
  quiet_end: string | null;
}

export interface WaAccountInfo {
  id: number;
  connection_type: string;
  phone_number_id: string;
  waba_id: string | null;
  display_phone_number: string | null;
  verified_name: string | null;
  status: 'pending' | 'active' | 'error' | 'disconnected';
  last_error: string | null;
  has_access_token: boolean;
  has_app_secret: boolean;
  connected_at: string | null;
  last_webhook_at: string | null;
  /** Coexistence: the number is also used in the WhatsApp Business app */
  is_on_biz_app: boolean | null;
  platform_type: string | null;
  number_status: string | null;
  /** An app is subscribed to the WhatsApp Business Account's webhooks (needed for inbound messages) */
  webhook_subscribed: boolean | null;
  subscribed_apps: string[] | null;
  subscription_error: string | null;
  checked_at: string | null;
  /** What Meta last said about the number (the merchant sees blocks and warnings only) */
  meta?: WaMetaSummary | null;
}

export type WaMetaLevel = 'ok' | 'info' | 'warning' | 'critical';

export interface WaMetaProblem {
  key: string;
  level: WaMetaLevel;
  title: string;
  detail: string | null;
  action: string | null;
}

export interface WaMetaSummary {
  level: WaMetaLevel | null;
  checked_at: string | null;
  problems: WaMetaProblem[];
  number_status: string | null;
  name_status: string | null;
  quality: string | null;
  review: string | null;
  can_send: string | null;
  /** Hontal still says "connection ended" while Meta says the number is connected: "Check with Meta" fixes it */
  stale_disconnect: boolean;
  review_url: string;
}

export interface WaMetaEventRow {
  id: number;
  merchant_id: number | null;
  merchant: string | null;
  wa_account_id: number | null;
  source: string;
  event: string;
  level: WaMetaLevel;
  title: string;
  detail: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface WaNumberRow {
  id: number;
  merchant: { id: number; name: string | null };
  display_phone_number: string | null;
  verified_name: string | null;
  connection_type: string;
  status: string;
  last_error: string | null;
  last_webhook_at: string | null;
  meta: WaMetaSummary | null;
}

export interface WaOverview {
  settings: WaSettings;
  account: WaAccountInfo | null;
  webhook: { url: string; verify_token: string | null; platform_secret_present: boolean };
  events: WaEvent[];
  variables: string[];
  admin_variables: string[];
  inquiry_variables: string[];
  failure_reasons: { code: string; label: string; default: string }[];
  tracking_base_url: string;
  auto_reply_defaults: { keywords: string[]; text: string };
  attention_count: number;
  /** The saved admin number is the shop's own WhatsApp number (WhatsApp cannot message itself) */
  admin_number_is_business: boolean;
  /** The merchant's time zone; all WhatsApp times are shown in it */
  timezone: string;
  alert_channels: { push_configured: boolean; email_configured: boolean; push_devices: number; recipients: number };
  /** Order via chat (Stage 2) */
  intake?: WaIntakeSettings;
  /** "Hubungkan WhatsApp" (Embedded Signup) */
  signup?: WaSignupInfo;
}

/** What the "Hubungkan WhatsApp" button needs (no secrets), and an account waiting for Hontal to attach it */
export interface WaSignupInfo {
  ready: boolean;
  /** False while Hontal's Meta app is in development / App Review: only Hontal admins can finish the signup */
  open_to_merchants: boolean;
  app_id: string | null;
  config_id: string | null;
  version: 'v4' | 'v5';
  graph_version: string;
  /** What Meta's signup form starts with; website = the published Hontal business page */
  prefill?: SignupPrefill;
  pending: { display_phone_number: string | null; verified_name: string | null; is_on_biz_app: boolean | null; onboarded_at: string | null } | null;
}

export interface SignupPrefill {
  name?: string;
  email?: string;
  website?: string;
  country?: string;
  timezone?: string;
}

/** The merchant's public business page (app.hontal.id/toko/…) */
export interface BusinessPageSettings {
  enabled: boolean;
  slug: string;
  url: string;
  description: string | null;
  show_address: boolean;
  show_phone: boolean;
  show_email: boolean;
  show_hours: boolean;
  show_products: boolean;
  published_at: string | null;
  saved: boolean;
  preview: { name: string; description: string; phone: string | null; email: string | null; address: string | null; hours: string | null; products: string[] };
}

export interface WaOnboardingCheck {
  key: string;
  ok: boolean | null;
  label: string;
  detail: string;
}

export interface WaOnboardingNumber {
  id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  quality_rating: string | null;
  platform_type: string | null;
  status: string | null;
  is_on_biz_app: boolean | null;
}

export interface WaTemplateCopyResult {
  name: string;
  result: 'submitted' | 'exists' | 'failed';
  status: string | null;
  error: string | null;
}

/** A WhatsApp account a client shared with Hontal through Embedded Signup */
export interface WaOnboardingRow {
  id: number;
  waba_id: string;
  waba_name: string | null;
  owner_business_id: string | null;
  source: 'embedded_signup' | 'webhook' | 'api';
  status: 'detected' | 'attached' | 'removed' | 'ignored';
  last_event: string | null;
  removed_reason: string | null;
  phone_number_id: string | null;
  display_phone_number: string | null;
  verified_name: string | null;
  phone_numbers: WaOnboardingNumber[];
  is_on_biz_app: boolean | null;
  platform_type: string | null;
  number_status: string | null;
  has_token: boolean;
  token_source: 'code' | 'system_user' | null;
  requested_for: { id: number; name: string } | null;
  merchant: { id: number; name: string } | null;
  wa_account_id: number | null;
  onboarded_at: string | null;
  attached_at: string | null;
  sync: {
    possible: boolean; deadline: string | null; contacts_at: string | null; history_at: string | null;
    history_progress: number | null; history_declined: boolean; contacts: number; messages: number;
  };
  templates: { name: string; status: string | null }[];
  template_results: { at: string; results: WaTemplateCopyResult[] } | null;
  checklist: WaOnboardingCheck[];
  last_error: string | null;
  created_at: string;
}

export interface WaOnboardingOverview {
  meta: {
    app_id: string | null; config_id: string | null; business_id: string | null;
    has_app_secret: boolean; app_secret_from_env: boolean; has_system_token: boolean;
    version: 'v4' | 'v5'; open_to_merchants: boolean; signup_ready: boolean;
    graph_version: string; webhook_url: string; webhook_fields: string[];
  };
  onboardings: WaOnboardingRow[];
  merchants: { id: number; name: string; account: { display_phone_number: string | null; connection_type: string } | null }[];
  numbers: WaNumberRow[];
  meta_events: WaMetaEventRow[];
  /** Optional webhook fields with more account notices */
  meta_fields: string[];
}

export interface WaIntakeSettings {
  intake_enabled: boolean;
  intake_keywords_enabled: boolean;
  intake_keywords: string[] | null;
  intake_ai_budget_usd: number;
  intake_cod_enabled: boolean;
  intake_transfer_enabled: boolean;
  intake_bank_details: string | null;
  payment_gateway_enabled: boolean;
  payment_gateway: 'midtrans' | null;
  payment_gateway_client_key: string | null;
  payment_gateway_sandbox: boolean;
  /** The server key is never sent back; only whether one is stored */
  has_gateway_server_key: boolean;
  default_keywords: string[];
  ai_spent_usd: number;
  ai_configured: boolean;
  ai_model: string;
  payment_notification_url: string;
  /** Active product units with a price: what the bot can sell without asking the admin */
  catalogue_priced: number;
  intake_greeting: string | null;
  intake_bot_reply: string | null;
  intake_cannot_answer: string | null;
  /** After an order: the reply to a change request (null = the default) */
  intake_change_reply: string | null;
  /** After an order: at most this many AI calls per order, then the admin takes over */
  intake_followup_ai_cap: number;
  /** Seconds the bot waits before answering (random between min and max) */
  intake_reply_delay_min: number;
  intake_reply_delay_max: number;
  intake_remind_minutes: number;
  intake_expire_minutes: number;
  /** The bot starts by itself when nobody took up a customer's message within these minutes; null = off */
  intake_auto_start_minutes: number | null;
  /** Product answers tell how many are in stock (off: "ready" / "habis" only) */
  intake_show_stock?: boolean;
  default_texts: { greeting: string; bot_reply: string; cannot_answer: string; change_reply: string };
}

export type WaIntakeStatus = 'collecting' | 'awaiting_admin' | 'awaiting_confirmation' | 'awaiting_payment' | 'payment_review'
  | 'completed' | 'handed_over' | 'cancelled' | 'expired';

export interface WaIntakeItem {
  catalogue_id: number | null;
  product_id: number | null;
  name: string;
  text: string;
  unit: string | null;
  quantity: number | null;
  unit_price: number | null;
  price_source: 'catalogue' | 'admin' | null;
}

/** An order the bot is collecting (or collected) in a WhatsApp chat */
export interface WaIntake {
  id: string;
  status: WaIntakeStatus;
  admin_reason: 'price' | 'area' | null;
  handover_reason: string | null;
  handover_text: string | null;
  started_by: 'button' | 'admin_command' | 'keyword' | 'order_change' | 'followup' | 'catalogue';
  started_by_name: string | null;
  pending_question: string | null;
  customer: { id: number | null; name: string | null; is_new: boolean };
  phone: string;
  conversation_id: number;
  window_open: boolean;
  items: WaIntakeItem[];
  total: number | null;
  notes: string | null;
  salutation: 'kak' | 'bu' | 'pak';
  address: string | null;
  address_detail: string | null;
  latitude: number | null;
  longitude: number | null;
  location_source: 'sharelock' | 'maps_link' | 'geocoded' | 'saved' | null;
  location_confirmed: boolean;
  distance_km: number | null;
  out_of_area: boolean;
  area_approved: boolean;
  delivery_date: string | null;
  delivery_date_requested: boolean;
  payment_method: 'cod' | 'transfer' | 'gateway' | null;
  payment_url: string | null;
  paid_at: string | null;
  has_proof: boolean;
  proof_message_id: number | null;
  order: { id: number; order_number: string; status: string } | null;
  /** After the order: the bot follows up until it is delivered, failed or cancelled */
  followup: WaIntakeFollowup | null;
  /** The bot is paused here and can be resumed (with the admin, or paused / quiet after the order) */
  can_resume: boolean;
  /** A chat order in progress or with the admin: "Close chat order" */
  can_cancel: boolean;
  /** After the order: "Stop following up" (the order itself is not touched) */
  can_close_followup: boolean;
  ai: { calls: number; input_tokens: number; cached_tokens: number; output_tokens: number; cost_usd: number };
  last_customer_message_at: string | null;
  reminded_at: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  /** Detail only */
  messages?: WaChatMessage[];
  timezone?: string;
}

export interface WaIntakeFollowup {
  /** active = order not finished; delivered = within hours of delivery (status questions only); null = done */
  mode: 'active' | 'delivered' | null;
  paused: boolean;
  pause_reason: 'auto_pause' | 'admin_stop' | string | null;
  pause_text: string | null;
  /** The admin replied from the WhatsApp app: the bot is quiet until then */
  quiet_until: string | null;
  handovers: number;
  max_handovers: number;
  ai_calls: number;
  ai_cap: number;
}

/** A chat message as Chat orders shows it (the tapped button's text, "📷 Foto" with a file to open…) */
export interface WaChatMessage {
  id: number;
  direction: 'inbound' | 'outbound';
  event: string | null;
  type: string;
  body: string | null;
  status: string;
  created_at: string;
  has_media: boolean;
  location: { latitude: number; longitude: number } | null;
  /** The customer deleted a message (shown as "Pesan dihapus pelanggan") */
  deleted?: boolean;
}

/** A recent WhatsApp chat, where an order can be started */
export interface WaChatRow {
  id: number;
  name: string | null;
  is_customer: boolean;
  phone: string;
  last_inbound_at: string;
  window_open: boolean;
  last_message: string | null;
  /** The last few messages, newest last */
  messages: WaChatMessage[];
  /** The customer has been waiting for a reply since */
  waiting_since: string | null;
  /** The admin's last "Mark handled" */
  handled_at?: string | null;
  intake: { id: string; status: WaIntakeStatus } | null;
}

/** A customer with questions the auto-reply could not answer, each kept with its own time */
export interface WaAttentionRow {
  id: number;
  wa_id: string;
  profile_name: string | null;
  customer_name: string | null;
  latest_at: string;
  /** The latest reply sent from the WhatsApp Business app to this customer */
  last_app_reply: { body: string | null; at: string } | null;
  /** Since when the customer has been waiting for a reply */
  waiting_since: string;
  /** How the admins were alerted about this customer, per channel */
  alert_channels: { channel: 'in_app' | 'push' | 'email' | 'whatsapp'; status: string; error: string | null }[];
  /** Quiet hours: the unanswered alert goes out at this time if still unanswered */
  alert_held_until: string | null;
  questions: {
    id: number;
    body: string | null;
    received_at: string;
    reason: 'no_active_order' | 'several_active_orders' | 'tracking_off' | 'unanswered' | null;
    /** The admin alert sent for it (none when an earlier alert covered it) */
    alert: { status: WaMessageRow['status']; error: string | null; error_code: string | null } | null;
  }[];
}

export interface WaTemplateRow {
  id: number;
  name: string;
  language: string;
  category: string | null;
  event: WaEvent | null;
  body_text: string | null;
  parameters: string[] | null;
  button_url_parameter: string | null;
  meta_template_id: string | null;
  meta_status: string | null;
  is_active: boolean;
}

export interface WaMessageRow {
  id: number;
  event: WaEvent | 'test' | 'auto_reply' | 'app_reply' | null;
  direction: 'outbound' | 'inbound';
  type: string;
  template_name: string | null;
  wa_id: string | null;
  body: string | null;
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped' | 'received';
  error_code: string | null;
  error_message: string | null;
  attempts: number;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  failed_at: string | null;
  created_at: string;
}

/** An admin alert in the dashboard bell */
export interface AdminAlertRow {
  id: number;
  kind: 'question' | 'unanswered' | 'failed_delivery' | 'test';
  title: string;
  body: string;
  url: string | null;
  read_at: string | null;
  created_at: string;
}

/** An order's fulfilment with who chose or changed it, and the invoice that locks it */
export interface OrderFulfilment {
  order_id: number;
  fulfilment: 'delivery' | 'pickup';
  has_driver: boolean;
  locked_by_invoice: string | null;
  history: { from: 'delivery' | 'pickup' | null; to: 'delivery' | 'pickup'; source: 'pos' | 'admin'; user: string | null; at: string }[];
}

// ─── Hontal Delivery billing (agreements, monthly invoices) ───────────────────
export type AgreementModel = 'revenue_share' | 'subscription';
export type AgreementStatus = 'draft' | 'active' | 'ended' | 'terminated';
export type InvoiceStatus = 'issued' | 'paid' | 'void';
/** Revenue share: on customers outside the baseline (the old rule) or on every delivery order (pricing v2) */
export type CommissionBasis = 'new_customers' | 'all_delivery';
/** How the setup fee is invoiced: once, or 3 instalments (40/30/30%) in the first three months; null = not invoiced */
export type SetupPlan = 'single' | 'instalments';

export interface SetupInvoiceSlot {
  installment: number | null;
  period: string;
  amount: number;
  invoice: BillingInvoice | null;
  issuable: string | null;
}

export interface MerchantAgreement {
  id: number;
  merchant_id: number;
  model: AgreementModel;
  commission_rate: number | null;
  /** Revenue share only (null for a subscription) */
  commission_basis: CommissionBasis | null;
  monthly_fee: number | null;
  implementation_fee: number;
  setup_plan: SetupPlan | null;
  starts_on: string;
  ends_on: string | null;
  status: AgreementStatus;
  /** "expired" / "scheduled": active on paper but past its end / not started yet */
  effective_status: AgreementStatus | 'expired' | 'scheduled';
  /** Onboarding (revenue share): customers in the baseline locked before customer acquisition never count */
  onboarding_started_on: string | null;
  baseline_created_at: string | null;
  baseline_locked_at: string | null;
  acquisition_launched_on: string | null;
  /** A renewal without a gap keeps that agreement's baseline */
  baseline_inherited_from: number | null;
  implementation_deposit_paid_on: string | null;
  implementation_final_paid_on: string | null;
  reference: string | null;
  notes?: string | null;
  activated_at: string | null;
  baseline_customers?: number;
  setup_invoices?: SetupInvoiceSlot[];
  events?: { action: string; changes: Record<string, unknown> | null; at: string; user: string | null }[];
}

export interface BillingCalculation {
  period: string;
  period_start: string | null;
  period_end: string | null;
  type: 'commission' | 'subscription';
  commission_rate: number | null;
  /** Revenue share: nothing counts until the customer baseline is locked */
  baseline_locked: boolean | null;
  /** Subscription: the fee prorated by the agreement's days in the month */
  proration: { days: number; month_days: number } | null;
  orders: number;
  eligible_orders: number;
  eligible_amount: number;
  cancelled_orders: number;
  excluded_orders: number;
  excluded_by_reason: Record<string, number>;
  amount_due: number;
  /** Every delivery order (pricing v2): counted orders without a driver, to be checked */
  commission_basis?: CommissionBasis;
  needs_check?: number;
  lines?: BillingLine[];
  issuable?: string | null;
  reasons?: Record<string, string>;
}

export interface BillingLine {
  order_id: number;
  order_number: string | null;
  delivery_date: string;
  customer_id: number | null;
  order_status: string;
  product_subtotal: number;
  discount: number;
  delivery_fee: number;
  /** Commissionable amount: net products after discount, without the delivery fee */
  amount: number;
  basis: 'pos' | 'chat' | 'order_value' | null;
  included: boolean;
  reason: string | null;
  /** Delivered without a driver: "perlu dicek" (it may have been picked up); still counted */
  needs_check?: boolean;
}

export interface BillingInvoice {
  id: number;
  number: string;
  merchant_id: number;
  agreement_id: number;
  type: 'commission' | 'subscription' | 'setup';
  /** Setup invoices: instalment 1-3, or null for the setup fee at once */
  installment: number | null;
  period: string;
  period_start: string;
  period_end: string;
  status: InvoiceStatus;
  merchant_name: string;
  commission_rate: number | null;
  eligible_orders: number;
  eligible_amount: number;
  cancelled_orders: number;
  excluded_orders: number;
  amount_due: number;
  bank_name: string | null;
  bank_account_holder: string | null;
  bank_account_number: string | null;
  payment_instructions: string | null;
  issued_at: string;
  client_reference: string | null;
  client_reported_at: string | null;
  paid_on: string | null;
  paid_reference: string | null;
  verified_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  replaces_invoice_id: number | null;
  lines?: BillingLine[];
  events?: { action: string; at: string; user?: string | null; data?: Record<string, unknown> | null }[];
  reasons?: Record<string, string>;
  commission_basis?: CommissionBasis | null;
  /** Full invoice only */
  needs_check?: number;
}

export interface SalesSummary {
  period: string;
  days: { date: string; orders: number; completed: number; cancelled: number; sales: number }[];
  totals: { orders: number; completed: number; cancelled: number; sales: number };
}

export interface BillingAccount {
  period: string;
  agreements: MerchantAgreement[];
  month: { agreement: MerchantAgreement; calculation: BillingCalculation; invoiced: boolean; invoice: BillingInvoice | null }[];
  invoices: BillingInvoice[];
}

export interface AdminBillingRow {
  merchant_id: number;
  merchant_name: string;
  merchant_type: string | null;
  orders: number;
  model: AgreementModel | null;
  agreement_id: number | null;
  commission_basis: CommissionBasis | null;
  /** Agreements on every delivery order: the month's 5% basis (net products after discount, no ongkir); over Rp20 juta = large_account */
  delivery_value: number | null;
  large_account: boolean;
  eligible_amount: number | null;
  amount_due: number | null;
  invoice: { id: number; number: string; status: InvoiceStatus } | null;
  /** Not invoiced yet: calculated from today's data */
  estimate: boolean;
}

export interface AdminBillingMerchant {
  merchant: { id: number; company_name: string; merchant_type: string | null; timezone: string | null };
  period: string;
  delivery_value: number | null;
  large_account: boolean;
  large_account_value: number;
  customer_import: { enabled: boolean; baseline_locked: boolean; events: { old_value: string; new_value: string; reason: string | null; created_at: string; user: string | null }[] };
  sales: SalesSummary;
  month: { agreement_id: number; model: AgreementModel; commission_basis: CommissionBasis | null; calculation: BillingCalculation; invoice: BillingInvoice | null; issuable: string | null }[];
  agreements: MerchantAgreement[];
  invoices: BillingInvoice[];
}

// ─── Chatbot texts (owner page, approved by Hontal) ───

export interface ChatbotPending {
  action: 'save' | 'reset' | 'delete' | 'enable' | 'disable';
  title: string | null;
  phrases: string[] | null;
  reply: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
}

export interface ChatbotReview {
  decision: 'approved' | 'rejected';
  note: string | null;
  at: string | null;
  proposal: { title: string | null; phrases: string[] | null; reply: string | null } | null;
}

export interface ChatbotText {
  key: string;
  group: string;
  label: string;
  hint: string;
  /** Can be switched off (with Hontal's approval) */
  optional: boolean;
  /** Sent by the bot now */
  enabled: boolean;
  default_on: boolean;
  /** What happens when it is off */
  off: string | null;
  vars: Record<string, string>;
  required: string[];
  default: string;
  current: string;
  customised: boolean;
  id: number | null;
  pending: ChatbotPending | null;
  review: ChatbotReview | null;
}

export interface ChatbotQuestion {
  id: number;
  title: string | null;
  phrases: string[];
  reply: string | null;
  is_live: boolean;
  pending: ChatbotPending | null;
  review: ChatbotReview | null;
}

export interface ChatbotOverview {
  texts: ChatbotText[];
  questions: ChatbotQuestion[];
  max_questions: number;
  pending: number;
}

export interface ChatbotChange {
  id: number;
  merchant_id: number;
  merchant: string | null;
  kind: 'standard' | 'question';
  action: 'save' | 'reset' | 'delete' | 'enable' | 'disable';
  key: string | null;
  label: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  current: { title?: string | null; phrases?: string[] | null; reply: string | null } | null;
  proposed: { title?: string | null; phrases?: string[] | null; reply: string | null } | null;
}

export interface AdminChatbotMerchant {
  id: number;
  name: string;
  visible: boolean;
  bot_on: boolean;
  pending: number;
}

// ── Chat data and bot training ──────────────────────────────────────────────

export interface ChatDataSettings {
  training_consent: boolean;
  consent_changed_at?: string | null;
  retention_months: number;
  media_limit_mb: number;
  shadow_mode: boolean;
  kb_live: boolean;
  pruned_at?: string | null;
}

export interface ChatDataOverview {
  merchant?: { id: number; name: string };
  settings: ChatDataSettings;
  counts: { live: number; live_customers: number; history: number; imported: number; media_files: number; media_mb: number; first_at: string | null };
  batches: { id: number; files: string[]; chat_title: string | null; business_senders: string[]; counts: Record<string, number>; first_at: string | null; last_at: string | null; created_at: string }[];
  audits: { id: number; action: string; purpose: string | null; details: Record<string, unknown> | null; by: string | null; at: string }[];
}

export interface ChatExportRow {
  conversation_id: string;
  source: 'live' | 'history' | 'imported';
  timestamp_wib: string | null;
  direction: string;
  sender_role: string;
  message_type: string;
  text: string;
  media_ref: string | null;
  order_id: number | null;
}

export interface ChatExportPreview {
  total: number;
  anonymized: boolean;
  columns: string[];
  sample: ChatExportRow[];
}

export interface ChatImportPreview {
  token: string;
  files: string[];
  threads: { title: string; file: string; messages: number }[];
  messages: number;
  types: Record<string, number>;
  senders: { name: string; messages: number }[];
  suggested_business: string[];
  date_order: 'dmy' | 'mdy';
  ambiguous: boolean;
  first_at: string | null;
  last_at: string | null;
  sample: { thread: string; sent_at: string | null; sender: string | null; type: string; body: string }[];
  warnings: string[];
}

export interface BotIntentReport {
  intent: string;
  count: number;
  share: number;
  examples: string[];
  common_words: Record<string, number>;
  avg_reply_seconds: number | null;
  best_replies: { label_id: number; customer: string; reply: string; seconds: number | null; led_to_order: boolean | null; score: number }[];
}

export interface BotReport {
  exchanges: number;
  labelled: number;
  sources: Record<string, number>;
  intents: BotIntentReport[];
  short_forms: { form: string; means: string; count: number }[];
  peak_hours: number[];
  response_time: { replies: number; avg_seconds: number | null; median_seconds: number | null };
  needed_human: { intent: string; count: number; examples: string[] }[];
  style: { replies: number; avg_chars: number; avg_words: number; emoji_share: number; emojis: Record<string, number>; address_terms: Record<string, number>; greetings: Record<string, number>; closings: Record<string, number> };
}

export interface BotKbEntryRow {
  id: number;
  entry_key: string;
  version: number;
  intent: string | null;
  questions: string[];
  answer: string;
  status: 'draft' | 'active' | 'archived' | 'rejected';
  source: string;
  price_warning: boolean;
  approved_at: string | null;
}

export interface BotStyleContent {
  tone: string;
  greetings: string[];
  closings: string[];
  emojis: string[];
  address_terms: string[];
  max_words: number;
  handover_rules: string[];
}

export interface BotEvalScores {
  items: number; rated: number; good: number; needs_fix: number; should_handover: number;
  good_share: number | null; handover_share: number | null; errors: number; cost_usd: number;
}

export interface BotShadowReport {
  drafts: number; with_admin_reply: number; avg_similarity: number | null; similar_share: number | null;
  handover_share: number | null; rated: number; as_good_share: number | null; cost_usd: number; errors: number;
}

export interface BotTrainingOverview {
  merchant: { id: number; name: string };
  settings: { training_consent: boolean; shadow_mode: boolean; kb_live: boolean };
  intents: Record<string, string>;
  labels: { total: number; unlabelled: number; by_admin: number; held_out: number };
  analysis: { id: number; status: string; exchanges: number; classified: number; cost_usd: number; report: BotReport | null; created_at: string } | null;
  analysis_cost_usd: number;
  entries: BotKbEntryRow[];
  style: { id: number; version: number; status: string; source: string; content: BotStyleContent; approved_at: string | null }[];
  examples: { id: number; title: string | null; intent: string | null; turns: { role: string; text: string }[]; status: string; source: string }[];
  examples_active: number;
  eval_sets: { id: number; name: string; items: number; runs: { id: number; include_drafts: boolean; created_at: string; scores: BotEvalScores }[] }[];
  shadow: BotShadowReport;
}

// ── Click-to-WhatsApp ads (BI Marketing, counted from the chats) ──────────────

export interface WhatsAppAdRow {
  key: string | null;
  source_id: string | null;
  source_type: string | null;
  headline: string | null;
  source_url: string | null;
  media_type: string | null;
  chats: number;
  customers: number;
  new_customers: number;
  orders: number;
  revenue: number;
  /** % of the ad's chats that led to an order */
  conversion: number | null;
  first_at: string;
  last_at: string;
}

export interface WhatsAppAdsReport {
  from: string;
  to: string;
  attribution_days: number;
  totals: { chats: number; customers: number; new_customers: number; orders: number; revenue: number };
  ads: WhatsAppAdRow[];
}

// ── Follow-up & promo from the admins' own WhatsApp ───────────────────────────

export interface OutreachCheck { allowed: boolean; reason: string | null; next_at: string | null }

export interface OutreachOption {
  kind: 'follow_up' | 'opt_in' | 'promo';
  promo_id: number | null;
  name: string | null;
  check: OutreachCheck;
  text: string;
}

export interface OutreachOptions {
  enabled: boolean;
  wa_id: string | null;
  consent: { status: 'yes' | 'no'; source: string; decided_at: string } | null;
  window: { start: string; end: string };
  options: OutreachOption[];
}

export interface OutreachPromo {
  id: number; name: string; body: string; active: boolean; starts_on: string | null; ends_on: string | null; sent: number; confirmed: number;
}

export interface OutreachOverview {
  settings: { enabled: boolean; follow_up_text: string | null; opt_in_text: string | null };
  defaults: { follow_up_text: string; opt_in_text: string };
  rules: { interval_days: number; window: { start: string; end: string } };
  promos: OutreachPromo[];
  last_30_days: { follow_up: number; promo: number; opt_in: number; confirmed: number };
  consents: { yes: number; no: number };
}
