export interface MoySkladCredentials {
  login: string
  password: string
}

export interface MoySkladOrganization {
  id: string
  name: string
}

export interface DashboardData {
  organization: MoySkladOrganization | null
  // Will be populated based on your dashboard picture
}
