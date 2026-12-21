import type { ValuePoint } from './value-chart';
/**
 * Every query asks for exactly the fields its screen shows. That is the main
 * reason to use GraphQL: the client list never pays for position details,
 * and the client page gets everything in one round trip.
 */

export type ClientType = 'INDIVIDUAL' | 'FOUNDER';
export type PriceSource = 'LIVE' | 'CACHED' | 'STALE' | 'DEMO';
export type AlertLevel = 'INFO' | 'WARNING' | 'CRITICAL';

export interface Alert {
  level: AlertLevel;
  message: string;
}

export interface ClientListItem {
  id: string;
  name: string;
  type: ClientType;
  portfolio: {
    totalMarketValue: number;
    unrealizedGainPct: number;
    largestStock: { ticker: string; weightPct: number } | null;
  };
  founderProfile: { metrics: { vestedValue: number; alerts: Alert[] } } | null;
  rebalance: { maxDriftPct: number } | null;
  overdueTasks: { title: string; dueDate: string }[];
}

export const CLIENT_LIST = /* GraphQL */ `
  query ClientList {
    clients {
      id
      name
      type
      portfolio { totalMarketValue unrealizedGainPct largestStock { ticker weightPct } }
      founderProfile { metrics { vestedValue alerts { level message } } }
      rebalance { maxDriftPct }
      overdueTasks { title dueDate }
    }
  }
`;

export interface Position {
  holdingId: string;
  ticker: string;
  shares: number;
  costBasisPerShare: number;
  price: number;
  priceSource: PriceSource;
  marketValue: number;
  unrealizedGain: number;
  unrealizedGainPct: number;
  weightPct: number;
}

export interface FounderProfile {
  companyName: string;
  totalShares: number;
  fairValuePerShare: number;
  vestingStartDate: string;
  cliffMonths: number;
  vestingMonths: number;
  filed83b: boolean;
  companyCash: number;
  monthlyBurn: number;
  metrics: {
    vestedShares: number;
    vestedPct: number;
    vestedValue: number;
    unvestedValue: number;
    cliffDate: string;
    fullyVestedDate: string;
    runwayMonths: number | null;
    companyConcentrationPct: number;
    alerts: Alert[];
  };
}

export interface ClientDetail {
  id: string;
  name: string;
  email: string;
  type: ClientType;
  portfolio: {
    totalMarketValue: number;
    totalCostBasis: number;
    unrealizedGain: number;
    unrealizedGainPct: number;
    largestPositionPct: number;
    hasUnreliablePrices: boolean;
    positions: Position[];
  };
  founderProfile: FounderProfile | null;
  valueHistory: ValuePoint[];
  targetAllocation: { id: string; ticker: string; targetPct: number }[];
  rebalance: RebalancePlan | null;
  notes: ClientNote[];
  tasks: ClientTask[];
}

export interface ClientNote {
  id: string;
  body: string;
  createdAt: string;
}

export interface ClientTask {
  id: string;
  title: string;
  dueDate: string;
  doneAt: string | null;
  createdAt: string;
}

export type TradeAction = 'BUY' | 'SELL' | 'HOLD';

export interface RebalanceRow {
  ticker: string;
  currentPct: number;
  targetPct: number;
  driftPct: number;
  tradeValue: number;
  tradeShares: number;
  action: TradeAction;
}

export interface RebalancePlan {
  totalValue: number;
  maxDriftPct: number;
  hasUnreliablePrices: boolean;
  rows: RebalanceRow[];
}

export const CLIENT_DETAIL = /* GraphQL */ `
  query ClientDetail($id: ID!, $days: Int) {
    client(id: $id) {
      id
      name
      email
      type
      portfolio {
        totalMarketValue totalCostBasis unrealizedGain unrealizedGainPct largestPositionPct hasUnreliablePrices
        positions { holdingId ticker shares costBasisPerShare price priceSource marketValue unrealizedGain unrealizedGainPct weightPct }
      }
      valueHistory(days: $days) { date marketValue costBasis }
      targetAllocation { id ticker targetPct }
      rebalance {
        totalValue maxDriftPct hasUnreliablePrices
        rows { ticker currentPct targetPct driftPct tradeValue tradeShares action }
      }
      notes(limit: 200) { id body createdAt }
      tasks { id title dueDate doneAt createdAt }
      founderProfile {
        companyName totalShares fairValuePerShare vestingStartDate cliffMonths vestingMonths filed83b companyCash monthlyBurn
        metrics {
          vestedShares vestedPct vestedValue unvestedValue cliffDate fullyVestedDate
          runwayMonths companyConcentrationPct alerts { level message }
        }
      }
    }
  }
`;

