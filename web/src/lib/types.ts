// Copied from contract/api.md. Additive changes only, via a [contract] commit.

export type DisputeType = "qarz" | "ijara" | "oilaviy" | "istemolchi" | "mehnat" | "qoshnichilik" | "boshqa";
export type CaseStatus = "new" | "invited" | "accepted" | "declined" | "scheduled" | "agreed" | "closed" | "terminated";
export type Role = "claimant" | "mediator" | "admin";
export type Region =
  | "toshkent-sh"
  | "toshkent-v"
  | "andijon"
  | "fargona"
  | "namangan"
  | "samarqand"
  | "buxoro"
  | "navoiy"
  | "qashqadaryo"
  | "surxondaryo"
  | "jizzax"
  | "sirdaryo"
  | "xorazm"
  | "qoraqalpogiston";
export type AiSource = "ai" | "fallback";
export type Area = "fuqarolik" | "tadbirkorlik" | "bank" | "sugurta" | "mehnat" | "oilaviy";
export type Lang = "uz" | "ru" | "en" | "kaa" | "tr" | "tg" | "kk" | "ky" | "tk";

export type Classification = {
  dispute_type: DisputeType;
  mediable: boolean;
  reason: string;
  summary: string;
  amount_uzs: number | null;
  confidence: number;
  source: AiSource;
};
export type CostItem = { label: string; uzs: number };
export type Track = { days_min: number; days_max: number; cost_uzs: number; items: CostItem[] };
export type Comparison = {
  court: Track;
  mediation: Track;
  notes: string[];
  sources: { title: string; url: string }[];
  source: AiSource;
};
export type Position = { wants: string[]; can_offer: string[]; concerns: string[]; summary: string; source: AiSource };
export type Brief = {
  facts: string[];
  claimant_wants: string[];
  respondent_wants: string[];
  common_ground: string[];
  zopa: string;
  suggested_options: string[];
  risks: string[];
  source: AiSource;
};
export type Citation = { article: string; title: string; url: string };
export type Agreement = {
  title: string;
  clauses: { title: string; body: string }[];
  citations: Citation[];
  source: AiSource | "mediator"; // "mediator": written by the mediator in the workspace form
};
export type Mediator = {
  id: string;
  name: string;
  photo: string;
  registry_no: string;
  registry_date: string | null;
  areas: Area[];
  languages: Lang[];
  address: string;
  phone: string;
  email: string;
  certificate_no: string;
  certificate_date: string | null;
  region: Region;
  price_uzs: number;
  rating: number;
  sessions: number;
  years: number;
  bio: string;
  is_demo: boolean;
  resolved: number;
  reviews: number;
};
export type MediatorPage = { count: number; page: number; pages: number; results: Mediator[] };
export type CaseEvent = { kind: string; label: string; at: string };
export type Case = {
  id: string;
  code: string;
  status: CaseStatus;
  dispute_type: DisputeType;
  region: Region;
  amount_uzs: number | null;
  description: string;
  claimant: { id: string; name: string; phone: string };
  on_behalf_of: Behalf | null;
  respondent: { name: string; phone: string };
  invite_token: string;
  classification: Classification | null;
  comparison: Comparison | null;
  invite_text: string;
  claimant_position: Position | null;
  respondent_position: Position | null;
  brief: Brief | null;
  mediator: Mediator | null;
  session_at: string | null;
  agreement: Agreement | null;
  agreed_at: string | null;
  events: CaseEvent[];
  created_at: string;
  updated_at: string;
  review: Review | null;
  payment: Payment | null;
  proposed_mediator: Mediator | null;
  proposed_session_at: string | null;
  quote?: Quote | null;
} & ProcedureState;
/** The mediator's terms for one case (docs 04, steps inside "Rozi"); the mediation starts once both accepted and paid. */
export type Quote = {
  fee_uzs: number; // 0 = free mediation, no payment step
  claimant_share_uzs: number;
  respondent_share_uzs: number;
  meeting_mode: "online" | "ofis" | "aralash";
  signing: "birga" | "alohida";
  quoted_at: string;
  claimant_accepted_at: string | null;
  respondent_accepted_at: string | null;
};
/** FT-3 evidence (seen by its owner and the mediator) and FT-25 the signed agreement scan (seen by all). */
export type CaseDocument = { id: number; kind: "evidence" | "signed_agreement"; name: string; mime: string; size: number; uploaded_by: "mediator" | RoomParty; at: string };
export type Notice = { case_id: string; code: string; label: string; at: string; href: string; unread: boolean };
/** Art. 19, 20, 23, 24, 29: the procedure agreement, its term, why it ended, and who signed the agreement. */
export type ProcedureState = {
  procedure: Procedure | null;
  procedure_deadline: string | null;
  extended: boolean;
  extension_requested_by: "" | RoomParty;
  termination_reason: string;
  signatories: Record<RoomParty, Signatory | null>;
};
/** Art. 10, 11: whom the claimant's account acts for as a vakil. `claimant.name` already reads "X (vakili: Y)". */
export type Behalf = {
  kind: "person" | "company";
  name: string;
  phone: string;
  stir: string;
  basis: "ishonchnoma" | "qonuniy" | "rahbar";
  doc_no: string;
  doc_date: string;
};
export type Signatory = { full_name: string; address: string; representative: { full_name: string; address: string } | null };
export type Procedure = {
  title: string;
  language: Lang;
  started_at: string;
  deadline: string;
  clauses: { title: string; body: string }[];
  note: string;
  draft?: true;
  extended?: true;
};
export type Review = { stars: number; comment: string; at: string };
export type Payment = {
  fee_uzs: number;
  commission_uzs: number;
  mediator_payout_uzs: number;
  claimant_share_uzs: number;
  respondent_share_uzs: number;
  claimant_paid_at: string | null;
  respondent_paid_at: string | null;
  status: "pending" | "held" | "released";
};
export type User = { id: string; name: string; role: Role; pending?: boolean; rejected_note?: string };
export type LoginResponse = { token: string; user: User };
export type InvitePublic = {
  code: string;
  claimant_name: string;
  dispute_type: DisputeType;
  amount_uzs: number | null;
  invite_text: string;
  status: CaseStatus;
  phone_masked?: string; // accepting needs an SMS code sent here; empty = no code
};
/** An invitation addressed to the signed-in user's phone (GET /api/my-invites/). */
export type MyInvite = { code: string; claimant_name: string; dispute_type: DisputeType; status: CaseStatus; invite_token: string; created_at: string };
export type Me = User & { phone: string; phone_verified?: boolean; consent_pd_at?: string | null; consent_ai_at?: string | null };
/** Demo SMS: no provider yet, so the server returns the code and the page shows it. */
export type SentCode = { sent_to: string; demo_code: string };
export type Stats = {
  totals: {
    cases: number;
    agreed: number;
    agreement_rate: number;
    avg_days: number;
    refunded_fees_uzs: number;
    mediators_active: number;
  };
  by_type: { type: DisputeType; count: number; agreed: number }[];
  by_region: { region: Region; count: number; agreed: number }[];
  monthly: { month: string; cases: number; agreed: number }[];
};
export type AiInvite = { text: string; checks: string[]; source: AiSource };
export type AskAnswer = { answer: string; citations: Citation[]; source: AiSource };

