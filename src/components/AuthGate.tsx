import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  Lock,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { AuthStatus, PublicUser } from '../types';
import { BrandMark } from './BrandMark';

interface AuthGateProps {
  authStatus: AuthStatus;
  geminiConfigured: boolean;
  onAuthenticated: (user: PublicUser) => void;
  onRefreshStatus: () => Promise<void>;
}

export function AuthGate({
  authStatus,
  geminiConfigured,
  onAuthenticated,
  onRefreshStatus,
}: AuthGateProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showBootstrapSecret, setShowBootstrapSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBootstrap = authStatus.needsBootstrap;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (isBootstrap) {
        const result = await api.bootstrapAdmin({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          bootstrapSecret: authStatus.bootstrapSecretRequired ? bootstrapSecret.trim() : undefined,
        });
        setAuthToken(result.token);
        onAuthenticated(result.user);
      } else {
        const result = await api.login({
          email: email.trim(),
          password,
        });
        setAuthToken(result.token);
        onAuthenticated(result.user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      if (
        isBootstrap ||
        msg.toLowerCase().includes('already exists') ||
        msg.toLowerCase().includes('incomplete')
      ) {
        await onRefreshStatus();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center px-4 py-8 sm:px-6 lg:px-10">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Context Column (desktop & tablet editorial framing) */}
        <div className="lg:col-span-6 space-y-8">
          <div className="flex items-center gap-3.5">
            <BrandMark size={46} />
            <div>
              <p className="text-lg font-semibold tracking-tight text-white">Fire Counsel</p>
              <p className="text-xs tracking-[0.16em] text-zinc-400 uppercase">
                Document Intelligence Engine
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-tight">
              Clause-level contract intelligence and grounded counsel review.
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-xl">
              Ingest agreements, policies, and regulatory filings into a private vault. Extract
              risk findings, renewal traps, and party obligations with traceable citations.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4 pt-2 border-t border-white/[0.08]">
            <div className="flex items-start gap-3 pt-2">
              <FileSearch className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-zinc-100">Structured Risk Extraction</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Automated severity grading, missing safeguards, and redline mitigations.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 pt-2">
              <Scale className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-zinc-100">Grounded Counsel Q&amp;A</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Multi-turn clause interrogation anchored strictly to uploaded document text.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 pt-2">
              <Lock className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-zinc-100">Server-Verified Access</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Encrypted password storage, role controls, and an immutable audit trail.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Auth Glass Card */}
        <div className="lg:col-span-6 w-full">
          <div className="glass-panel rounded-2xl p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-500/12 border border-orange-500/25 flex items-center justify-center text-orange-400 shrink-0">
                  {isBootstrap ? <ShieldCheck className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
                </div>
                <div>
                  <p className="text-xs font-medium tracking-wider uppercase text-zinc-400">
                    {isBootstrap ? 'One-Time Engine Setup' : 'Workspace Sign In'}
                  </p>
                  <h2 className="text-xl font-semibold text-white">
                    {isBootstrap ? 'Create the first administrator' : 'Sign in to Fire Counsel'}
                  </h2>
                </div>
              </div>
            </div>

            <p className="text-sm text-zinc-400 mt-4 leading-relaxed">
              {isBootstrap
                ? authStatus.bootstrapSecretRequired
                  ? 'This setup locks after the first account. Enter your administrator details and the operator bootstrap secret.'
                  : 'This setup locks automatically after the first administrator account is claimed.'
                : 'Enter your workspace credentials to access the document vault and analysis engine.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {isBootstrap && (
                <div>
                  <label htmlFor="auth-full-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Full name
                  </label>
                  <input
                    id="auth-full-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Jordan Mercer"
                    className="w-full h-11 px-3.5 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/20 transition"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="counsel@company.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/20 transition"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isBootstrap ? 8 : 1}
                    autoComplete={isBootstrap ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isBootstrap ? 'Minimum 8 characters' : 'Enter your password'}
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/20 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-zinc-200 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isBootstrap && authStatus.bootstrapSecretRequired && (
                <div>
                  <label htmlFor="auth-bootstrap-secret" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    One-time bootstrap secret
                  </label>
                  <div className="relative">
                    <input
                      id="auth-bootstrap-secret"
                      type={showBootstrapSecret ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={bootstrapSecret}
                      onChange={(e) => setBootstrapSecret(e.target.value)}
                      placeholder="Configured in Settings > Secrets"
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 focus:ring-2 focus:ring-orange-500/20 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBootstrapSecret((prev) => !prev)}
                      aria-label={showBootstrapSecret ? 'Hide bootstrap secret' : 'Show bootstrap secret'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-zinc-200 transition"
                    >
                      {showBootstrapSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-3 text-xs sm:text-sm text-red-200"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 disabled:cursor-not-allowed text-sm font-semibold text-white flex items-center justify-center gap-2 transition shadow-lg shadow-orange-950/40 whitespace-nowrap"
              >
                {isBootstrap ? <ShieldCheck className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
                <span>
                  {submitting
                    ? isBootstrap
                      ? 'Creating administrator...'
                      : 'Signing in...'
                    : isBootstrap
                      ? 'Create administrator'
                      : 'Sign in'}
                </span>
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span>{geminiConfigured ? 'Analysis engine ready' : 'Analysis key pending in Secrets'}</span>
              <span>Credentials verified on server</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
