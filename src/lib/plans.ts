export type PlanId = 'solo' | 'clinic' | 'hospital';

export interface Plan {
  id: PlanId;
  price: number; // US dollars a month
  doctors: number;
  scans: number; // a month
}

export const PLANS: Record<PlanId, Plan> = {
  solo: { id: 'solo', price: 0, doctors: 1, scans: 30 },
  clinic: { id: 'clinic', price: 149, doctors: 10, scans: 1000 },
  hospital: { id: 'hospital', price: 490, doctors: 50, scans: 5000 },
};
