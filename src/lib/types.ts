export type TargetProvider = "creem" | "polar" | "paddle";

export interface MigrationProduct {
  sourceId: string;
  name: string;
  priceCents: number;
  currency: string;
  interval: "month" | "year" | "one_time";
}

export interface MigrationSubscriber {
  sourceId: string;
  email: string;
  status: "active" | "paused" | "cancelled" | "expired";
  productSourceId: string;
  renewsAt: string | null;
}

export interface MigrationLicenseKey {
  sourceId: string;
  key: string;
  customerEmail: string;
  status: "active" | "inactive" | "expired" | "disabled";
  activationsUsed: number;
  activationsLimit: number;
}

export interface ExitSnapshot {
  exportedAt: string;
  storeId: string;
  products: MigrationProduct[];
  subscribers: MigrationSubscriber[];
  licenseKeys: MigrationLicenseKey[];
}
