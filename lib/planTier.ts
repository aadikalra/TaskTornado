// One free plan with explicit account overrides. Cookies and auth metadata cannot raise limits.
export type PlanTier = 'free';

export function getPlanTier(): PlanTier { return 'free'; }
export function setPlanTier(_tier: PlanTier): void {
    if (typeof document !== 'undefined') document.cookie = 'taskTornadoPlanTier=; Max-Age=0; path=/';
}

export const FREE_LIMITS = {
        // Core
        homeworkEntries: 20,
        activeTests: 10,
        flashcardStorage: 20,
        // AI
        aiQuickPerDay: 20,
        aiDeepPerDay: 8,
        aiCloudPerDay: 0,
        aiQuizGenPerDay: 3,
        aiFlashcardGenPerDay: 3,
        aiQuizGenPerWeek: Infinity,
        aiFlashcardGenPerWeek: Infinity,
        // Translation
        translationsPerDay: 5,
        translationMaxChars: 1000,
        translationContextExplanation: true,
        // Community
        discussionBoardsJoin: 2,
        discussionPostsPerDay: 2,
        discussionRepliesPerDay: 5,
        canCreateBoards: false,
        studyGroupsJoin: 1,
        studyGroupMessagesPerDay: 10,
        canCreateStudyGroups: false,
        studyGroupMemberCap: 5,
        studyGroupFileSharing: false,
        webSaves: 5,
        webSaveFolders: true,
        // Additional feature availability
        googleClassroomSync: false,
        writingAssist: true,
        guardianDashboard: false,
        guardianAIChatPerDay: 0,
        multiChildAccounts: 0,
        weeklyEmailReports: false,
        ads: true,
        smartScheduling: false,
        studyTimerAnalytics: false,
        smartAlerts: false,
    } as const;
export const TIER_LIMITS = { free: FREE_LIMITS } as const;

// Server callers must use the authenticated user's email, never request input or user_metadata.
export function getAccountAiLimitMultiplier(email?: string | null): number {
    return email?.trim().toLowerCase() === 'aadikalra.work@gmail.com' ? 2 : 1;
}

const ACCOUNT_LIMITS = {
    ...FREE_LIMITS,
    activeTests: 15,
    aiQuickPerDay: FREE_LIMITS.aiQuickPerDay * 2,
    aiDeepPerDay: FREE_LIMITS.aiDeepPerDay * 2,
    aiCloudPerDay: FREE_LIMITS.aiCloudPerDay * 2,
    aiQuizGenPerDay: FREE_LIMITS.aiQuizGenPerDay * 2,
    aiFlashcardGenPerDay: FREE_LIMITS.aiFlashcardGenPerDay * 2,
    translationsPerDay: FREE_LIMITS.translationsPerDay * 2,
    guardianAIChatPerDay: FREE_LIMITS.guardianAIChatPerDay * 2,
};

export function getCurrentLimits(email?: string | null) {
    return getAccountAiLimitMultiplier(email) === 2 ? ACCOUNT_LIMITS : FREE_LIMITS;
}
export function getTierLabel(_tier: PlanTier): string { return 'Free'; }
