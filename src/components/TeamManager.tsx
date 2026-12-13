import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Trash2, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import type { PublicUser, UserRole, UserStatus } from '../types';

interface TeamManagerProps {
  currentUser: PublicUser;
}

export function TeamManager({ currentUser }: TeamManagerProps) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(currentUser.role === 'admin');
  const [error, setError] = useState<string | null>(null);

  // Create user state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('counsel');
  const [creating, setCreating] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwStatus, setPwStatus] = useState<{ type: 'ok' | 'err'; message: string } | null>(null);
  const [updatingPw, setUpdatingPw] = useState(false);

  async function loadUsers() {
    if (currentUser.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.role]);

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const res = await api.createUser({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        role,
      });
      setUsers((prev) => [...prev, res.user]);
      setFullName('');
      setEmail('');
      setPassword('');
      setRole('counsel');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateUser(id: string, patch: { role?: UserRole; status?: UserStatus }) {
    setError(null);
    try {
      const res = await api.updateUser(id, patch);
      setUsers((prev) => prev.map((u) => (u.id === id ? res.user : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account.');
    }
  }

  async function handleDeleteUser(id: string) {
    setError(null);
    try {
      await api.deleteUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove account.');
    }
  }

  async function handlePasswordChange(event: FormEvent) {
    event.preventDefault();
    setPwStatus(null);
    setUpdatingPw(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwStatus({ type: 'ok', message: 'Password updated successfully.' });
    } catch (err) {
      setPwStatus({
        type: 'err',
        message: err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setUpdatingPw(false);
    }
  }

  return (
    <div className="space-y-6">
      {currentUser.role === 'admin' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Team Roster */}
          <section className="xl:col-span-8 glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">Team &amp; Access Controls</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Provision counsel and analyst accounts or adjust workspace permissions.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-zinc-400">
                {users.length} accounts
              </span>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-white/[0.03] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                      <th className="py-2.5 pr-4 font-medium">Member</th>
                      <th className="py-2.5 pr-4 font-medium">Role</th>
                      <th className="py-2.5 pr-4 font-medium">Status</th>
                      <th className="py-2.5 pr-4 font-medium">Last sign-in</th>
                      <th className="py-2.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {users.map((user) => {
                      const isSelf = user.id === currentUser.id;
                      return (
                        <tr key={user.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4">
                            <p className="font-medium text-white">{user.fullName}</p>
                            <p className="text-xs text-zinc-400 font-mono">{user.email}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              aria-label={`Role for ${user.fullName}`}
                              disabled={isSelf}
                              value={user.role}
                              onChange={(e) =>
                                void handleUpdateUser(user.id, { role: e.target.value as UserRole })
                              }
                              className="h-9 px-2.5 rounded-lg bg-black/60 border border-white/[0.1] text-xs text-zinc-200 disabled:opacity-60"
                            >
                              <option value="admin">Admin</option>
                              <option value="counsel">Counsel</option>
                              <option value="analyst">Analyst</option>
                            </select>
                          </td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() =>
                                void handleUpdateUser(user.id, {
                                  status: user.status === 'active' ? 'disabled' : 'active',
                                })
                              }
                              className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition disabled:opacity-60 ${
                                user.status === 'active'
                                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                                  : 'bg-red-500/10 border-red-500/25 text-red-300'
                              }`}
                            >
                              {user.status === 'active' ? 'Active' : 'Disabled'}
                            </button>
                          </td>
                          <td className="py-3 pr-4 text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                            {user.lastLoginAt
                              ? new Date(user.lastLoginAt).toLocaleDateString()
                              : 'Never'}
                          </td>
                          <td className="py-3 text-right">
                            {isSelf ? (
                              <span className="text-xs text-zinc-500">Current</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleDeleteUser(user.id)}
                                aria-label={`Remove ${user.fullName}`}
                                className="h-9 w-9 rounded-lg bg-white/[0.04] hover:bg-red-500/15 text-zinc-400 hover:text-red-300 inline-flex items-center justify-center transition"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Invite / Create User */}
          <section className="xl:col-span-4 glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <UserPlus className="w-4 h-4 text-orange-400" />
              <h2 className="text-base font-semibold text-white">Provision Member</h2>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div>
                <label htmlFor="new-user-name" className="block text-xs font-medium text-zinc-300 mb-1">
                  Full name
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
                />
              </div>
              <div>
                <label htmlFor="new-user-email" className="block text-xs font-medium text-zinc-300 mb-1">
                  Email address
                </label>
                <input
                  id="new-user-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
                />
              </div>
              <div>
                <label htmlFor="new-user-password" className="block text-xs font-medium text-zinc-300 mb-1">
                  Initial password
                </label>
                <input
                  id="new-user-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
                />
              </div>
              <div>
                <label htmlFor="new-user-role" className="block text-xs font-medium text-zinc-300 mb-1">
                  Role
                </label>
                <select
                  id="new-user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full h-10 px-3 rounded-xl bg-black/80 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-orange-500/70"
                >
                  <option value="counsel">Counsel</option>
                  <option value="analyst">Analyst</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full h-10 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-xs font-semibold text-white transition"
              >
                {creating ? 'Creating account...' : 'Create account'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Personal Password Update */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 max-w-xl space-y-4">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-orange-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Account Security</h2>
            <p className="text-xs text-zinc-400">Rotate your sign-in password at any time.</p>
          </div>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cur-pw" className="block text-xs font-medium text-zinc-300 mb-1">
                Current password
              </label>
              <input
                id="cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-orange-500/70"
              />
            </div>
            <div>
              <label htmlFor="next-pw" className="block text-xs font-medium text-zinc-300 mb-1">
                New password
              </label>
              <input
                id="next-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
              />
            </div>
          </div>

          {pwStatus && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs ${
                pwStatus.type === 'ok'
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border border-red-500/30 text-red-200'
              }`}
            >
              {pwStatus.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{pwStatus.message}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={updatingPw}
            className="h-10 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-white transition"
          >
            {updatingPw ? 'Updating...' : 'Update password'}
          </button>
        </form>
      </section>
    </div>
  );
}
