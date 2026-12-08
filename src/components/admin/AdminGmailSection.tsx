import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Inbox,
  LogOut,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  clearGmailAccessToken,
  getGmailAccessToken,
  initGoogleWorkspaceAuth,
  signInWithGoogleGmail,
  signOutGoogleGmail,
} from '../../utils/googleWorkspaceAuth';
import {
  isValidEmailRecipient,
  listGmailMessages,
  markGmailMessageAsRead,
  sendGmailMessage,
  trashGmailMessage,
  type GmailMessageSummary,
} from '../../utils/gmailClient';

interface AdminGmailSectionProps {
  onFeedback: (type: 'success' | 'error', text: string) => void;
}

type MailFolder = 'INBOX' | 'SENT' | 'ALL';

const EMAIL_TEMPLATES = [
  {
    id: 'merchant_welcome',
    label: 'ترحيب بمتجر جديد',
    subject: 'مرحباً بكم في شوملي مول - تم تفعيل حساب المتجر',
    body: 'السلام عليكم ورحمة الله وبركاته،\n\nيسعدنا إبلاغكم بقبول وتفعيل متجركم في تطبيق شوملي مول. يمكنكم الآن تسجيل الدخول وإضافة منتجاتكم واستقبال الطلبات مباشرةً.\n\nمع تحيات إدارة شوملي مول',
  },
  {
    id: 'settlement_notice',
    label: 'إشعار تصفية مالية',
    subject: 'إشعار تصفية الحساب - شوملي مول',
    body: 'السلام عليكم،\n\nنود إعلامكم بإتمام مراجعة وتصفية حسابكم في شوملي مول. في حال وجود أي استفسار يرجى الرد على هذه الرسالة.\n\nمع تحيات قسم المحاسبة - شوملي مول',
  },
];