export const ADD_HOLDING = /* GraphQL */ `
  mutation AddHolding($input: AddHoldingInput!) {
    addHolding(input: $input) { id }
  }
`;

export const UPDATE_HOLDING = /* GraphQL */ `
  mutation UpdateHolding($input: UpdateHoldingInput!) {
    updateHolding(input: $input) { id }
  }
`;

export const REMOVE_HOLDING = /* GraphQL */ `
  mutation RemoveHolding($id: ID!) {
    removeHolding(id: $id)
  }
`;

export const SET_TARGET_ALLOCATION = /* GraphQL */ `
  mutation SetTargetAllocation($input: SetTargetAllocationInput!) {
    setTargetAllocation(input: $input) { id }
  }
`;

export const ADD_NOTE = /* GraphQL */ `
  mutation AddNote($clientId: ID!, $body: String!) {
    addNote(clientId: $clientId, body: $body) { id }
  }
`;

export const DELETE_NOTE = /* GraphQL */ `
  mutation DeleteNote($id: ID!) {
    deleteNote(id: $id)
  }
`;

export const ADD_TASK = /* GraphQL */ `
  mutation AddTask($input: AddTaskInput!) {
    addTask(input: $input) { id }
  }
`;

export const SET_TASK_DONE = /* GraphQL */ `
  mutation SetTaskDone($id: ID!, $done: Boolean!) {
    setTaskDone(id: $id, done: $done) { id }
  }
`;

export const DELETE_TASK = /* GraphQL */ `
  mutation DeleteTask($id: ID!) {
    deleteTask(id: $id)
  }
`;

export const PREVIEW_HOLDINGS_IMPORT = /* GraphQL */ `
  mutation PreviewHoldingsImport($clientId: ID!, $csv: String!) {
    previewHoldingsImport(clientId: $clientId, csv: $csv) {
      validCount errorCount fileError
      rows { line ticker shares costBasisPerShare error note }
    }
  }
`;

export const IMPORT_HOLDINGS = /* GraphQL */ `
  mutation ImportHoldings($clientId: ID!, $csv: String!) {
    importHoldings(clientId: $clientId, csv: $csv) { imported }
  }
`;

export const CREATE_CLIENT = /* GraphQL */ `
  mutation CreateClient($input: CreateClientInput!) {
    createClient(input: $input) { id }
  }
`;

export const UPSERT_FOUNDER = /* GraphQL */ `
  mutation UpsertFounder($input: UpsertFounderProfileInput!) {
    upsertFounderProfile(input: $input) { id }
  }
`;

/* ---------- Advisor accounts ---------- */

export interface Advisor {
  id: string;
  email: string;
  name: string;
}

export interface AuthPayload {
  token: string;
  advisor: Advisor;
  expiresAt: string;
}

export const ME = /* GraphQL */ `
  query Me {
    me { id email name }
  }
`;

export const AUTH_CONFIG = /* GraphQL */ `
  query AuthConfig {
    authConfig { demoEnabled }
  }
`;

export const SIGN_UP = /* GraphQL */ `
  mutation SignUp($input: SignUpInput!) {
    signUp(input: $input) { token expiresAt advisor { id email name } }
  }
`;

export const SIGN_IN = /* GraphQL */ `
  mutation SignIn($input: SignInInput!) {
    signIn(input: $input) { token expiresAt advisor { id email name } }
  }
`;

export const DEMO_SIGN_IN = /* GraphQL */ `
  mutation DemoSignIn {
    demoSignIn { token expiresAt advisor { id email name } }
  }
`;

export const SIGN_OUT = /* GraphQL */ `
  mutation SignOut {
    signOut
  }
`;
