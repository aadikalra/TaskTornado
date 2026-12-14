'use client';

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  FormEvent,
  KeyboardEvent,
} from 'react';

import { usePathname } from 'next/navigation';
import { useHotkeys } from 'react-hotkeys-hook';

import { useAI } from '@/context/AIContext';

import { useRateLimitReset } from '@/hooks/useRateLimitReset';

import { HugeIcon } from '@/lib/huge-icon-map';
import { PanelRight } from 'lucide-react';
import { Button } from './ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { Textarea } from './ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Markdown } from './markdown';
import { FlashcardDeck } from './Flashcard';
import { QuizQuestion } from './Quiz';
import { Class, Homework, Test } from '@/context/ClassContext';
import { useClassContext } from '@/context/ClassContext';
import { useHomeworkContext } from '@/context/HomeworkContext';
import { useTestContext } from '@/context/TestContext';
import { useAuth } from '@/context/AuthContext';
import { Toast, ToastContainer } from './Toast';
import { AIChecklist } from '@/components/ai-checklist';
import { useUpgrade } from '@/context/UpgradeContext';
import BulkAddHomeworkDisplay from '@/components/BulkAddHomeworkDisplay';
import { Message, InteractiveButton, AIChecklistData } from './ai-assistant/types';
import { parseInteractiveButtons, parseChecklist, getCookie, setCookie, deleteCookie, getMessageGroups } from './ai-assistant/utils';
import { GenerationProgressBar } from './ai-assistant/GenerationProgressBar';
import { AuroraAvatar } from './ai-assistant/AuroraAvatar';
import { ChatInput } from './ai-assistant/ChatInput';
import { ContextChips } from './ai-assistant/ContextChips';
import { MessageItem } from './ai-assistant/MessageItem';
import { MessageSendMotion, captureMessageSend, type MessageSendTransfer } from './ai-assistant/MessageSendMotion';
import {
  AIQuotaPopover,
  type AIUsageSummary,
} from './ai-assistant/AIQuotaPopover';
import { AI_CONNECTION_EVENT, useAiConnection } from '@/hooks/use-ai-connection';
import { AI_DAILY_ALLOWANCE_ENABLED, AI_PLAN_LIMITS } from '@/lib/ai/config';
import { formatCalendarDate } from '@/lib/dateUtils';
import { readChatEvents } from '@/lib/ai/chat-stream';
import {
  proposeTestReschedule,
  deferWebsiteChatCompletion,
  TEST_RESCHEDULE_PENDING,
  type TestRescheduleReview,
} from '@/lib/ai/website-test-reschedule';
import { executeAssignmentManagement, summarizeAssignmentManagement } from '@/lib/ai/assignment-management';

/* -------------------------------------------------------------------------- */
/* Animation variants                          */
/* -------------------------------------------------------------------------- */

const messageVariants = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.3 } },
  exit: { opacity: 0, scale: 0.9, transition: { duration: 0.2 } },
};

const handwritingSentenceVariants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.3,
    },
  },
} as const;

const handwritingCharVariants = {
  hidden: { opacity: 0, scale: 0.8, filter: 'blur(2px)' },
  visible: {
    opacity: 1,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.25,
      ease: 'easeOut',
    },
  },
} as const;

interface AIAssistantProps {
  isOpen?: boolean;
  onClose?: () => void;
  isCentered?: boolean;
}

function normalizeTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function calendarDayKey(date: Date | string): string {
  if (typeof date === 'string') {
    const match = date.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  const parsed = date instanceof Date ? date : new Date(date);
  if (isNaN(parsed.getTime())) return '';
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatShortDateLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const PLACEHOLDER_ADD_CONTENTS = new Set([
  'Preparing your homework update.',
  'Preparing your test update.',
  'Adding your homework…',
  'Adding your test…',
  'Adding your homework and test…',
]);

function summarizeBulkDisplayForHistory(msg: Message): string {
  if (msg.role === 'assistant' && msg.bulkAddDisplay?.homeworks?.length && PLACEHOLDER_ADD_CONTENTS.has(msg.content.trim())) {
    const kind = msg.bulkAddDisplay.itemType === 'test' ? 'test' : 'homework';
    const classById = new Map(msg.bulkAddDisplay.classes.map((c) => [c.id, c.name]));
    return msg.bulkAddDisplay.homeworks.map((item) => {
      const cls = classById.get(item.classId) || (item as { className?: string }).className || 'your class';
      const dateLabel = item.dueDate
        ? new Date(item.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
        : '';
      return dateLabel
        ? `Added ${kind} “${item.title}” to ${cls} (${dateLabel}).`
        : `Added ${kind} “${item.title}” to ${cls}.`;
    }).join(' ');
  }
  return msg.content;
}

type ActiveTestReview = { messageId: number; review: TestRescheduleReview; saving: boolean };

function isTransientTestReview(message: Message) {
  return message.toolCall === 'update_test' &&
    (message.content === TEST_RESCHEDULE_PENDING || message.content === 'Rescheduling your test…');
}

export function AIAssistant({ isOpen: propIsOpen, onClose, isCentered = false }: AIAssistantProps = {}) {
  /* ---------------------------------------------------------------------- */
  /* Cookie Helper Functions                 */
  /* ---------------------------------------------------------------------- */

  // Cookie functions moved to utils

  /* -------------------------------------------------------------------------- */
  /* State                               */
  /* -------------------------------------------------------------------------- */
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const pathname = usePathname();
  const isOpen = propIsOpen !== undefined ? propIsOpen : internalIsOpen;
  const setIsOpen = onClose || setInternalIsOpen;

  // State management moved to AIContext for global sync
  const { aiInput: input, setAIInput: setInput } = useAI();
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [expandedUserMessages, setExpandedUserMessages] = useState<Record<string, boolean>>({});
  const [expandedToolDetails, setExpandedToolDetails] = useState<Record<string, boolean>>({});

  const [messages, setMessages] = useState<Message[]>(() => {
    // Restore messages from cookies on initial load
    if (typeof window !== 'undefined') {
      try {
        console.log('Attempting to restore messages from cookies');
        const savedMessages = getCookie('ai-assistant-messages');
        if (savedMessages) {
          const parsed = JSON.parse(savedMessages);
          // Convert timestamp strings back to Date objects
          return parsed.filter((msg: Message) => !isTransientTestReview(msg)).map((msg: any) => ({
            ...msg,
            timestamp: new Date(msg.timestamp)
          }));
        }
      } catch (error) {
        console.warn('Failed to restore messages from cookies:', error);
      }
    }
    console.log('No saved messages found, starting with empty array');
    return [];
  });

  useEffect(() => {
    const activeMsg = messages.find(m => m.isLoading && m.role === 'assistant');
    if (!activeMsg) return;

    const hasThoughtsOrTools = !!(activeMsg.thought || activeMsg.toolCall);
    const hasActualResponseContent = !!(activeMsg.content && activeMsg.content !== 'Thinking...');

    if (hasThoughtsOrTools) {
      setExpandedThoughts(prev => {
        const currentVal = prev[activeMsg.id];
        const nextVal = !hasActualResponseContent;
        if (currentVal !== nextVal) {
          return { ...prev, [activeMsg.id]: nextVal };
        }
        return prev;
      });
    }
  }, [messages]);
  const [isAILoading, setIsAILoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFlashcards, setShowFlashcards] = useState(false);
  const [showHomeworkEffect, setShowHomeworkEffect] = useState(false);
  const [flashcards, setFlashcards] = useState<import('./Flashcard').Flashcard[]>([]);
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  // Message counters for tracking AI usage by model
  const [quickMessageCounter, setQuickMessageCounter] = useState(0);
  const [deeperMessageCounter, setDeeperMessageCounter] = useState(0);
  const [quotaSummary, setQuotaSummary] = useState<AIUsageSummary | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const { user, full_name } = useAuth();



  // Model selection state
  const [selectedModel, setSelectedModel] = useState<'quick' | 'tutor'>('quick');

  // Input wipe animation state
  const [hasWiped, setHasWiped] = useState(false);

  const [isInputFocused, setIsInputFocused] = useState(false);

  // Resize state and refs
  const [panelSize, setPanelSize] = useState({ width: 500, height: 600 });
  const resizeRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);

  // Context hooks – must be called unconditionally
  const aiContext = useAI();
  const classContext = useClassContext();
  const homeworkContext = useHomeworkContext();
  const testContext = useTestContext();

  const latestSchedule = useRef({ userId: user?.id, classes: classContext, tests: testContext });
  useLayoutEffect(() => {
    latestSchedule.current = { userId: user?.id, classes: classContext, tests: testContext };
  }, [user?.id, classContext, testContext]);

  // Refs
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const [sendTransfer, setSendTransfer] = useState<MessageSendTransfer | null>(null);
  const finishSendTransfer = useCallback(() => setSendTransfer(null), []);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null); // Added abortControllerRef

  const activeTestReview = useRef<ActiveTestReview | null>(null);
  const [testReview, setTestReview] = useState<ActiveTestReview | null>(null);

  const finishTestReview = useCallback((
    messageId: number,
    text: string,
    status: 'success' | 'error',
  ) => {
    setMessages(prev => prev.map(message => message.id === messageId && isTransientTestReview(message) ? {
      ...message,
      content: text,
      toolCalls: [{ name: 'update_test', status, error: status === 'error' ? text : undefined }],
      isLoading: false,
    } : message));
  }, []);

  const discardTestReview = useCallback((text = 'Test reschedule review closed.') => {
    const active = activeTestReview.current;
    if (!active) return;
    active.review.cancel();
    activeTestReview.current = null;
    setTestReview(null);
    finishTestReview(active.messageId, text, 'error');
  }, [finishTestReview]);

  useLayoutEffect(() => () => {
    abortControllerRef.current?.abort();
    discardTestReview();
  }, [user?.id, pathname, isOpen, discardTestReview]);

  useLayoutEffect(() => {
    if (testReview && !messages.some(message => message.id === testReview.messageId && isTransientTestReview(message))) {
      discardTestReview();
    }
  }, [messages, testReview, discardTestReview]);

  const confirmTestReview = async (review: TestRescheduleReview) => {
    const active = activeTestReview.current;
    if (!active || active.review !== review || active.saving) return;
    active.saving = true;
    setTestReview({ ...active });
    const result = await review.confirm(latestSchedule.current, formatCalendarDate(new Date()));
    if (activeTestReview.current !== active) return;
    activeTestReview.current = null;
    setTestReview(null);
    if (result) finishTestReview(active.messageId, result.text, result.status);
  };

  // Safeguard destructuring
  const { chat, error: aiError, setError: setAIError = () => { }, setAIInput, isAISidebarMode, setAISidebarMode } = aiContext || {};

  const { classes = [] } = classContext || {};
  const { homeworks = [], addHomework = async () => { }, updateHomework, deleteHomework } = homeworkContext;
  const { tests = [], addTest = async () => { } } = testContext || {};

  const homeworksRef = useRef(homeworks);
  homeworksRef.current = homeworks;
  const testsRef = useRef(tests);
  testsRef.current = tests;

  const findMatchingClass = (className?: string) => {
    const reqName = (className || '').trim().toLowerCase();
    if (!reqName) {
      return classes.length === 1 ? classes[0] : undefined;
    }
    return classes.find((c: any) => {
      const cName = (c.name || '').toLowerCase();
      if (!cName) return false;
      return (
        cName === reqName ||
        cName.includes(reqName) ||
        reqName.includes(cName) ||
        (reqName.includes('math') && (cName.includes('calc') || cName.includes('algebra') || cName.includes('geom') || cName.includes('math') || cName.includes('trig'))) ||
        (reqName.includes('english') && (cName.includes('english') || cName.includes('lit') || cName.includes('lang') || cName.includes('ela'))) ||
        (reqName.includes('science') && (cName.includes('bio') || cName.includes('chem') || cName.includes('phys') || cName.includes('sci')))
      );
    });
  };

  const parseDueDate = (dateStr?: string): Date => {
    if (!dateStr) return new Date();
    const trimmed = dateStr.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const d = new Date(trimmed + 'T12:00:00');
      if (!isNaN(d.getTime())) return d;
    }
    const direct = new Date(trimmed);
    if (!isNaN(direct.getTime())) return direct;
    const now = new Date();
    const lower = trimmed.toLowerCase();
    if (lower.includes('tomorrow')) {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      return d;
    }
    if (lower.includes('today')) return now;
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const targetIdx = days.findIndex(day => lower.includes(day));
    if (targetIdx !== -1) {
      const d = new Date(now);
      let diff = targetIdx - d.getDay();
      if (diff < 0) diff += 7;
      d.setDate(d.getDate() + diff);
      return d;
    }
    return now;
  };

  // State to trigger chip rotation
  const [chipRotation, setChipRotation] = useState(0);

  // Active interactive question state for ChatInput morphing
  const [activeClarificationQuestion, setActiveClarificationQuestion] = useState<{ question: string; options: string[] } | null>(null);

  // ContextChips data generation moved to components/ai-assistant/ContextChips.tsx

  // Toast state
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Dark mode
  const { handlePlanLimitError } = useUpgrade();

  // The server connection and atomic free quota are authoritative. Keep free-tier
  // values only as a brief loading fallback.
  const { usingOwnKey } = useAiConnection();
  const dailyAllowanceEnabled = AI_DAILY_ALLOWANCE_ENABLED && quotaSummary?.dailyAllowanceEnabled !== false;
  const quickLimit = usingOwnKey || !dailyAllowanceEnabled ? Infinity :
    quotaSummary?.limits.quick ?? AI_PLAN_LIMITS.free.quick;
  const deepLimit = usingOwnKey || !dailyAllowanceEnabled ? Infinity :
    quotaSummary?.limits.tutor ?? AI_PLAN_LIMITS.free.tutor;
  const combinedLimitReached = Boolean(
    dailyAllowanceEnabled && !usingOwnKey && quotaSummary &&
    quotaSummary.usage.combined >= quotaSummary.limits.combined
  );

  // Automatically clear rate-limit cookies at midnight
  useRateLimitReset();

  // Reset wipe animation whenever the assistant is opened
  useEffect(() => {
    if (isOpen) {
      setHasWiped(false);
    }
  }, [isOpen]);

  // Scroll visibility for top controls
  const [showHeader, setShowHeader] = useState(true);
  const lastScrollY = useRef(0);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const currentScrollY = e.currentTarget.scrollTop;
    if (currentScrollY <= 10) {
      setShowHeader(true);
    } else if (currentScrollY > lastScrollY.current) {
      setShowHeader(false); // Scrolling down
    } else if (currentScrollY < lastScrollY.current) {
      setShowHeader(true); // Scrolling up
    }
    lastScrollY.current = currentScrollY;
  };



  const clearConversation = () => {
    finishSendTransfer();
    abortControllerRef.current?.abort();
    discardTestReview();
    setActiveClarificationQuestion(null);
    setMessages([]);
    setFlashcards([]);
    setQuizQuestions([]);
    setShowFlashcards(false);
    setShowQuiz(false);
    setError(null);
    setShowHomeworkEffect(false);

    // Clear cookies and localStorage
    if (typeof window !== 'undefined') {
      deleteCookie('ai-assistant-messages');
      localStorage.removeItem('ai-assistant-input');
    }
  };

  const addToast = (toast: Omit<Toast, 'id'>) => {
    const id = Date.now().toString();
    setToasts(prev => [...prev, { ...toast, id }]);
  };

  /* ---------------------------------------------------------------------- */
  /* Effects                               */
  /* ---------------------------------------------------------------------- */

  // Save input to localStorage moved to AIContext


  // Save messages to cookies whenever they change
  useEffect(() => {
    console.log('Cookie save effect triggered, messages length:', messages.length);
    if (typeof window !== 'undefined' && messages.length > 0) {
      try {
        const persistableMessages = messages.filter(message => !isTransientTestReview(message));
        // Convert Date objects to strings for JSON serialization
        const serializedMessages = persistableMessages.map(msg => ({
          ...msg,
          timestamp: msg.timestamp.toISOString()
        }));

        const jsonString = JSON.stringify(serializedMessages);
        console.log('Attempting to save messages to cookie, size:', jsonString.length);

        // Check if the data fits within cookie size limits (roughly 4KB)
        if (jsonString.length < 3800) {
          setCookie('ai-assistant-messages', jsonString, 30);
          console.log('Messages saved to cookie successfully');
        } else {
          console.warn('Message history too large for cookies, clearing old messages');
          // Keep only the last 10 messages
          const recentMessages = persistableMessages.slice(-10);
          const truncatedSerialized = recentMessages.map(msg => ({
            ...msg,
            timestamp: msg.timestamp.toISOString()
          }));
          setCookie('ai-assistant-messages', JSON.stringify(truncatedSerialized), 30);
          console.log('Truncated messages saved to cookie');
        }
      } catch (error) {
        console.warn('Failed to save messages to cookies:', error);
      }
    }
  }, [messages]);



  // Show AI error as a message
  useEffect(() => {
    if (aiError) {
      const errorMessage =
        typeof aiError === 'string'
          ? aiError
          : (aiError as Error)?.message || 'An error occurred';

      setMessages((prev) => [
        ...prev,
        {
          id: prev.length,
          role: 'assistant',
          content: `Error: ${errorMessage}`,
          timestamp: new Date(),
          isError: true,
        },
      ]);
      setError(null);
    }
  }, [aiError, setError]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (sendTransfer) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sendTransfer]);

  useEffect(() => {
    if (!isOpen) finishSendTransfer();
  }, [isOpen, finishSendTransfer]);

  // Handle keyboard shortcuts for interactive buttons
  useEffect(() => {
    const handleKeyDown = (e: Event) => {
      // Only handle shortcuts when not typing in the input
      if (document.activeElement?.tagName === 'TEXTAREA' || document.activeElement?.tagName === 'INPUT') {
        return;
      }

      // Find the last assistant message with interactive buttons
      const lastAssistantMessage = messages
        .filter(msg => msg.role === 'assistant' && msg.interactiveButtons && msg.interactiveButtons.length > 0)
        .pop();

      if (!lastAssistantMessage) return;

      // Check if it's a keyboard event and has a key property
      if ('key' in e) {
        const keyboardEvent = e as unknown as KeyboardEvent;

        // Check if any button shortcut matches the pressed key
        const matchingButton = lastAssistantMessage.interactiveButtons?.find(
          button => button.shortcut && button.shortcut.toLowerCase() === keyboardEvent.key.toLowerCase()
        );

        if (matchingButton) {
          keyboardEvent.preventDefault();
          handleInteractiveButtonClick(matchingButton);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [messages]);

  const loadQuotaSummary = useCallback(async (showLoading = false) => {
    if (!user) return;
    if (showLoading) setQuotaLoading(true);

    try {
      const response = await fetch('/api/ai/usage', { cache: 'no-store' });
      if (!response.ok) return;

      const summary = (await response.json()) as AIUsageSummary;
      setQuotaSummary(summary);
      setQuickMessageCounter(summary.usage.actions.quick);
      setDeeperMessageCounter(summary.usage.actions.tutor);
    } catch (quotaError) {
      console.warn('AI allowance could not be refreshed:', quotaError);
    } finally {
      if (showLoading) setQuotaLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const changed = () => { void loadQuotaSummary(); };
    window.addEventListener(AI_CONNECTION_EVENT, changed);
    return () => window.removeEventListener(AI_CONNECTION_EVENT, changed);
  }, [loadQuotaSummary]);

  // Refresh when Aurora opens and periodically while it stays open. This keeps
  // usage from the grader, translator, and other AI tools reflected here too.
  useEffect(() => {
    if (!user || !isOpen) return;

    void loadQuotaSummary(true);
    const refreshTimer = window.setInterval(
      () => void loadQuotaSummary(false),
      60_000
    );
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadQuotaSummary(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(refreshTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen, loadQuotaSummary, user]);



  /* ---------------------------------------------------------------------- */
  /* Helper & Parsing Functions                      */
  /* ---------------------------------------------------------------------- */
  /* Submit handling                           */
  /* ---------------------------------------------------------------------- */
  const handleMouseDown = (e: React.MouseEvent, direction: string) => {
    e.preventDefault();
    isResizingRef.current = true;

    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = panelSize.width;
    const startHeight = panelSize.height;

    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;

      if (direction.includes('left')) {
        const newWidth = startWidth - (e.clientX - startX);
        setPanelSize(prev => ({ ...prev, width: Math.max(300, Math.min(800, newWidth)) }));
      }
      if (direction.includes('right')) {
        const newWidth = startWidth + (e.clientX - startX);
        setPanelSize(prev => ({ ...prev, width: Math.max(300, Math.min(800, newWidth)) }));
      }
      if (direction.includes('top')) {
        const newHeight = startHeight - (e.clientY - startY);
        setPanelSize(prev => ({ ...prev, height: Math.max(400, Math.min(900, newHeight)) }));
      }
      if (direction.includes('bottom')) {
        const newHeight = startHeight + (e.clientY - startY);
        setPanelSize(prev => ({ ...prev, height: Math.max(400, Math.min(900, newHeight)) }));
      }
    };

    const handleMouseUp = () => {
      isResizingRef.current = false;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleInteractiveButtonClick = async (button: InteractiveButton) => {
    if (button.action === 'copy') {
      if (button.payload) {
        const fallbackCopy = (text: string) => {
          const textArea = document.createElement('textarea');
          textArea.value = text;
          // Avoid scrolling to bottom
          textArea.style.top = '0';
          textArea.style.left = '0';
          textArea.style.position = 'fixed';
          document.body.appendChild(textArea);
          textArea.focus();
          textArea.select();
          try {
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            if (!successful) throw new Error('Fallback string copy failed');
          } catch (err) {
            document.body.removeChild(textArea);
            throw err;
          }
        };

        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
              await navigator.clipboard.writeText(button.payload);
            } catch (err) {
              // If modern clipboard API fails (e.g. insecure local context), try fallback
              fallbackCopy(button.payload);
            }
          } else {
            fallbackCopy(button.payload);
          }

          addToast({
            type: 'success',
            title: 'Copied!',
            message: 'AI response copied to clipboard.',
            duration: 3000
          });
        } catch (err) {
          console.error('Failed to copy text:', err);
          addToast({
            type: 'error',
            title: 'Copy Failed',
            message: 'Could not copy to clipboard. Please check browser permissions.',
            duration: 4000
          });
        }
      }
      return;
    }

    // Create a user message directly with the button's prompt
    const userMessage: Message = {
      id: Date.now(),
      role: 'user',
      content: button.prompt,
      timestamp: new Date(),
    };

    setInput(''); // Clear input

    // Trigger AI response (handles adding both user and assistant messages)
    await triggerAIResponse(button.prompt);
  };

  const triggerAIResponse = async (userInput: string, animateFromComposer = false, history: Message[] = messages) => {

    if (combinedLimitReached) {
      try {
        throw new Error(
          `PLAN_LIMIT:You've used today's shared AI allowance. It resets tomorrow.`
        );
      } catch (err: any) {
        handlePlanLimitError(err);
      }
      return;
    }

    // Check daily message limit
    const currentCounter =
      selectedModel === 'quick' ? quickMessageCounter : deeperMessageCounter;
    const maxLimit = selectedModel === 'quick' ? quickLimit : deepLimit;

    if (maxLimit !== Infinity && currentCounter >= maxLimit) {
      try {
        throw new Error(`PLAN_LIMIT:You've used all ${maxLimit} ${selectedModel === 'quick' ? 'Quick' : 'Deep'} messages for today — connect your own key in AI settings to continue.`);
      } catch (err: any) { handlePlanLimitError(err); }
      return;
    }

    discardTestReview();
    // Set loading state
    setActiveClarificationQuestion(null);
    setIsAILoading(true);

    // Create user and loading messages
    const userMessage: Message = {
      id: Date.now(),
      role: 'user',
      content: userInput,
      timestamp: new Date(),
    };

    const loadingMsg: Message = {
      id: Date.now() + 1,
      role: 'assistant',
      content: 'Thinking...',
      timestamp: new Date(),
      isLoading: true,
      chunks: []
    };

    if (animateFromComposer) {
      setSendTransfer(captureMessageSend(userMessage.id, userInput, inputRef.current));
      setInput('');
    }

    // Add both messages to state simultaneously (preserves Aurora morph animation)
    setMessages(prev => [...prev, userMessage, loadingMsg]);

    // Create a new AbortController for this request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort(); // Abort any previous pending request
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const signal = controller.signal;
    const scheduleAtSend = latestSchedule.current;
    let timedOut = false;
    const requestTimeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 90_000);

    try {
      const chatMessages = history.filter(message =>
        !message.isLoading && !message.isError && !isTransientTestReview(message)
      ).concat({
        id: Date.now(),
        role: 'user',
        content: userInput,
        timestamp: new Date(),
      } as Message).map(msg => ({
        role: msg.role,
        content: summarizeBulkDisplayForHistory(msg),
      }));

      // Call AI API
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: selectedModel,
          websiteTestReschedule: true,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          messages: chatMessages,
        }),
        signal, // Pass the abort signal to the fetch request
      });

      if (!response.ok) {
        let errorMessage = 'Failed to get response from AI service';
        try {
          const errorData = await response.json();
          errorMessage = errorData.details || errorData.error || errorMessage;
        } catch {
          errorMessage += ` (${response.status})`;
        }
        const requestError = new Error(errorMessage) as Error & {
          status?: number;
          retryAfter?: string | null;
        };
        requestError.status = response.status;
        requestError.retryAfter = response.headers.get('Retry-After');
        throw requestError;
      }

      // Only count requests accepted by the server. Authentication, rate-limit,
      // or provider errors should not use up the client's displayed allowance.
      if (selectedModel === 'quick') {
        setQuickMessageCounter(prev => prev + 1);
      } else {
        setDeeperMessageCounter(prev => prev + 1);
      }
      setQuotaSummary((current) => {
        if (!current) return current;
        const action = selectedModel === 'quick' ? 'quick' : 'tutor';
        return {
          ...current,
          usage: {
            combined: current.usage.combined + 1,
            actions: {
              ...current.usage.actions,
              [action]: current.usage.actions[action] + 1,
            },
          },
        };
      });

      let accumulatedResponse = '';
      let didComplete = false;
      const testEdits: Array<{ id: unknown; args: unknown }> = [];
      const accumulatedToolCalls: { id?: string, name: string, args: any, status?: 'loading' | 'success' | 'error', error?: string }[] = [];
      const assignmentSummaries: string[] = [];
      const executedAssignmentCalls = new Set<string>();
      const addSummaryLines: string[] = [];
      const executedAddCalls = new Set<string>();

      for await (const data of deferWebsiteChatCompletion(readChatEvents(response))) {
        if (signal.aborted || abortControllerRef.current !== controller) {
          throw new DOMException('Request cancelled', 'AbortError');
        }
        if (data.toolCall === 'update_test') {
          testEdits.push({ id: data.toolCallId, args: data.toolArgs });
          setMessages(prev => prev.map(message => message.id === loadingMsg.id ? {
            ...message,
            content: TEST_RESCHEDULE_PENDING,
            chunks: undefined,
            toolCall: 'update_test',
            toolCalls: [{ name: 'update_test', status: 'loading' }],
          } : message));
        }
        if (data.error || data.type === 'error') {
          throw new Error(data.details || data.error || data.message || 'Aurora couldn’t finish this reply. Please try again.');
        }
        const content = data.response || data.message?.content || data.delta?.content || '';

        if (content && !testEdits.length) {
          accumulatedResponse += content;

          // Update the loading message
          setMessages(prev => {
            const copy = [...prev];
            const idx = copy.findIndex(m => m.id === loadingMsg.id);
            if (idx !== -1) {
              copy[idx] = {
                ...copy[idx],
                content: accumulatedResponse,
                chunks: [...(copy[idx].chunks || []), content],
                isLoading: true,
              };
            }
            return copy;
          });
        }

        if (data.groundingMetadata) {
          setMessages(prev => {
            const copy = [...prev];
            const idx = copy.findIndex(m => m.id === loadingMsg.id);
            if (idx !== -1) {
              copy[idx] = {
                ...copy[idx],
                groundingMetadata: data.groundingMetadata,
              };
            }
            return copy;
          });
        }

        if (data.usage) {
          setMessages(prev => {
            const copy = [...prev];
            const idx = copy.findIndex(m => m.id === loadingMsg.id);
            if (idx !== -1) {
              copy[idx] = {
                ...copy[idx],
                usage: data.usage,
              };
            }
            return copy;
          });
        }

        if (data.toolCall && !testEdits.length) {
          if (data.toolCall === 'ask_user_question' && data.toolArgs?.question && Array.isArray(data.toolArgs?.options)) {
            setActiveClarificationQuestion({
              question: data.toolArgs.question,
              options: data.toolArgs.options,
            });
          }
          const initialStatus: 'loading' | 'success' = (data.toolCall === 'add_homework' || data.toolCall === 'add_multiple_homeworks' || data.toolCall === 'add_test' || data.toolCall === 'manage_assignments') ? 'loading' : 'success';
          const matchesToolCall = (tc: { id?: string; name: string }) => data.toolCallId
            ? tc.id === data.toolCallId
            : tc.name === data.toolCall;
          const exists = accumulatedToolCalls.some(matchesToolCall);
          if (exists) {
            const target = accumulatedToolCalls.find(matchesToolCall);
            if (target) target.args = data.toolArgs || target.args;
          } else {
            accumulatedToolCalls.push({ id: data.toolCallId, name: data.toolCall, args: data.toolArgs, status: initialStatus });
          }

          setMessages(prev => {
            const copy = [...prev];
            const idx = copy.findIndex(m => m.id === loadingMsg.id);
            if (idx !== -1) {
              const currentCalls = copy[idx].toolCalls || [];
              const existsInState = currentCalls.some(matchesToolCall);
              const updatedCalls = existsInState
                ? currentCalls.map(tc => matchesToolCall(tc) ? { ...tc, args: data.toolArgs || tc.args } : tc)
                : [...currentCalls, { id: data.toolCallId, name: data.toolCall as string, args: data.toolArgs, status: initialStatus }];

              copy[idx] = {
                ...copy[idx],
                toolCall: data.toolCall,
                toolArgs: data.toolArgs || copy[idx].toolArgs,
                toolCalls: updatedCalls
              };
            }
            return copy;
          });
        }

        if (data.thought) {
          setMessages(prev => {
            const copy = [...prev];
            const idx = copy.findIndex(m => m.id === loadingMsg.id);
            if (idx !== -1) {
              copy[idx] = {
                ...copy[idx],
                thought: (copy[idx].thought || '') + data.thought,
              };
            }
            return copy;
          });
        }

        if (data.done && !didComplete) {
          didComplete = true;
          if (testEdits.length) {
            // An edit response is exclusive. Never run any add or other tool
            // that might also have been streamed with it.
            const result = proposeTestReschedule(
              testEdits,
              scheduleAtSend,
              latestSchedule.current,
              formatCalendarDate(new Date()),
              !signal.aborted && abortControllerRef.current === controller,
            );
            if (result.status === 'review') {
              const active = { messageId: loadingMsg.id, review: result, saving: false };
              activeTestReview.current = active;
              setTestReview(active);
              setMessages(prev => prev.map(message => message.id === loadingMsg.id ? {
                ...message, isLoading: false,
              } : message));
            } else if (latestSchedule.current.userId === scheduleAtSend.userId) {
              finishTestReview(loadingMsg.id, result.text, result.status);
            }
            break;
          }
          // Final update - parse buttons and remove loading
          const { content: cleanContent, buttons } = parseInteractiveButtons(accumulatedResponse);
          const { content: finalCleanContent, checklist } = parseChecklist(cleanContent);

          let messageIdToUpdate: number | undefined = loadingMsg.id;

          setMessages(prev => {
            const copy = [...prev];
            const idx = copy.findIndex(m => m.id === loadingMsg.id);
            if (idx !== -1) {
              const finalMsg = {
                ...copy[idx],
                content: finalCleanContent,
                interactiveButtons: buttons,
                checklist: checklist,
                isLoading: false,
                timestamp: new Date(),
              };
              copy[idx] = finalMsg;

              // Handle tools that need UI triggers
              if (finalMsg.toolCall === 'start_flashcards' && finalMsg.toolArgs?.flashcards) {
                const topic = finalMsg.toolArgs.topic || 'Flashcards';
                const cards = finalMsg.toolArgs.flashcards.map((card: any, index: number) => ({
                  id: `card-${Date.now()}-${index}`,
                  question: card.front || card.question || `Question ${index + 1}`,
                  answer: card.back || card.answer || 'No answer provided',
                  topic: topic,
                  createdAt: new Date()
                }));

                if (typeof window !== 'undefined') {
                  localStorage.setItem('currentFlashcards', JSON.stringify(cards));
                }

                finalMsg.content = `# 🗂️ Flashcard Set: ${topic}\n\nI've created ${cards.length} flashcards for you to study. \n\n[Open Flashcards](/flashcards?t=${Date.now()}) to start reviewing them!\n\n*The flashcards will be saved for this session. You can access them later from the navigation menu.*`;
              }

              // Handle start_quiz tool
              if (finalMsg.toolCall === 'start_quiz' && finalMsg.toolArgs?.questions) {
                const topic = finalMsg.toolArgs.topic || 'Quiz';
                const questions = finalMsg.toolArgs.questions.map((q: any, index: number) => {
                  const options = q.options || ['Option A', 'Option B', 'Option C', 'Option D'];
                  const correctIndex = Array.isArray(options) ? options.indexOf(q.correctAnswer) : 0;
                  return {
                    id: `question-${Date.now()}-${index}`,
                    question: q.question || `Question ${index + 1}`,
                    options: options,
                    correctAnswer: correctIndex === -1 ? 0 : correctIndex,
                    explanation: q.explanation || '',
                    topic: topic
                  };
                });

                if (typeof window !== 'undefined') {
                  localStorage.setItem('currentQuiz', JSON.stringify(questions));
                }

                finalMsg.content = `# 📝 Quiz: ${topic}\n\nI've created ${questions.length} multiple-choice questions for you to test your knowledge.\n\n[Start Quiz](/quiz?t=${Date.now()}) to begin!\n\n*The quiz will be saved for this session. Good luck!*`;
              }
            }
            return copy;
          });

          // Execute state-modifying database updates completely outside of the render cycle
          for (let tcIdx = 0; tcIdx < accumulatedToolCalls.length; tcIdx++) {
            const tc = accumulatedToolCalls[tcIdx];
            const toolCall = tc.name;
            const toolArgs = tc.args;

            if (toolCall === 'manage_assignments') {
              const callId = tc.id || toolCall;
              if (executedAssignmentCalls.has(callId)) continue;
              executedAssignmentCalls.add(callId);
              let status: 'success' | 'error' = 'error';
              let error: string | undefined;
              let summary: string;
              try {
                if (!user) throw new Error('Sign in to edit or delete assignments.');
                const results = await executeAssignmentManagement(toolArgs, {
                  userId: user.id,
                  homeworks,
                  classIds: classes.map((classItem) => classItem.id),
                  updateHomework,
                  deleteHomework,
                });
                const failures = results.filter((result) => result.status === 'error');
                status = failures.length > 0 ? 'error' : 'success';
                error = failures.map((result) => result.error).join('\n') || undefined;
                summary = summarizeAssignmentManagement(results);
              } catch (cause) {
                error = cause instanceof Error ? cause.message : 'Please try again.';
                summary = 'I couldn’t apply those assignment changes. Please try again with the assignment title and the changes you want.';
              }
              assignmentSummaries.push(summary);
              setMessages(prev => prev.map(message => message.id === messageIdToUpdate ? {
                ...message,
                content: assignmentSummaries.join('\n\n'),
                toolCalls: message.toolCalls?.map(call => (tc.id ? call.id === tc.id : call.name === toolCall)
                  ? { ...call, status, error }
                  : call),
              } : message));
              continue;
            }

            if ((toolCall === 'add_homework' || toolCall === 'add_multiple_homeworks') && toolArgs) {
              const callId = tc.id || `${toolCall}-${tcIdx}`;
              if (executedAddCalls.has(callId)) continue;
              executedAddCalls.add(callId);

              const itemsToAdd: Array<{
                className?: string;
                title?: string;
                dueDate?: string;
                priority?: string;
                description?: string;
                links?: any[];
              }> = toolCall === 'add_homework'
                ? (Array.isArray(toolArgs.assignments) && toolArgs.assignments.length > 0
                  ? toolArgs.assignments
                  : (toolArgs.title ? [toolArgs] : []))
                : (Array.isArray(toolArgs.homeworks) ? toolArgs.homeworks : []);

              const addedHomeworks: any[] = [];
              const usedClasses: any[] = [];
              const usedClassIds = new Set<string>();
              const skippedDuplicates: string[] = [];
              const failures: string[] = [];
              const batchKeys = new Set(
                homeworksRef.current
                  .filter(hw => !hw.completed)
                  .map(hw => `${hw.classId}::${normalizeTitleKey(hw.title)}::${calendarDayKey(hw.dueDate)}`)
              );

              for (const item of itemsToAdd) {
                const title = typeof item.title === 'string' ? item.title.trim() : '';
                if (!title) continue;
                const matchedClass = findMatchingClass(item.className);
                if (!matchedClass) {
                  failures.push(`Class "${item.className || 'Unknown'}" not found for "${title}".`);
                  continue;
                }

                const parsedDate = parseDueDate(item.dueDate);
                const dedupeKey = `${matchedClass.id}::${normalizeTitleKey(title)}::${calendarDayKey(parsedDate)}`;
                if (batchKeys.has(dedupeKey)) {
                  skippedDuplicates.push(`“${title}” is already in ${matchedClass.name} for ${formatShortDateLabel(parsedDate)}.`);
                  continue;
                }

                const formattedLinks = Array.isArray(item.links)
                  ? item.links.map((l: any) =>
                      typeof l === 'string'
                        ? { id: `link-${Math.random().toString(36).substring(2, 9)}`, title: 'Reference Link', url: l }
                        : { id: l.id || `link-${Math.random().toString(36).substring(2, 9)}`, title: l.title || 'Reference Link', url: l.url || '' }
                    ).filter((l: any) => Boolean(l.url))
                  : [];

                try {
                  await addHomework(matchedClass.id, title, parsedDate, (item.priority as any) || 'medium', formattedLinks, item.description || '');
                  batchKeys.add(dedupeKey);
                  addedHomeworks.push({
                    id: `temp-${Math.random()}`,
                    title,
                    dueDate: parsedDate.toISOString(),
                    priority: item.priority || 'medium',
                    description: item.description || '',
                    links: formattedLinks,
                    classId: matchedClass.id,
                    className: matchedClass.name,
                    pinned: false,
                    completed: false,
                  });
                  if (!usedClassIds.has(matchedClass.id)) {
                    usedClassIds.add(matchedClass.id);
                    usedClasses.push(matchedClass);
                  }
                  addSummaryLines.push(`Added homework “${title}” to ${matchedClass.name} (due ${formatShortDateLabel(parsedDate)}, ${item.priority || 'medium'} priority).`);
                } catch (err: any) {
                  console.error('Error adding homework from AI:', err);
                  if (err instanceof Error && err.message.startsWith('PLAN_LIMIT:')) {
                    handlePlanLimitError(err);
                    failures.push(err.message.slice('PLAN_LIMIT:'.length));
                  } else {
                    failures.push(err?.message || `Couldn’t add "${title}".`);
                  }
                }
              }

              addSummaryLines.push(...skippedDuplicates, ...failures);
              const callStatus: 'success' | 'error' = (failures.length > 0 && addedHomeworks.length === 0 && skippedDuplicates.length === 0) ? 'error' : 'success';
              const callError = failures.length > 0
                ? (addedHomeworks.length > 0 ? `Partially added: ${failures.join(' ')}` : failures.join(' '))
                : undefined;

              if (messageIdToUpdate !== undefined) {
                const nextContent = addSummaryLines.length > 0
                  ? addSummaryLines.join('\n\n')
                  : 'I couldn’t add that homework because no matching assignment details were found.';
                setMessages(prev => prev.map(message => message.id === messageIdToUpdate ? {
                  ...message,
                  content: nextContent,
                  toolCalls: (message.toolCalls || []).map(call => (tc.id ? call.id === tc.id : call.name === toolCall)
                    ? { ...call, status: callStatus, error: callError }
                    : call),
                  bulkAddDisplay: addedHomeworks.length > 0 ? {
                    homeworks: addedHomeworks,
                    classes: usedClasses,
                    itemType: 'assignment',
                  } : message.bulkAddDisplay,
                } : message));
              }
              continue;
            }

            if (toolCall === 'add_test' && toolArgs) {
              const callId = tc.id || `${toolCall}-${tcIdx}`;
              if (executedAddCalls.has(callId)) continue;
              executedAddCalls.add(callId);

              const itemsToAdd = Array.isArray(toolArgs.tests)
                ? toolArgs.tests
                : toolArgs.title
                ? [toolArgs]
                : [];

              const addedTests: any[] = [];
              const usedClasses: any[] = [];
              const usedClassIds = new Set<string>();
              const skippedDuplicates: string[] = [];
              const failures: string[] = [];
              const batchKeys = new Set(
                testsRef.current
                  .filter(t => t.status !== 'taken' && t.status !== 'cancelled')
                  .map(t => `${t.classId}::${normalizeTitleKey(t.title)}::${calendarDayKey(t.testDate)}`)
              );

              for (const item of itemsToAdd) {
                const title = typeof item.title === 'string' ? item.title.trim() : '';
                if (!title) continue;
                const matchedClass = findMatchingClass(item.className);
                if (!matchedClass) {
                  failures.push(`Class "${item.className || 'Unknown'}" not found for "${title}".`);
                  continue;
                }

                const parsedDate = parseDueDate(item.date);
                const dedupeKey = `${matchedClass.id}::${normalizeTitleKey(title)}::${calendarDayKey(parsedDate)}`;
                if (batchKeys.has(dedupeKey)) {
                  skippedDuplicates.push(`“${title}” is already scheduled in ${matchedClass.name} for ${formatShortDateLabel(parsedDate)}.`);
                  continue;
                }

                try {
                  await addTest(matchedClass.id, title, parsedDate, (item.testType || 'exam') as any, { description: item.description || '', priority: 'high' });
                  batchKeys.add(dedupeKey);
                  addedTests.push({
                    id: `temp-test-${Math.random()}`,
                    title,
                    dueDate: parsedDate.toISOString(),
                    priority: 'high',
                    testType: item.testType || 'exam',
                    description: item.description || '',
                    links: [],
                    classId: matchedClass.id,
                    className: matchedClass.name,
                  });
                  if (!usedClassIds.has(matchedClass.id)) {
                    usedClassIds.add(matchedClass.id);
                    usedClasses.push(matchedClass);
                  }
                  addSummaryLines.push(`Added test “${title}” to ${matchedClass.name} (${formatShortDateLabel(parsedDate)}).`);
                } catch (err: any) {
                  console.error('Error adding test from AI:', err);
                  if (err instanceof Error && err.message.startsWith('PLAN_LIMIT:')) {
                    handlePlanLimitError(err);
                    failures.push(err.message.slice('PLAN_LIMIT:'.length));
                  } else {
                    failures.push(err?.message || `Couldn’t add "${title}".`);
                  }
                }
              }

              addSummaryLines.push(...skippedDuplicates, ...failures);
              const callStatus: 'success' | 'error' = (failures.length > 0 && addedTests.length === 0 && skippedDuplicates.length === 0) ? 'error' : 'success';
              const callError = failures.length > 0
                ? (addedTests.length > 0 ? `Partially added: ${failures.join(' ')}` : failures.join(' '))
                : undefined;

              if (messageIdToUpdate !== undefined) {
                const nextContent = addSummaryLines.length > 0
                  ? addSummaryLines.join('\n\n')
                  : 'I couldn’t add that test because no matching test details were found.';
                setMessages(prev => prev.map(message => message.id === messageIdToUpdate ? {
                  ...message,
                  content: nextContent,
                  toolCalls: (message.toolCalls || []).map(call => (tc.id ? call.id === tc.id : call.name === toolCall)
                    ? { ...call, status: callStatus, error: callError }
                    : call),
                  bulkAddDisplay: addedTests.length > 0 ? {
                    homeworks: addedTests,
                    classes: usedClasses,
                    itemType: 'test',
                  } : message.bulkAddDisplay,
                } : message));
              }
            }
          }
        }
      }
      if (!didComplete || (!accumulatedResponse.trim() && !testEdits.length && accumulatedToolCalls.length === 0)) {
        throw new Error('Aurora didn’t finish a reply. Please retry your message.');
      }
    } catch (error: any) {
      if (error.name === 'AbortError' && !timedOut) {
        console.log('Request aborted by user');
        // Update the loading message to indicate stopped
        setMessages(prev => {
          const copy = [...prev];
          const idx = copy.findIndex(m => m.id === loadingMsg.id);
          if (idx !== -1) {
            copy[idx] = {
              ...copy[idx],
              content: copy[idx].toolCall === 'update_test' || copy[idx].content === 'Thinking...'
                ? 'Stopped.' : copy[idx].content,
              toolCalls: copy[idx].toolCalls?.map(call => call.name === 'update_test'
                ? { ...call, status: 'error' as const, error: 'The reschedule was cancelled.' } : call),
              isLoading: false,
            };
          }
          return copy;
        });
      } else {
        const message = timedOut
          ? 'Aurora took too long to reply. Please try again.'
          : error instanceof Error ? error.message : 'Aurora couldn’t reply. Please try again.';
        setError(message);
        // Keep the reply visible, with a retry action, instead of silently
        // deleting it and leaving only the student's message on screen.
        setMessages(prev => prev.map(item => item.id === loadingMsg.id ? {
          ...item,
          content: message,
          toolCalls: item.toolCalls?.map(call => call.name === 'update_test'
            ? { ...call, status: 'error' as const, error: message } : call),
          chunks: undefined,
          isLoading: false,
          isError: true,
        } : item));
      }
    } finally {
      window.clearTimeout(requestTimeout);
      if (abortControllerRef.current === controller) {
        setIsAILoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleStopResponse = (e: any) => {
    e.preventDefault();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleRetryMessage = (targetMsg: Message) => {
    if (isAILoading) return;
    const targetIdx = messages.findIndex(m => m.id === targetMsg.id);
    if (targetIdx !== -1) {
      const userIndex = messages.slice(0, targetIdx).findLastIndex(m => m.role === 'user');
      if (userIndex !== -1) {
        const retryHistory = messages.slice(0, userIndex);
        setMessages(retryHistory);
        void triggerAIResponse(messages[userIndex].content, false, retryHistory);
      }
    }
  };

  const submitMessageText = async (rawText: string, animateFromComposer = false) => {
    const userInput = rawText.trim();

    if (!userInput || isAILoading) return;

    if (combinedLimitReached) {
      try {
        throw new Error(
          `PLAN_LIMIT:You've used today's shared AI allowance. It resets tomorrow.`
        );
      } catch (err: any) {
        handlePlanLimitError(err);
      }
      return;
    }

    // Check daily message limit based on selected model
    const currentCounter =
      selectedModel === 'quick' ? quickMessageCounter : deeperMessageCounter;
    const maxLimit = selectedModel === 'quick' ? quickLimit : deepLimit;

    if (maxLimit !== Infinity && currentCounter >= maxLimit) {
      try {
        throw new Error(`PLAN_LIMIT:You've used all ${maxLimit} ${selectedModel === 'quick' ? 'Quick' : 'Deep'} messages for today — connect your own key in AI settings to continue.`);
      } catch (err: any) { handlePlanLimitError(err); }
      return;
    }

    // Clear saved input from localStorage after submission
    if (typeof window !== 'undefined') {
      localStorage.removeItem('ai-assistant-input');
    }

    // Regular AI chat — triggerAIResponse handles adding both user and assistant messages
    await triggerAIResponse(userInput, animateFromComposer);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await submitMessageText(input, true);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isAILoading) {
        handleSubmit(e as unknown as FormEvent<HTMLFormElement>);
      }
    }
  };

  // Toggle Aurora
  const toggleAIAssistant = () => {
    if (onClose && !isOpen) {
      onClose();
    } else if (!onClose) {
      setInternalIsOpen(!isOpen);
    }
  };

  const messageGroups = getMessageGroups(messages);

  useHotkeys(
    'esc',
    () => {
      if (onClose) {
        onClose();
      } else {
        setInternalIsOpen(false);
      }
    },
    { enableOnFormTags: true }
  );

  const renderToggleButton = () => {
    if (onClose !== undefined) return null; // Controlled component – no toggle button

    return (
      <div className="fixed bottom-4 left-4 z-50 flex flex-col items-start md:items-start">
        <motion.button
          onClick={toggleAIAssistant}
          className={cn(
            'p-3 rounded-full shadow-lg duration-300',
            'bg-linear-to-br from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800',
            'text-white',
            'flex items-center justify-center',
            'relative',
            'focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2',
            'transform hover:scale-105 active:scale-95',
            'w-14 h-14',
            'overflow-hidden'
          )}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Aurora"
        >
          <AnimatePresence mode="wait">
            {messages.length > 0 ? (
              <motion.div
                key="message"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="absolute"
              >
                <HugeIcon name="Chat" size={24} className="h-6 w-6" />
              </motion.div>
            ) : (
              <motion.div
                key="sparkles"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.2 }}
                className="absolute"
              >
                <HugeIcon name="Sparkles" size={24} className="h-6 w-6" />
              </motion.div>
            )}
          </AnimatePresence>
          {messages.length > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-destructive text-white text-xs flex items-center justify-center font-medium"
            >
              {Math.min(messages.length, 9)}
              {messages.length > 9 ? '+' : ''}
            </motion.span>
          )}
        </motion.button>
      </div>
    );
  };

  const lastAssistantMessageIndex = messages.findLastIndex(message => message.role === 'assistant');

  return (
    <>
      {onClose === undefined && renderToggleButton()}

      {/* Aurora Panel */}
      <AnimatePresence>
        {isOpen && (
          <div
            style={{
              width: window.innerWidth < 768
                ? '100vw'
                : isAISidebarMode ? '420px' : `${panelSize.width}px`,
              height: window.innerWidth < 768
                ? '100vh'
                : isAISidebarMode ? '100vh' : `${panelSize.height}px`,
              maxHeight: isCentered ? 'min(calc(100vh - 48px), 760px)' : undefined,
              maxWidth: isCentered ? 'min(calc(100vw - 48px), 640px)' : undefined,
            }}
            className={cn(
              'fixed z-50 pointer-events-none drop-shadow-[0_20px_40px_rgba(0,0,0,0.2)] dark:drop-shadow-[0_20px_40px_rgba(0,0,0,0.5)]',
              // Mobile (full-screen)
              'inset-0 rounded-none',
              // Desktop
              isCentered
                ? 'md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:right-auto md:bottom-auto md:rounded-[36px]'
                : isAISidebarMode
                ? 'md:right-0 md:top-0 md:bottom-0 md:rounded-none md:left-auto'
                : 'md:right-6 md:bottom-6 md:rounded-[36px] md:left-auto md:top-auto',
            )}
          >
            <motion.div
              initial={{
                clipPath: isCentered
                  ? 'inset(0% 0% 0% 0% round 36px)'
                  : isAISidebarMode
                  ? 'inset(0% 0% 0% 100% round 0px)'
                  : 'inset(100% 0% 0% 100% round 36px)',
                filter: isCentered ? 'blur(0px)' : 'blur(12px)',
                opacity: isCentered ? 0 : 1,
                scale: isCentered ? 0.94 : 1,
              }}
              animate={{
                clipPath: isAISidebarMode
                  ? 'inset(0% 0% 0% 0% round 0px)'
                  : 'inset(0% 0% 0% 0% round 36px)',
                filter: 'blur(0px)',
                opacity: 1,
                scale: 1,
              }}
              exit={{
                clipPath: isCentered
                  ? 'inset(0% 0% 0% 0% round 36px)'
                  : isAISidebarMode
                  ? 'inset(0% 0% 0% 100% round 0px)'
                  : 'inset(100% 0% 0% 100% round 36px)',
                filter: isCentered ? 'blur(0px)' : 'blur(12px)',
                opacity: isCentered ? 0 : 1,
                scale: isCentered ? 0.94 : 1,
              }}
              transition={{
                duration: isCentered ? 0.25 : 0.5,
                ease: [0.16, 1, 0.3, 1],
              }}
              data-ai-chat="true"
              className={cn(
                'pointer-events-auto w-full h-full flex flex-col overflow-hidden bg-[#f8fbfd] dark:bg-[#0a0a0a] border border-sky-100 dark:border-white/5',
                // Mobile (full-screen)
                'rounded-none',
                // Desktop
                isAISidebarMode
                  ? 'md:rounded-none md:border-r-0 md:border-t-0 md:border-b-0'
                  : 'md:rounded-[36px]',
              )}
            >
            {/* Resize handles - only on desktop, not in sidebar mode or centered mode */}
            {!isAISidebarMode && !isCentered && (
              <div className="hidden md:block">
                {/* Top edge */}
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'top')}
                  className="absolute top-0 left-0 right-0 h-1 cursor-ns-resize hover:bg-primary/20 transition-colors"
                />
                {/* Bottom edge */}
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'bottom')}
                  className="absolute bottom-0 left-0 right-0 h-1 cursor-ns-resize hover:bg-primary/20 transition-colors"
                />
                {/* Left edge */}
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'left')}
                  className="absolute top-0 bottom-0 left-0 w-1 cursor-ew-resize hover:bg-primary/20 transition-colors"
                />
                {/* Right edge */}
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'right')}
                  className="absolute top-0 bottom-0 right-0 w-1 cursor-ew-resize hover:bg-primary/20 transition-colors"
                />
                {/* Corner handles */}
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'top-left')}
                  className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize hover:bg-primary/30 transition-colors"
                />
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'top-right')}
                  className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize hover:bg-primary/30 transition-colors"
                />
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'bottom-left')}
                  className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize hover:bg-primary/30 transition-colors"
                />
                <div
                  onMouseDown={(e) => handleMouseDown(e, 'bottom-right')}
                  className="absolute bottom-0 right-0 w-3 h-3 cursor-nwse-resize hover:bg-primary/30 transition-colors"
                />
              </div>
            )}
            {/* Floating Top Controls */}
            <motion.div
              initial={{ y: 0, opacity: 1 }}
              animate={{
                y: showHeader ? 0 : -100,
                opacity: showHeader ? 1 : 0
              }}
              transition={{ duration: 0.3, ease: 'easeInOut' }}
              className="absolute top-0 inset-x-0 z-50 pointer-events-none p-4 flex justify-between items-start"
            >
              {/* Floating Usage Badge */}
              <div className="pointer-events-auto flex items-center gap-2">
                <motion.button
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setSelectedModel(selectedModel === 'quick' ? 'tutor' : 'quick')}
                  className="h-9 px-3 flex items-center justify-center rounded-xl border border-sky-100/50 bg-white/50 text-[13px] font-medium text-sky-400 hover:text-sky-900 dark:text-sky-500 dark:hover:text-white shadow-sm backdrop-blur-md dark:border-white/5 dark:bg-gray-900/50 transition-colors select-none"
                  title="Click to toggle between Quick and Deep mode"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={selectedModel}
                      initial={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: 6, filter: 'blur(2px)' }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                      className="inline-block"
                    >
                      {selectedModel === 'quick' ? 'Quick' : 'Deep'}
                    </motion.span>
                  </AnimatePresence>
                </motion.button>
                <AIQuotaPopover
                  summary={quotaSummary}
                  loading={quotaLoading}
                  selectedAction={selectedModel}
                />
              </div>

              {/* Floating Action Capsule */}
              <div className="pointer-events-auto flex items-center h-9 p-0.5 rounded-xl bg-white/50 dark:bg-gray-900/50 border border-sky-100/50 dark:border-white/5 shadow-sm backdrop-blur-md">
                {messages.length > 0 && (
                  <>
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={clearConversation}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-sky-400 hover:text-sky-900 dark:text-sky-500 dark:hover:text-white hover:bg-sky-50 dark:hover:bg-gray-800"
                      title="New Chat"
                    >
                      <HugeIcon name="PlusSign" size={18} />
                    </motion.button>

                    <div className="w-[1px] h-4 bg-sky-100 dark:bg-gray-800 mx-0.5" />
                  </>
                )}

                {/* Sidebar toggle — desktop only (hidden in centered mode) */}
                {!isCentered && (
                  <>
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setAISidebarMode(!isAISidebarMode)}
                      className="hidden md:flex h-8 w-8 items-center justify-center rounded-lg text-sky-400 hover:text-sky-900 dark:text-sky-500 dark:hover:text-white hover:bg-sky-50 dark:hover:bg-gray-800"
                      title={isAISidebarMode ? 'Floating panel' : 'Sidebar mode'}
                    >
                      <PanelRight className="w-4 h-4" />
                    </motion.button>

                    <div className="hidden md:block w-[1px] h-4 bg-sky-100 dark:bg-gray-800 mx-0.5" />
                  </>
                )}

                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={onClose || (() => setInternalIsOpen(false))}
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-sky-400 hover:text-sky-900 dark:text-sky-500 dark:hover:text-white hover:bg-sky-50 dark:hover:bg-gray-800 font-medium"
                >
                  <HugeIcon name="Cancel01" size={18} />
                </motion.button>
              </div>
            </motion.div>

            {/* Messages */}
            <div
              ref={messageScrollRef}
              onScroll={handleScroll}
              className="flex-1 min-h-0 overflow-y-auto p-4 pt-20 pb-24 space-y-4 scrollbar-thin scrollbar-thumb-sky-200 dark:scrollbar-thumb-gray-700 scrollbar-track-transparent scroll-smooth relative"
            >
              <AnimatePresence>


                {messages.length === 0 ? (
                  <motion.div
                    key="landing"
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="h-full flex flex-col items-center justify-center text-center p-8 absolute inset-0"
                  >
                    <AuroraAvatar layoutId="aurora-avatar" className="mb-2 size-32 pointer-events-none" />

                    <motion.div
                      key="landing-text"
                      initial="hidden"
                      animate="visible"
                      variants={handwritingSentenceVariants}
                      className="relative -top-4 max-w-[450px] px-4"
                    >
                      <h2 className="block text-3xl font-medium font-cursive text-center text-sky-900 dark:text-sky-200 leading-snug">
                        {`Hey, ${full_name?.trim().split(/\s+/)[0] || user?.user_metadata?.full_name?.trim().split(/\s+/)[0] || user?.user_metadata?.name?.trim().split(/\s+/)[0] || 'there'}!`.split('').map((char, index) => (
                          <motion.span
                            key={`${char}-${index}`}
                            variants={handwritingCharVariants}
                            style={{ display: 'inline-block', whiteSpace: 'pre' }}
                          >
                            {char}
                          </motion.span>
                        ))}
                      </h2>
                    </motion.div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="chat"
                    initial={sendTransfer ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-4"
                  >
                    {messages.map((msg, idx) => testReview?.messageId === msg.id && isTransientTestReview(msg) ? (
                      <div key={msg.id} className="space-y-2 rounded-2xl border border-border p-4 text-sm">
                        <p>Review proposed test date</p>
                        <p className="break-words">
                          <bdi>{testReview.review.title}</bdi> · <bdi>{testReview.review.className}</bdi>
                        </p>
                        <p>Current date <time dateTime={testReview.review.currentDate}>{testReview.review.currentDate}</time></p>
                        <p>Proposed date <time dateTime={testReview.review.newDate}>{testReview.review.newDate}</time></p>
                        <div className="flex gap-2">
                          <button type="button" className="rounded-md border px-3 py-1 disabled:opacity-50"
                            disabled={testReview.saving} onClick={() => void confirmTestReview(testReview.review)}>
                            {testReview.saving ? 'Saving…' : 'Confirm'}
                          </button>
                          <button type="button" className="rounded-md border px-3 py-1 disabled:opacity-50"
                            disabled={testReview.saving} onClick={() => {
                              const active = activeTestReview.current;
                              if (active && active.review === testReview.review && !active.saving) {
                                discardTestReview('Test reschedule cancelled.');
                              }
                            }}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <MessageItem
                        key={`${msg.id}-${idx}`}
                        msg={msg}
                        idx={idx}
                        isLastAssistantMessage={lastAssistantMessageIndex === idx}
                        isAwaitingInput={lastAssistantMessageIndex === idx && !!activeClarificationQuestion}
                        expandedThoughts={expandedThoughts}
                        setExpandedThoughts={setExpandedThoughts}
                        expandedToolDetails={expandedToolDetails}
                        setExpandedToolDetails={setExpandedToolDetails}
                        expandedUserMessages={expandedUserMessages}
                        setExpandedUserMessages={setExpandedUserMessages}
                        handleInteractiveButtonClick={handleInteractiveButtonClick}
                        onRetry={handleRetryMessage}
                        isSending={sendTransfer?.messageId === msg.id}
                      />
                    ))}
                    <div ref={messagesEndRef} className="h-4" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <MessageSendMotion
              transfer={sendTransfer}
              scrollRef={messageScrollRef}
              onComplete={finishSendTransfer}
            />

            {/* Input */}
            <div className="absolute bottom-0 inset-x-0 z-50 pointer-events-none p-4 bg-gradient-to-t from-[#f8fbfd] via-[#f8fbfd]/80 to-transparent dark:from-[#0a0a0a] dark:via-[#0a0a0a]/80 dark:to-transparent pt-10 flex flex-col justify-end gap-2">
              {/* Context Chips */}
              <AnimatePresence>
                {isInputFocused && !input.trim() && !sendTransfer && !isAILoading && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: 8, height: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-auto z-10 w-full overflow-x-auto scrollbar-none px-0.5"
                  >
                    <ContextChips 
                      onChipClick={(prompt) => {
                        setInput(prompt);
                        inputRef.current?.focus();
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <ChatInput 
                input={input}
                setInput={setInput}
                handleSubmit={handleSubmit}
                handleKeyDown={handleKeyDown}
                inputRef={inputRef}
                hasWiped={hasWiped}
                setHasWiped={setHasWiped}
                isAILoading={isAILoading}
                isSendingMessage={sendTransfer !== null}
                handleStopResponse={handleStopResponse}
                selectedModel={selectedModel}
                quickLimit={quickLimit}
                quickMessageCounter={quickMessageCounter}
                deepLimit={deepLimit}
                deeperMessageCounter={deeperMessageCounter}
                combinedLimitReached={combinedLimitReached}
                setIsInputFocused={setIsInputFocused}
                setChipRotation={setChipRotation}
                activeQuestion={activeClarificationQuestion}
                onSelectQuestionOption={(selectedOption) => {
                  setActiveClarificationQuestion(null);
                  triggerAIResponse(selectedOption);
                }}
                onDismissQuestion={() => setActiveClarificationQuestion(null)}
                onVoiceSubmit={(text) => submitMessageText(text, false)}
              />
            </div>
          </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts(prev => prev.filter(t => t.id !== id))} />
    </>
  );
}