export function AdminGmailSection({ onFeedback }: AdminGmailSectionProps) {
  const [needsAuth, setNeedsAuth] = useState(() => !getGmailAccessToken());
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getGmailAccessToken());
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [folder, setFolder] = useState<MailFolder>('INBOX');
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Compose state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeError, setComposeError] = useState('');

  // Mandatory explicit confirmation dialogs for mutating / destructive Gmail actions
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [confirmTrashMessage, setConfirmTrashMessage] = useState<GmailMessageSummary | null>(null);
  const [isTrashing, setIsTrashing] = useState(false);

  useEffect(() => {
    const unsubscribe = initGoogleWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
        setAuthError('');
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, []);

  const fetchMessages = useCallback(
    async (tokenOverride?: string, folderOverride?: MailFolder, queryOverride?: string) => {
      const token = tokenOverride ?? accessToken;
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingMessages(true);
      setLoadError('');
      const res = await listGmailMessages(token, {
        labelId: folderOverride ?? folder,
        query: queryOverride ?? searchQuery,
        maxResults: 15,
      });
      setIsLoadingMessages(false);

      if (res.authExpired) {
        clearGmailAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
        setAuthError(res.error ?? 'انتهت جلسة Gmail، يرجى تسجيل الدخول مجدداً.');
        return;
      }
      if (!res.ok) {
        setLoadError(res.error ?? 'تعذر تحميل رسائل Gmail.');
        return;
      }

      const list = res.data ?? [];
      setMessages(list);
      setSelectedMessageId((prev) =>
        prev && list.some((m) => m.id === prev) ? prev : (list[0]?.id ?? null)
      );
    },
    [accessToken, folder, searchQuery]
  );

  useEffect(() => {
    if (!needsAuth && accessToken) {
      void fetchMessages(accessToken, folder);
    }
  }, [needsAuth, accessToken, folder, fetchMessages]);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setAuthError('');
    try {
      const result = await signInWithGoogleGmail();
      setGoogleUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      onFeedback('success', `تم ربط بريد Gmail بنجاح (${result.user.email ?? 'حساب Google'})`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google. يرجى المحاولة مجدداً.';
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOutGmail = async () => {
    await signOutGoogleGmail();
    setGoogleUser(null);
    setAccessToken(null);
    setMessages([]);
    setSelectedMessageId(null);
    setNeedsAuth(true);
    onFeedback('success', 'تم تسجيل الخروج من حساب Gmail بنجاح');
  };

  const handleSelectMessage = async (msg: GmailMessageSummary) => {
    setSelectedMessageId(msg.id);
    if (msg.isUnread && accessToken) {
      const res = await markGmailMessageAsRead(accessToken, msg.id);
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? { ...m, isUnread: false, labelIds: m.labelIds.filter((l) => l !== 'UNREAD') }
              : m
          )
        );
      }
    }
  };

  const handlePrepareSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    setComposeError('');
    if (!isValidEmailRecipient(composeTo)) {
      setComposeError('يرجى إدخال عنوان بريد إلكتروني صحيح للمستلم.');
      return;
    }
    if (!composeSubject.trim()) {
      setComposeError('يرجى كتابة موضوع الرسالة.');
      return;
    }
    if (!composeBody.trim()) {
      setComposeError('يرجى كتابة نص الرسالة قبل الإرسال.');
      return;
    }
    setConfirmSendOpen(true);
  };

  const handleConfirmSendEmail = async () => {
    if (!accessToken || isSending) return;
    setIsSending(true);
    const res = await sendGmailMessage(accessToken, {
      to: composeTo.trim(),
      subject: composeSubject.trim(),
      body: composeBody.trim(),
    });
    setIsSending(false);
    setConfirmSendOpen(false);

    if (res.authExpired) {
      clearGmailAccessToken();
      setAccessToken(null);
      setNeedsAuth(true);
      setAuthError(res.error ?? 'انتهت جلسة Gmail، يرجى تسجيل الدخول مجدداً.');
      return;
    }
    if (!res.ok) {
      setComposeError(res.error ?? 'تعذر إرسال الرسالة عبر Gmail.');
      return;
    }

    onFeedback('success', `تم إرسال الرسالة عبر Gmail إلى ${composeTo.trim()} بنجاح`);
    setComposeTo('');
    setComposeSubject('');
    setComposeBody('');
    setComposeError('');
    setIsComposeOpen(false);
    void fetchMessages();
  };

  const handleConfirmTrashMessage = async () => {
    if (!confirmTrashMessage || !accessToken || isTrashing) return;
    setIsTrashing(true);
    const target = confirmTrashMessage;
    const res = await trashGmailMessage(accessToken, target.id);
    setIsTrashing(false);
    setConfirmTrashMessage(null);

    if (res.authExpired) {
      clearGmailAccessToken();
      setAccessToken(null);
      setNeedsAuth(true);
      setAuthError(res.error ?? 'انتهت جلسة Gmail، يرجى تسجيل الدخول مجدداً.');
      return;
    }
    if (!res.ok) {
      onFeedback('error', res.error ?? 'تعذر نقل الرسالة إلى المهملات.');
      return;
    }

    setMessages((prev) => {
      const next = prev.filter((m) => m.id !== target.id);
      if (selectedMessageId === target.id) {
        setSelectedMessageId(next[0]?.id ?? null);
      }
      return next;
    });
    onFeedback('success', 'تم نقل الرسالة إلى المهملات في Gmail بنجاح');
  };

  const selectedMessage = messages.find((m) => m.id === selectedMessageId) ?? null;

  if (needsAuth || !accessToken) {
    return (
      <section
        aria-labelledby="admin-gmail-auth-heading"
        data-testid="admin-section-gmail"
        className="rounded-2xl bg-[#121722] border border-slate-800 p-6 sm:p-10 text-center max-w-2xl mx-auto space-y-5"
      >
        <div className="w-14 h-14 rounded-2xl bg-[#D4A243]/15 border border-[#D4A243]/40 text-[#F5D076] flex items-center justify-center mx-auto">
          <Mail className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h2 id="admin-gmail-auth-heading" className="text-lg sm:text-xl font-extrabold text-white">
            ربط البريد الإلكتروني الرسمي (Gmail)
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-lg mx-auto">
            سجّل دخولك بحساب Google الخاص بإدارة شوملي مول لقراءة رسائل التجار والمناديب والزبائن، والبحث في البريد، وإرسال الرسائل الرسمية مباشرةً من لوحة التحكم.
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            data-testid="gmail-auth-error"
            className="rounded-xl bg-red-950/60 border border-red-700/60 px-4 py-3 text-xs font-bold text-red-200 text-right"
          >
            {authError}
          </div>
        )}

        <div className="pt-2 flex justify-center">
          <button
            type="button"
            dir="ltr"
            data-testid="gmail-google-signin-btn"
            onClick={handleGoogleSignIn}
            disabled={isSigningIn}
            className="gsi-material-button inline-flex items-center justify-center gap-3 h-11 px-5 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 text-[#1F1F1F] border border-[#747775]/40 shadow-sm text-sm font-semibold transition-all cursor-pointer"
          >
            <span className="w-5 h-5 shrink-0 block">
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 block"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
            </span>
            <span>{isSigningIn ? 'جارٍ تسجيل الدخول...' : 'Sign in with Google'}</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          تُحفظ جلسة الوصول لـ Gmail في الذاكرة المؤقتة فقط وتُمسح تلقائياً عند تسجيل الخروج.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="admin-gmail-heading"
      data-testid="admin-section-gmail"
      className="space-y-4"
    >
      {/* Top Toolbar */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="admin-gmail-heading" className="text-base sm:text-lg font-extrabold text-white">
            البريد الإلكتروني (Gmail)
          </h2>
          {googleUser?.email && (
            <p className="text-xs text-slate-400 font-mono-num truncate mt-0.5">
              {googleUser.email}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="gmail-open-compose-btn"
            onClick={() => {
              setComposeError('');
              setIsComposeOpen(true);
            }}
            className="h-9 px-3.5 rounded-xl bg-[#D4A243] hover:brightness-105 text-black text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <PenSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>رسالة جديدة</span>
          </button>

          <button
            type="button"
            data-testid="gmail-refresh-btn"
            onClick={() => void fetchMessages()}
            disabled={isLoadingMessages}
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#F5D076] ${isLoadingMessages ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            data-testid="gmail-signout-btn"
            onClick={() => void handleSignOutGmail()}
            className="h-9 px-3 rounded-xl bg-red-950/60 border border-red-800/60 hover:bg-red-900/70 text-red-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
            <span>فصل Gmail</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl bg-[#121722] border border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'INBOX', label: 'الوارد' },
              { id: 'SENT', label: 'المرسل' },
              { id: 'ALL', label: 'الكل' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFolder(tab.id)}
              className={`h-9 px-3.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                folder === tab.id
                  ? 'bg-[#D4A243] text-black'
                  : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchMessages(accessToken, folder, searchQuery);
          }}
          className="relative flex-1 sm:max-w-sm flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث في رسائل Gmail..."
              className="w-full h-9 pr-9 pl-3 rounded-xl bg-[#0B0F17] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:border-[#D4A243] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            بحث
          </button>
        </form>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl bg-red-950/60 border border-red-700/60 px-4 py-3 text-xs font-bold text-red-200"
        >
          {loadError}
        </div>
      )}

      {/* Split Mail List + Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl bg-[#121722] border border-slate-800 overflow-hidden">
          {isLoadingMessages ? (
            <div className="p-8 text-center text-xs text-slate-400 font-bold">
              جارٍ تحميل الرسائل من Gmail...
            </div>
          ) : messages.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Inbox className="w-8 h-8 text-slate-600 mx-auto" aria-hidden="true" />
              <p className="text-xs font-bold text-slate-400">لا توجد رسائل مطابقة حالياً</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[560px] overflow-y-auto">
              {messages.map((msg) => {
                const isSelected = msg.id === selectedMessageId;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => void handleSelectMessage(msg)}
                    className={`w-full text-right p-3.5 transition-colors cursor-pointer block ${
                      isSelected
                        ? 'bg-[#D4A243]/15 border-r-2 border-[#D4A243]'
                        : 'hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          msg.isUnread ? 'font-extrabold text-white' : 'font-bold text-slate-300'
                        }`}
                      >
                        {msg.from}
                      </span>
                      {msg.isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#D4A243] shrink-0" />
                      )}
                    </div>
                    <p
                      className={`text-xs mt-1 truncate ${
                        msg.isUnread ? 'font-extrabold text-[#F5D076]' : 'font-semibold text-slate-200'
                      }`}
                    >
                      {msg.subject}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {msg.snippet}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-[#121722] border border-slate-800 p-4 sm:p-5 min-h-[320px] flex flex-col">
          {!selectedMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 text-slate-500">
              <MailOpen className="w-9 h-9 text-slate-700" aria-hidden="true" />
              <p className="text-xs font-bold">اختر رسالة من القائمة لقراءتها</p>
            </div>
          ) : (
            <div className="space-y-4 flex-1 flex flex-col">
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-800">
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm sm:text-base font-extrabold text-white break-words">
                    {selectedMessage.subject}
                  </h3>
                  <p className="text-xs text-slate-300 break-all">
                    <span className="text-slate-500">من: </span>
                    {selectedMessage.from}
                  </p>
                  {selectedMessage.date && (
                    <p className="text-[11px] text-slate-500 font-mono-num">
                      {selectedMessage.date}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const emailMatch = selectedMessage.from.match(/<([^>]+)>/);
                      const replyTo = emailMatch ? emailMatch[1] : selectedMessage.from;
                      setComposeTo(replyTo.trim());
                      setComposeSubject(
                        selectedMessage.subject.startsWith('Re:')
                          ? selectedMessage.subject
                          : `Re: ${selectedMessage.subject}`
                      );
                      setComposeBody('');
                      setComposeError('');
                      setIsComposeOpen(true);
                    }}
                    className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    رد
                  </button>
                  <button
                    type="button"
                    data-testid="gmail-trash-message-btn"
                    onClick={() => setConfirmTrashMessage(selectedMessage)}
                    aria-label="نقل الرسالة إلى المهملات"
                    className="h-8 px-2.5 rounded-lg bg-red-950/60 border border-red-800/60 hover:bg-red-900/70 text-red-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>حذف</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 whitespace-pre-wrap text-xs sm:text-sm text-slate-200 leading-relaxed break-words overflow-y-auto max-h-[420px]">
                {selectedMessage.bodyText || 'لا يوجد نص داخل هذه الرسالة.'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compose Email Modal */}
      {isComposeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-compose-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl rounded-2xl bg-[#121722] border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <h3 id="gmail-compose-title" className="text-sm sm:text-base font-extrabold text-white">
                إنشاء رسالة بريد جديدة (Gmail)
              </h3>
              <button
                type="button"
                onClick={() => setIsComposeOpen(false)}
                aria-label="إغلاق نافذة الرسالة الجديدة"
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handlePrepareSendEmail} className="p-5 space-y-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-400">قوالب سريعة:</span>
                {EMAIL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setComposeSubject(tpl.subject);
                      setComposeBody(tpl.body);
                      setComposeError('');
                    }}
                    className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="gmail-compose-to" className="block text-xs font-bold text-slate-300 mb-1">
                  إلى (البريد الإلكتروني)
                </label>
                <input
                  id="gmail-compose-to"
                  type="email"
                  dir="ltr"
                  value={composeTo}
                  onChange={(e) => {
                    setComposeTo(e.target.value);
                    setComposeError('');
                  }}
                  placeholder="partner@example.com"
                  className="w-full h-10 px-3 rounded-xl bg-[#0B0F17] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:border-[#D4A243] focus:outline-none text-left"
                />
              </div>

              <div>
                <label htmlFor="gmail-compose-subject" className="block text-xs font-bold text-slate-300 mb-1">
                  الموضوع
                </label>
                <input
                  id="gmail-compose-subject"
                  type="text"
                  value={composeSubject}
                  onChange={(e) => {
                    setComposeSubject(e.target.value);
                    setComposeError('');
                  }}
                  placeholder="مثال: تحديث حول حساب متجرك في شوملي مول"
                  className="w-full h-10 px-3 rounded-xl bg-[#0B0F17] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:border-[#D4A243] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="gmail-compose-body" className="block text-xs font-bold text-slate-300 mb-1">
                  نص الرسالة
                </label>
                <textarea
                  id="gmail-compose-body"
                  rows={5}
                  value={composeBody}
                  onChange={(e) => {
                    setComposeBody(e.target.value);
                    setComposeError('');
                  }}
                  placeholder="اكتب محتوى الرسالة هنا..."
                  className="w-full p-3 rounded-xl bg-[#0B0F17] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:border-[#D4A243] focus:outline-none resize-y"
                />
              </div>

              {composeError && (
                <p role="alert" className="text-xs font-bold text-red-300 bg-red-950/60 border border-red-800/60 rounded-xl px-3 py-2">
                  {composeError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsComposeOpen(false)}
                  className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  data-testid="gmail-prepare-send-btn"
                  className="h-10 px-5 rounded-xl bg-[#D4A243] hover:brightness-105 text-black text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>مراجعة وإرسال</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal: Send Email */}
      {confirmSendOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-send-title"
          data-testid="gmail-confirm-send-modal"
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#121722] border border-[#D4A243]/50 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#D4A243]/15 border border-[#D4A243]/40 text-[#F5D076] flex items-center justify-center shrink-0">
                <Send className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 id="gmail-confirm-send-title" className="text-sm font-extrabold text-white">
                  تأكيد إرسال البريد الإلكتروني
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  سيتم إرسال هذه الرسالة مباشرةً من حساب Gmail الخاص بك إلى المستلم التالي:
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3.5 space-y-1.5 text-xs">
              <p className="text-slate-300 break-all">
                <span className="text-slate-500">إلى: </span>
                <span className="font-mono-num text-white">{composeTo.trim()}</span>
              </p>
              <p className="text-slate-300 break-words">
                <span className="text-slate-500">الموضوع: </span>
                <span className="font-bold text-white">{composeSubject.trim()}</span>
              </p>
              <p className="text-slate-400 line-clamp-3 pt-1 border-t border-slate-800/80 whitespace-pre-wrap">
                {composeBody.trim()}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSending}
                onClick={() => setConfirmSendOpen(false)}
                className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="gmail-confirm-send-btn"
                disabled={isSending}
                onClick={() => void handleConfirmSendEmail()}
                className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
              >
                {isSending ? 'جارٍ الإرسال...' : 'تأكيد الإرسال الآن'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal: Trash Email */}
      {confirmTrashMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-trash-title"
          data-testid="gmail-confirm-trash-modal"
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#121722] border border-red-500/50 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 id="gmail-confirm-trash-title" className="text-sm font-extrabold text-white">
                  تأكيد نقل الرسالة إلى المهملات
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  هل أنت متأكد من نقل هذه الرسالة إلى سلة المهملات في حساب Gmail الخاص بك؟
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3.5 space-y-1 text-xs">
              <p className="font-bold text-white break-words">{confirmTrashMessage.subject}</p>
              <p className="text-slate-400 break-all">{confirmTrashMessage.from}</p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isTrashing}
                onClick={() => setConfirmTrashMessage(null)}
                className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="gmail-confirm-trash-btn"
                disabled={isTrashing}
                onClick={() => void handleConfirmTrashMessage()}
                className="h-10 px-5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
              >
                {isTrashing ? 'جارٍ الحذف...' : 'تأكيد النقل إلى المهملات'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