// ---- rooms (contract/api.md, "Rooms") ----
export type RoomParty = "claimant" | "respondent";
export type RoomMessage = { id: number | string; party: RoomParty; sender: "mediator" | RoomParty; text: string; at: string };
export type MeetingStatus = "proposed" | "accepted" | "declined" | "cancelled";
export type Meeting = {
  id: string;
  party: RoomParty;
  start: string;
  minutes: number;
  mode: "online" | "ofis";
  place: string;
  note: string;
  status: MeetingStatus;
};
export type ApprovalState = { decision: "approved" | "changes"; comment: string; at: string; current: boolean; full_name: string; address: string; rep_full_name: string; rep_address: string } | null;
export type Room = {
  case_id: string;
  code: string;
  status: CaseStatus;
  viewer: "mediator" | RoomParty;
  mediator: { name: string; registry_no: string } | null;
  names: Record<RoomParty, string>;
  represented: { kind: Behalf["kind"]; name: string; representative: string } | null;
  threads: { party: RoomParty; name: string; unread: number; last: RoomMessage | null }[];
  meetings: Meeting[];
  agreement: Agreement | null;
  agreement_hash: string;
  approvals: Record<RoomParty, ApprovalState>;
  payment: Payment | null;
  proposed_mediator: Mediator | null;
  proposed_session_at: string | null;
  quote?: Quote | null;
} & ProcedureState;

/* Operator panel (FT-18, /api/admin/). No positions, chats, brief or agreement text: docs 04, "Ruxsatlar". */
export type Paged<T> = { count: number; page: number; pages: number; results: T[] };
export type MediatorStatus = "pending" | "approved" | "rejected" | "removed";
export type AdminOverview = {
  cases: { total: number; by_status: Partial<Record<CaseStatus, number>> };
  mediators: { approved: number; pending: number };
  users: number;
  money: { held_uzs: number; payouts_due_uzs: number; payouts_due: number; commission_uzs: number };
  applications: { id: string; name: string; registry_no: string; region: Region }[];
  recent: { case_id: string; code: string; label: string; at: string }[];
};
export type AdminMediator = {
  id: string;
  name: string;
  status: MediatorStatus;
  registry_no: string;
  registry_date: string | null;
  certificate_no: string;
  certificate_date: string | null;
  areas: Area[];
  languages: Lang[];
  region: Region;
  address: string;
  phone: string;
  email: string;
  price_uzs: number;
  years: number;
  bio: string;
  rating: number;
  resolved: number;
  username: string;
  joined: string | null;
  active_cases: number;
  review_note: string;
  rejected_at: string | null;
  removed_at: string | null;
};
export type AdminCase = {
  id: string;
  code: string;
  status: CaseStatus;
  dispute_type: DisputeType;
  region: Region;
  amount_uzs: number | null;
  claimant: string;
  respondent: string;
  mediator: string;
  fee_uzs: number | null;
  created_at: string;
  updated_at: string;
};
export type AdminPayout = {
  id: number;
  case_id: string;
  code: string;
  mediator: string;
  mediator_phone: string;
  amount_uzs: number;
  commission_uzs: number;
  reason: string;
  at: string;
  paid_at: string | null;
  reference: string;
};
export type AdminCaseDetail = AdminCase & {
  description: string;
  claimant_phone: string;
  respondent_phone: string;
  represented: boolean;
  mediator_id: string | null;
  proposed_mediator: string;
  quote: Quote | null;
  payment: Payment | null;
  held_uzs: number;
  payouts: AdminPayout[];
  procedure_deadline: string | null;
  agreed_at: string | null;
  termination_reason: string;
  has_agreement: boolean;
  documents: number;
  events: { label: string; at: string }[];
};
export type AdminUser = {
  id: number;
  username: string;
  name: string;
  role: Role;
  phone: string;
  phone_verified: boolean;
  is_active: boolean;
  joined: string;
  last_login: string | null;
  cases: number;
};
