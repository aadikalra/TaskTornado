import { getCurrentLimits } from '@/lib/planTier';
import { useAuth } from '@/context/AuthContext';

export function usePlanTier() {
    const { user } = useAuth();
    return { tier: 'free' as const, label: 'Free', limits: getCurrentLimits(user?.email), isFree: true };
}
