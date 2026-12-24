/**
 * Seeded demonstration accounts used by the development-only role switcher.
 * These identities are synthetic and exist only for the prototype.
 */
export interface DemoAccount {
  username: string;
  label: string;
  scope: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { username: "hq.exec", label: "Headquarters Executive", scope: "Zonal HQ" },
  { username: "hq.officer", label: "Headquarters Officer", scope: "Zonal HQ" },
  { username: "div.danapur", label: "Divisional Officer", scope: "Danapur" },
  { username: "div.dhanbad", label: "Divisional Officer", scope: "Dhanbad" },
  { username: "div.sonpur", label: "Divisional Officer", scope: "Sonpur" },
  { username: "div.samastipur", label: "Divisional Officer", scope: "Samastipur" },
  { username: "div.ddu", label: "Divisional Officer", scope: "DDU" },
  { username: "proj.officer", label: "Project Officer", scope: "Sonpur" },
  { username: "field.abs", label: "Field Engineer", scope: "ABS Demo Project" },
  { username: "viewer.demo", label: "Read-only Viewer", scope: "Zonal HQ" },
  { username: "admin.demo", label: "System Administrator", scope: "Zonal HQ" },
];

export const DEMO_PASSWORD = "demo123";
