import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ChatMessage, DocumentItem, PublicUser } from '../types';

interface DocumentWorkspaceProps {
  currentUser: PublicUser;
  uploadModalOpen: boolean;
  onCloseUploadModal: () => void;
  onOpenUploadModal: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function RiskIndicator({ level }: { level: string }) {
  const normalized = level.toLowerCase();
  if (normalized === 'critical' || normalized === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-300">
        <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
        <span>{level} Risk</span>
      </span>
    );
  }
  if (normalized === 'medium') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>Medium Risk</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span>Low Risk</span>
    </span>
  );
}

function StatusLabel({ status }: { status: DocumentItem['status'] }) {
  if (status === 'analyzed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Analyzed</span>
      </span>
    );
  }
  if (status === 'analyzing') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-orange-300">
        <Clock className="w-3.5 h-3.5 text-orange-400 shrink-0 animate-spin" />
        <span>Analyzing</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-red-300">
        <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
        <span>Attention needed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
      <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
      <span>Pending review</span>
    </span>
  );
}

export function DocumentWorkspace({
  currentUser,
  uploadModalOpen,
  onCloseUploadModal,
  onOpenUploadModal,
}: DocumentWorkspaceProps) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'analyzed' | 'pending'>('all');
  const [activeTab, setActiveTab] = useState<'brief' | 'source' | 'counsel'>('brief');

  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Counsel Q&A state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Upload modal form state
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFilename, setUploadFilename] = useState('agreement.txt');
  const [uploadMime, setUploadMime] = useState('text/plain');
  const [uploadDocType, setUploadDocType] = useState('Commercial Contract');
  const [uploadText, setUploadText] = useState('');
  const [uploadBase64, setUploadBase64] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function loadDocuments(preferId?: string) {
    setLoadingList(true);
    setListError(null);
    try {
      const { documents: rows } = await api.listDocuments();
      setDocuments(rows);
      const nextId = preferId ?? selectedId ?? rows[0]?.id ?? null;
      if (nextId && rows.some((d) => d.id === nextId)) {
        setSelectedId(nextId);
      } else if (rows[0]) {
        setSelectedId(rows[0].id);
      } else {
        setSelectedId(null);
        setSelectedDoc(null);
        setMessages([]);
      }
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Unable to load documents.');
    } finally {
      setLoadingList(false);
    }
  }

  async function loadDocumentDetail(id: string) {
    setLoadingDetail(true);
    setActionError(null);
    try {
      const data = await api.getDocument(id);
      setSelectedDoc(data.document);
      setMessages(data.messages);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load document details.');
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    void loadDocuments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadDocumentDetail(selectedId);
      setConfirmDeleteId(null);
    }
  }, [selectedId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (statusFilter === 'analyzed' && doc.status !== 'analyzed') return false;
      if (statusFilter === 'pending' && doc.status === 'analyzed') return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.filename.toLowerCase().includes(q) ||
        doc.docType.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, statusFilter]);

  async function handleAnalyze(docId: string) {
    setAnalyzingId(docId);
    setActionError(null);
    try {
      const { document } = await api.analyzeDocument(docId);
      setSelectedDoc(document);
      setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, ...document } : d)));
      setActiveTab('brief');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Analysis failed.');
      await loadDocumentDetail(docId);
    } finally {
      setAnalyzingId(null);
    }
  }

  async function handleDelete(docId: string) {
    setActionError(null);
    try {
      await api.deleteDocument(docId);
      const remaining = documents.filter((d) => d.id !== docId);
      setDocuments(remaining);
      setConfirmDeleteId(null);
      if (selectedId === docId) {
        const fallback = remaining[0]?.id ?? null;
        setSelectedId(fallback);
        if (!fallback) {
          setSelectedDoc(null);
          setMessages([]);
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete document.');
    }
  }

  async function handleAskCounsel(promptOverride?: string) {
    if (!selectedDoc) return;
    const text = (promptOverride ?? question).trim();
    if (!text || asking) return;
    setAsking(true);
    setActionError(null);
    try {
      const res = await api.askCounsel(selectedDoc.id, text);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      if (!promptOverride) {
        setQuestion('');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Counsel query failed.');
    } finally {
      setAsking(false);
    }
  }

  function handleExportMarkdown() {
    if (!selectedDoc) return;
    const analysis = selectedDoc.analysis;
    const lines: string[] = [
      `# ${selectedDoc.title}`,
      `File: ${selectedDoc.filename} | Category: ${selectedDoc.docType} | Size: ${formatBytes(selectedDoc.sizeBytes)}`,
      '',
    ];
    if (analysis) {
      lines.push(`## Executive Summary (${analysis.overallRiskLevel} Risk)`);
      lines.push(analysis.executiveSummary, '');
      lines.push(`**Jurisdiction / Scope:** ${analysis.jurisdictionOrScope}`, '');
      if (analysis.parties.length > 0) {
        lines.push('## Parties', ...analysis.parties.map((p) => `- ${p}`), '');
      }
      if (analysis.riskFindings.length > 0) {
        lines.push('## Risk Findings');
        for (const r of analysis.riskFindings) {
          lines.push(`### [${r.severity}] ${r.title} (${r.clauseReference})`);
          lines.push(r.explanation);
          lines.push(`- **Suggested Mitigation:** ${r.mitigation}`, '');
        }
      }
      if (analysis.keyDatesAndDeadlines.length > 0) {
        lines.push('## Key Dates & Deadlines');
        for (const d of analysis.keyDatesAndDeadlines) {
          lines.push(`- **${d.label}:** ${d.dateOrTerm} — ${d.importance}`);
        }
        lines.push('');
      }
      if (analysis.missingProtections.length > 0) {
        lines.push('## Missing Protections', ...analysis.missingProtections.map((m) => `- ${m}`), '');
      }
    } else if (selectedDoc.contentText) {
      lines.push('## Source Content', selectedDoc.contentText);
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedDoc.filename.replace(/\.[^.]+$/, '')}-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (file.size > 10 * 1024 * 1024) {
      setUploadError('File exceeds the 10 MB maximum upload limit.');
      return;
    }

    setUploadFilename(file.name);
    if (!uploadTitle.trim()) {
      setUploadTitle(file.name.replace(/\.[^.]+$/, ''));
    }

    const mime = file.type || (file.name.endsWith('.md') ? 'text/markdown' : 'text/plain');
    if (mime === 'application/pdf' || mime.startsWith('image/')) {
      setUploadMime(mime);
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setUploadBase64(base64);
        setUploadText(`[Binary document attached: ${file.name}, ${formatBytes(file.size)}]`);
      };
      reader.readAsDataURL(file);
    } else {
      const allowedTextMimes = ['text/plain', 'text/markdown', 'text/csv', 'application/json'];
      setUploadMime(allowedTextMimes.includes(mime) ? mime : 'text/plain');
      setUploadBase64(null);
      const textContent = await file.text();
      setUploadText(textContent);
    }
  }

  async function handleUploadSubmit(event: FormEvent) {
    event.preventDefault();
    setUploadError(null);
    setUploading(true);
    try {
      const { document } = await api.createDocument({
        title: uploadTitle.trim(),
        filename: uploadFilename.trim() || 'document.txt',
        mimeType: uploadMime,
        docType: uploadDocType,
        contentText: uploadText,
        rawBase64: uploadBase64,
      });
      setUploadTitle('');
      setUploadText('');
      setUploadBase64(null);
      setUploadMime('text/plain');
      setUploadFilename('agreement.txt');
      onCloseUploadModal();
      await loadDocuments(document.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setUploading(false);
    }
  }

  const canDeleteSelected =
    selectedDoc && (currentUser.role === 'admin' || selectedDoc.uploadedBy === currentUser.id);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Vault List */}
      <section className="lg:col-span-4 glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Document Vault</h2>
            <p className="text-xs text-zinc-400 tabular-nums mt-0.5">
              {documents.length} {documents.length === 1 ? 'record' : 'records'} stored
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenUploadModal}
            className="h-10 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add document</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by title or category..."
            aria-label="Filter documents"
            className="w-full h-10 pl-10 pr-3.5 rounded-xl bg-black/50 border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 transition"
          />
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/40 border border-white/[0.06]">
          {(['all', 'analyzed', 'pending'] as const).map((filterKey) => (
            <button
              key={filterKey}
              type="button"
              onClick={() => setStatusFilter(filterKey)}
              className={`h-8 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                statusFilter === filterKey
                  ? 'bg-white/[0.1] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {filterKey === 'all' ? 'All' : filterKey === 'analyzed' ? 'Analyzed' : 'Pending'}
            </button>
          ))}
        </div>

        {listError && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-200">
            {listError}
          </div>
        )}

        {loadingList ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-20 rounded-xl bg-white/[0.03] border border-white/[0.06] animate-pulse" />
            ))}
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.12] p-6 text-center space-y-3">
            <FileText className="w-6 h-6 text-zinc-500 mx-auto" />
            <div>
              <p className="text-sm font-medium text-zinc-200">No matching documents</p>
              <p className="text-xs text-zinc-400 mt-1">
                Upload a contract, policy, or PDF to start clause-level analysis.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="h-10 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white transition"
            >
              Upload first document
            </button>
          </div>
        ) : (
          <div className="space-y-2 max-h-[60vh] lg:max-h-[calc(100dvh-21rem)] overflow-y-auto pr-0.5">
            {filteredDocuments.map((doc) => {
              const active = doc.id === selectedId;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedId(doc.id)}
                  className={`w-full text-left rounded-xl p-3.5 transition border ${
                    active
                      ? 'bg-white/[0.08] border-orange-500/45'
                      : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05] hover:border-white/[0.12]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-white line-clamp-1">{doc.title}</p>
                    {doc.analysis && (
                      <span className="text-[11px] font-mono tabular-nums text-zinc-300 shrink-0">
                        {doc.analysis.overallRiskLevel}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 mt-1.5">
                    <span>{doc.docType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-mono">{formatBytes(doc.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <StatusLabel status={doc.status} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Right Intelligence & Counsel Panel */}
      <section className="lg:col-span-8 glass-panel rounded-2xl p-4 sm:p-6 min-h-[540px] flex flex-col">
        {!selectedDoc && !loadingDetail ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-4 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-zinc-400">
              <FileText className="w-6 h-6" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="text-lg font-semibold text-white">Select or upload a document</h3>
              <p className="text-sm text-zinc-400">
                Choose a record from the vault or add a new contract, policy, or PDF to generate an
                executive risk brief and ask grounded questions.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white inline-flex items-center gap-2 transition"
            >
              <Upload className="w-4 h-4" />
              <span>Upload document</span>
            </button>
          </div>
        ) : loadingDetail || !selectedDoc ? (
          <div className="space-y-4 py-6">
            <div className="h-8 w-2/3 rounded-lg bg-white/[0.05] animate-pulse" />
            <div className="h-4 w-1/3 rounded-lg bg-white/[0.04] animate-pulse" />
            <div className="h-40 rounded-xl bg-white/[0.03] animate-pulse mt-6" />
          </div>
        ) : (
          <>
            {/* Document Header & Actions */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div className="space-y-1.5 min-w-0">
                <h2 className="text-xl font-semibold text-white leading-snug break-words">
                  {selectedDoc.title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
                  <span className="font-mono">{selectedDoc.filename}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedDoc.docType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-mono">{formatBytes(selectedDoc.sizeBytes)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatDate(selectedDoc.updatedAt)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={analyzingId === selectedDoc.id}
                  onClick={() => void handleAnalyze(selectedDoc.id)}
                  className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {analyzingId === selectedDoc.id
                      ? 'Analyzing...'
                      : selectedDoc.analysis
                        ? 'Re-analyze'
                        : 'Run analysis'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="h-10 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Export brief</span>
                </button>

                {canDeleteSelected && (
                  confirmDeleteId === selectedDoc.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(selectedDoc.id)}
                        className="h-10 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition whitespace-nowrap"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-10 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs text-zinc-300 transition whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedDoc.id)}
                      aria-label="Delete document"
                      className="h-10 w-10 rounded-xl bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/30 text-zinc-400 hover:text-red-300 inline-flex items-center justify-center transition shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )
                )}
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs sm:text-sm text-red-200"
              >
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Segmented Inspector Tabs */}
            <div className="flex items-center gap-1 p-1 mt-4 rounded-xl bg-black/40 border border-white/[0.06] self-start">
              <button
                type="button"
                onClick={() => setActiveTab('brief')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                  activeTab === 'brief' ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Intelligence Brief
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('source')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                  activeTab === 'source' ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Source Text
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('counsel')}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                  activeTab === 'counsel' ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Counsel Q&amp;A</span>
                {messages.length > 0 && (
                  <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                    ({messages.length})
                  </span>
                )}
              </button>
            </div>

            {/* Tab Views */}
            {activeTab === 'brief' && (
              <div className="mt-5 space-y-6">
                {!selectedDoc.analysis ? (
                  <div className="glass-surface rounded-xl p-6 text-center space-y-3">
                    <Sparkles className="w-6 h-6 text-orange-400 mx-auto" />
                    <div className="max-w-md mx-auto space-y-1">
                      <p className="text-sm font-medium text-white">
                        {selectedDoc.status === 'error'
                          ? 'Previous analysis could not complete'
                          : 'Ready for intelligence extraction'}
                      </p>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {selectedDoc.analysisError ||
                          'Run analysis to extract an executive summary, clause-level risk matrix, key deadlines, and missing protections.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={analyzingId === selectedDoc.id}
                      onClick={() => void handleAnalyze(selectedDoc.id)}
                      className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white inline-flex items-center gap-2 transition"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{analyzingId === selectedDoc.id ? 'Analyzing...' : 'Run analysis'}</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Executive Summary */}
                    <div className="glass-surface rounded-xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-white">Executive Summary</h3>
                        <RiskIndicator level={selectedDoc.analysis.overallRiskLevel} />
                      </div>
                      <p className="text-sm text-zinc-300 leading-relaxed">
                        {selectedDoc.analysis.executiveSummary}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/[0.07] text-xs">
                        <div>
                          <span className="text-zinc-500 block">Classification</span>
                          <span className="text-zinc-200 font-medium mt-0.5 block">
                            {selectedDoc.analysis.documentCategory}
                          </span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block">Governing Law / Scope</span>
                          <span className="text-zinc-200 font-medium mt-0.5 block">
                            {selectedDoc.analysis.jurisdictionOrScope}
                          </span>
                        </div>
                      </div>
                      {selectedDoc.analysis.parties.length > 0 && (
                        <div className="pt-3 border-t border-white/[0.07] text-xs">
                          <span className="text-zinc-500 block mb-1">Parties</span>
                          <p className="text-zinc-200">
                            {selectedDoc.analysis.parties.join(' · ')}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Risk Findings */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-white">Risk Findings</h3>
                        <span className="text-xs font-mono tabular-nums text-zinc-400">
                          {selectedDoc.analysis.riskFindings.length} items
                        </span>
                      </div>
                      <div className="space-y-3">
                        {selectedDoc.analysis.riskFindings.map((finding, index) => (
                          <div key={finding.id || index} className="glass-surface rounded-xl p-4 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-medium text-white">{finding.title}</p>
                              <div className="flex items-center gap-3 text-xs">
                                <span className="font-mono text-zinc-400">{finding.clauseReference}</span>
                                <RiskIndicator level={finding.severity} />
                              </div>
                            </div>
                            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                              {finding.explanation}
                            </p>
                            <div className="pt-2 border-t border-white/[0.06] text-xs text-zinc-400">
                              <span className="text-orange-300 font-medium">Suggested mitigation: </span>
                              <span className="text-zinc-300">{finding.mitigation}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Deadlines & Missing Protections */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="glass-surface rounded-xl p-4 space-y-3">
                        <h3 className="text-sm font-semibold text-white">Key Dates &amp; Deadlines</h3>
                        {selectedDoc.analysis.keyDatesAndDeadlines.length === 0 ? (
                          <p className="text-xs text-zinc-400">No explicit dates identified.</p>
                        ) : (
                          <div className="divide-y divide-white/[0.06]">
                            {selectedDoc.analysis.keyDatesAndDeadlines.map((item, idx) => (
                              <div key={idx} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="text-xs font-medium text-zinc-200">{item.label}</span>
                                  <span className="text-xs font-mono tabular-nums text-orange-300 shrink-0">
                                    {item.dateOrTerm}
                                  </span>
                                </div>
                                <p className="text-xs text-zinc-400">{item.importance}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="glass-surface rounded-xl p-4 space-y-3">
                        <h3 className="text-sm font-semibold text-white">Missing Protections</h3>
                        {selectedDoc.analysis.missingProtections.length === 0 ? (
                          <p className="text-xs text-zinc-400">No material omissions flagged.</p>
                        ) : (
                          <ul className="space-y-2 text-xs text-zinc-300">
                            {selectedDoc.analysis.missingProtections.map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Obligations Table */}
                    {selectedDoc.analysis.obligations.length > 0 && (
                      <div className="glass-surface rounded-xl p-4 space-y-3">
                        <h3 className="text-sm font-semibold text-white">Party Obligations</h3>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-white/[0.08] text-zinc-400">
                                <th className="py-2 pr-4 font-medium">Party</th>
                                <th className="py-2 pr-4 font-medium">Obligation</th>
                                <th className="py-2 font-medium">Trigger / Cadence</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.06]">
                              {selectedDoc.analysis.obligations.map((ob, idx) => (
                                <tr key={idx}>
                                  <td className="py-2.5 pr-4 font-medium text-zinc-200 whitespace-nowrap">
                                    {ob.party}
                                  </td>
                                  <td className="py-2.5 pr-4 text-zinc-300">{ob.obligation}</td>
                                  <td className="py-2.5 text-zinc-400 font-mono tabular-nums">
                                    {ob.triggerOrCadence}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === 'source' && (
              <div className="mt-5 flex-1">
                <div className="glass-surface rounded-xl p-4 sm:p-5 max-h-[60vh] overflow-y-auto">
                  <pre className="text-xs sm:text-sm text-zinc-300 whitespace-pre-wrap font-mono leading-relaxed">
                    {selectedDoc.contentText || 'Binary document uploaded without plain-text preview.'}
                  </pre>
                </div>
              </div>
            )}

            {activeTab === 'counsel' && (
              <div className="mt-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-3 max-h-[48vh] overflow-y-auto pr-1">
                  {messages.length === 0 ? (
                    <div className="glass-surface rounded-xl p-5 space-y-3">
                      <p className="text-sm font-medium text-white">Ask grounded counsel questions</p>
                      <p className="text-xs text-zinc-400">
                        Questions are answered strictly against this document&apos;s clauses and citations.
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {[
                          'What are the renewal notice deadlines and fee escalation limits?',
                          'Summarize the liability caps and indemnification asymmetries.',
                          'Under what terms can either party terminate early?',
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => void handleAskCounsel(preset)}
                            disabled={asking}
                            className="text-left text-xs px-3 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 transition"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-xl p-4 text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-orange-500/10 border border-orange-500/25 text-zinc-100 ml-6 sm:ml-12'
                            : 'glass-surface text-zinc-200 mr-2 sm:mr-8'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 mb-1.5">
                          <span className="font-medium text-zinc-300">
                            {msg.role === 'user' ? currentUser.fullName : 'Fire Counsel'}
                          </span>
                          <span className="tabular-nums font-mono">{formatDate(msg.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAskCounsel();
                  }}
                  className="flex items-center gap-2 pt-3 border-t border-white/[0.08]"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about a clause, indemnity, notice period, or obligation..."
                    className="flex-1 h-11 px-4 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70 transition"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="h-11 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span>{asking ? 'Thinking...' : 'Ask'}</span>
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </section>

      {/* Upload / Paste Document Modal */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
        >
          <div className="glass-panel rounded-2xl w-full max-w-xl p-6 space-y-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div>
                <h2 id="upload-modal-title" className="text-lg font-semibold text-white">
                  Add Document to Vault
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Upload TXT, Markdown, CSV, JSON, PDF, or paste agreement clauses directly.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseUploadModal}
                aria-label="Close modal"
                className="h-9 w-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-400 hover:text-white inline-flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Attach file (optional)
                </label>
                <label className="flex items-center justify-center gap-2.5 h-12 px-4 rounded-xl border border-dashed border-white/[0.18] bg-black/40 hover:bg-white/[0.04] text-xs text-zinc-300 cursor-pointer transition">
                  <Upload className="w-4 h-4 text-orange-400 shrink-0" />
                  <span className="truncate">
                    {uploadBase64 ? `Attached: ${uploadFilename}` : 'Choose a file (.txt, .md, .csv, .json, .pdf, image)'}
                  </span>
                  <input
                    type="file"
                    accept=".txt,.md,.csv,.json,.pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleFileSelect(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="doc-title" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Document title
                  </label>
                  <input
                    id="doc-title"
                    type="text"
                    required
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="e.g. Vendor DPA 2026"
                    className="w-full h-11 px-3.5 rounded-xl bg-black/50 border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
                  />
                </div>
                <div>
                  <label htmlFor="doc-category" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Category
                  </label>
                  <select
                    id="doc-category"
                    value={uploadDocType}
                    onChange={(e) => setUploadDocType(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-black/80 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-orange-500/70"
                  >
                    <option value="Commercial Contract">Commercial Contract</option>
                    <option value="Non-Disclosure Agreement">Non-Disclosure Agreement</option>
                    <option value="Data Processing Agreement">Data Processing Agreement</option>
                    <option value="Policy & Compliance">Policy &amp; Compliance</option>
                    <option value="Employment & Equity">Employment &amp; Equity</option>
                    <option value="General Document">General Document</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="doc-text" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Document text
                </label>
                <textarea
                  id="doc-text"
                  rows={7}
                  value={uploadText}
                  onChange={(e) => setUploadText(e.target.value)}
                  placeholder="Paste contract clauses, policy text, or notes here..."
                  className="w-full p-3.5 rounded-xl bg-black/50 border border-white/[0.1] text-xs sm:text-sm font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-orange-500/70"
                />
              </div>

              {uploadError && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200">
                  {uploadError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onCloseUploadModal}
                  className="h-10 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-zinc-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-xs font-semibold text-white transition"
                >
                  {uploading ? 'Saving...' : 'Save to vault'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
