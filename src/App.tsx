import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FileText,
  LogOut,
  Menu,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { AuditTrail } from './components/AuditTrail';
import { AuthGate } from './components/AuthGate';
import { BrandMark } from './components/BrandMark';
import { DocumentWorkspace } from './components/DocumentWorkspace';
import { TeamManager } from './components/TeamManager';
import { api, setAuthToken } from './lib/api';
import type { AuthStatus, PublicUser } from './types';

type ActiveView = 'vault' | 'team' | 'audit';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('vault');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  const loadBootstrapState = useCallback(async () => {
    setBootError(null);
    try {
      const [status, health] = await Promise.all([api.authStatus(), api.health()]);
      setAuthStatus(status);
      setGeminiConfigured(health.geminiConfigured);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach Fire Counsel server.');
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrapState();
  }, [loadBootstrapState]);

  useEffect(() => {
    if (user) return;
    const onFocus = () => {
      void loadBootstrapState();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user, loadBootstrapState]);

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setActiveView('vault');
    setMobileNavOpen(false);
    void loadBootstrapState();
  }

  if (booting) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="glass-panel rounded-2xl px-6 py-5 flex items-center gap-3.5">
          <BrandMark size={34} />
          <div>
            <p className="text-sm font-semibold text-white">Fire Counsel</p>
            <p className="text-xs text-zinc-400">Connecting to engine...</p>
          </div>
        </div>
      </div>
    );
  }

  if (bootError || !authStatus) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="glass-panel rounded-2xl max-w-md w-full p-6 space-y-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
            <h1 className="text-base font-semibold text-white">Engine Connection Unavailable</h1>
          </div>
          <p className="text-sm text-zinc-300">
            {bootError || 'Could not retrieve server status. Please retry.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setBooting(true);
              void loadBootstrapState();
            }}
            className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white transition"
          >
            Retry connection
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        authStatus={authStatus}
        geminiConfigured={geminiConfigured}
        onAuthenticated={(signedInUser) => {
          setUser(signedInUser);
          void loadBootstrapState();
        }}
        onRefreshStatus={loadBootstrapState}
      />
    );
  }

  const sectionLabel =
    activeView === 'vault'
      ? 'Document Vault'
      : activeView === 'team'
        ? user.role === 'admin'
          ? 'Team & Access'
          : 'Account Security'
        : 'Audit Trail';

  const navItems: Array<{ id: ActiveView; label: string; icon: typeof FileText }> = [
    { id: 'vault', label: 'Document Vault', icon: FileText },
    {
      id: 'team',
      label: user.role === 'admin' ? 'Team & Access' : 'Account Security',
      icon: Users,
    },
    { id: 'audit', label: 'Audit Trail', icon: Activity },
  ];

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-white/[0.08] bg-black/40 backdrop-blur-xl p-5 justify-between">
        <div className="space-y-7">
          <div className="flex items-center gap-3 px-1">
            <BrandMark size={36} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">Fire Counsel</p>
              <p className="text-[11px] text-zinc-400 truncate">Document Intelligence</p>
            </div>
          </div>

          <nav aria-label="Workspace navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.09] text-white border border-white/[0.1]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-orange-400' : 'text-zinc-500'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-5 border-t border-white/[0.08] space-y-3">
          <div className="px-1">
            <p className="text-xs font-medium text-white truncate">{user.fullName}</p>
            <p className="text-[11px] text-zinc-400 truncate">
              {user.role.charAt(0).toUpperCase() + user.role.slice(1)} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full h-10 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-2 transition whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 text-zinc-400" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-[#090B0F] border-r border-white/[0.1] p-5 flex flex-col justify-between z-10">
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <BrandMark size={32} />
                  <span className="text-sm font-semibold text-white">Fire Counsel</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="h-10 w-10 rounded-lg bg-white/[0.05] text-zinc-300 inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveView(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full h-11 px-3 rounded-xl flex items-center gap-2.5 text-sm font-medium transition ${
                        active
                          ? 'bg-white/[0.1] text-white border border-white/[0.1]'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-orange-400' : 'text-zinc-500'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <div>
                <p className="text-xs font-medium text-white truncate">{user.fullName}</p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {user.role.charAt(0).toUpperCase() + user.role.slice(1)} · {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-11 px-3 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-white/[0.08] bg-black/30 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-10 w-10 rounded-xl bg-white/[0.05] border border-white/[0.08] text-zinc-300 inline-flex items-center justify-center shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-zinc-400 hidden sm:inline">Fire Counsel</span>
              <span className="text-zinc-600 hidden sm:inline">/</span>
              <span className="font-semibold text-white truncate">{sectionLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveView('vault');
                setUploadModalOpen(true);
              }}
              className="h-9 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Upload document</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {!geminiConfigured && (
            <div className="glass-surface rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200 border-amber-500/30">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Gemini API key is not set. Add <code className="font-mono">GEMINI_API_KEY</code> in{' '}
                <strong>Settings &gt; Secrets</strong> to enable automated document analysis and counsel Q&amp;A.
              </span>
            </div>
          )}

          {activeView === 'vault' && (
            <DocumentWorkspace
              currentUser={user}
              uploadModalOpen={uploadModalOpen}
              onCloseUploadModal={() => setUploadModalOpen(false)}
              onOpenUploadModal={() => setUploadModalOpen(true)}
            />
          )}

          {activeView === 'team' && <TeamManager currentUser={user} />}

          {activeView === 'audit' && <AuditTrail />}
        </main>
      </div>
    </div>
  );
}
