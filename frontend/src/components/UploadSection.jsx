import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  Download,
  FileText,
  HelpCircle,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  UserRound,
} from 'lucide-react';
import { downloadPdfBlob, requestJson } from '../lib/api';
import { extractTextInBrowser } from '../lib/browserOcr';
import './UploadSection.css';

const MAX_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const ACCEPTED_EXT_REGEX = /\.(pdf|jpe?g|png|webp)$/i;

const statusMeta = {
  WITHIN_RANGE: {
    label: 'Within stated range',
    style: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    Icon: CheckCircle2,
  },
  BELOW_RANGE: {
    label: 'Below stated range',
    style: 'bg-rose-50 text-rose-800 border border-rose-200',
    Icon: ArrowDown,
  },
  ABOVE_RANGE: {
    label: 'Above stated range',
    style: 'bg-rose-50 text-rose-800 border border-rose-200',
    Icon: ArrowUp,
  },
  INDETERMINATE: {
    label: 'Cannot determine',
    style: 'bg-slate-100 text-slate-700 border border-slate-200',
    Icon: HelpCircle,
  },
};

const suggestedQuestions = [
  'What does hemoglobin mean?',
  'Explain my report in simple English.',
  'What does the reference range mean?',
];

export default function UploadSection() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState('Analyzing report…');
  const [result, setResult] = useState(null);
  const [drag, setDrag] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    if (!file || (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name))) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(next) {
    setError('');
    if (!next) return;
    if (!ACCEPTED_TYPES.includes(next.type) && !ACCEPTED_EXT_REGEX.test(next.name)) {
      setError('Choose a PDF, JPG, JPEG, PNG, or WEBP file.');
      return;
    }
    if (next.size > MAX_SIZE) {
      setError('This file is larger than the 10 MB limit.');
      return;
    }
    if (!next.size) {
      setError('The selected file is empty.');
      return;
    }
    setFile(next);
    setResult(null);
    setMessages([]);
  }

  function openFilePicker() {
    if (busy) return;
    fileInput.current?.click();
  }

  function removeFile() {
    setFile(null);
    setError('');
    if (fileInput.current) fileInput.current.value = '';
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError('');
    setMessages([]);
    setQuestion('');
    if (fileInput.current) fileInput.current.value = '';
  }

  async function analyze() {
    if (busy) return;
    if (!file) {
      setError('Choose a report first.');
      return;
    }
    setBusy(true);
    setBusyMessage('Analyzing report…');
    setError('');
    setResult(null);
    setMessages([]);
    try {
      const body = new FormData();
      body.append('file', file);
      const data = await requestJson('/api/analyze', { method: 'POST', body }, 60000);
      setResult(data);
    } catch (err) {
      const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
      if (err?.code === 'OCR_UNAVAILABLE' && isImage) {
        try {
          setBusyMessage('Reading image text in your browser…');
          const ocrText = await extractTextInBrowser(file);
          if (ocrText.length < 12) {
            throw new Error('Could not read enough text from this image. Try a clearer, higher-resolution photo.');
          }
          setBusyMessage('Analyzing extracted text…');
          const retryBody = new FormData();
          retryBody.append('file', file);
          retryBody.append('extracted_text', ocrText);
          const data = await requestJson('/api/analyze', { method: 'POST', body: retryBody }, 60000);
          setResult(data);
          return;
        } catch (ocrErr) {
          setError(ocrErr?.message || err.message);
          return;
        }
      }
      setError(err?.message || 'Report analysis failed. Please try again.');
    } finally {
      setBusy(false);
      setBusyMessage('Analyzing report…');
    }
  }

  async function loadDemo() {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessages([]);
    try {
      const data = await requestJson('/api/demo', { method: 'GET' }, 20000);
      setResult(data);
      setFile(null);
      setQuestion('');
      if (fileInput.current) fileInput.current.value = '';
    } catch (err) {
      setError(err?.message || 'Demo report could not be loaded.');
    } finally {
      setBusy(false);
    }
  }

  async function downloadSummary() {
    if (!result || downloading) return;
    setError('');
    setDownloading(true);
    try {
      const blob = await downloadPdfBlob('/api/report/download', result, 30000);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'medexplain-summary.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err?.message || 'Could not create the PDF summary.');
    } finally {
      setDownloading(false);
    }
  }

  async function ask(questionText = question) {
    const cleanQuestion = questionText.trim();
    if (!cleanQuestion || !result || chatBusy) return;
    setQuestion('');
    setError('');
    setMessages((current) => [...current, { role: 'user', text: cleanQuestion }]);
    setChatBusy(true);
    try {
      const data = await requestJson(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: cleanQuestion, report: result }),
        },
        30000
      );
      setMessages((current) => [
        ...current,
        { role: 'assistant', text: data?.answer || 'No response was returned.' },
      ]);
    } catch (err) {
      setMessages((current) => [
        ...current,
        { role: 'assistant', text: err?.message || 'The explanation service is unavailable right now.' },
      ]);
    } finally {
      setChatBusy(false);
    }
  }

  const tests = Array.isArray(result?.tests) ? result.tests : [];
  const within = tests.filter((test) => test?.status === 'WITHIN_RANGE').length;
  const outside = tests.filter((test) => ['ABOVE_RANGE', 'BELOW_RANGE'].includes(test?.status)).length;
  const uncertain = tests.length - within - outside;
  const isPdf = Boolean(file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)));

  return (
    <section id="upload" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <span className="text-sm font-semibold uppercase tracking-wide text-sky-700">
            Your next step
          </span>
          <h2 className="mt-3 text-3xl font-bold text-slate-950 sm:text-4xl">
            Make your report easier to understand
          </h2>
          <p className="mt-3 text-slate-600">
            Upload a laboratory report for an educational explanation of its results and reference ranges.
          </p>
        </div>

        <div className="rounded-3xl border border-sky-100 bg-white p-5 shadow-xl shadow-sky-100/50 sm:p-9">
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload laboratory report file"
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openFilePicker();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDrag(false);
              chooseFile(event.dataTransfer.files?.[0]);
            }}
            onClick={openFilePicker}
            className={`upload-dropzone cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center focus:outline-none focus:ring-2 focus:ring-sky-400 sm:p-12 ${
              drag
                ? 'drag-active'
                : 'border-sky-200 bg-sky-50/50 hover:border-sky-400 hover:bg-sky-50'
            }`}
          >
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => {
                chooseFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-sky-700 shadow-sm">
              <UploadCloud size={27} />
            </div>
            {file ? (
              <>
                <p className="font-semibold text-slate-900">{file.name}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {(file.size / 1024).toFixed(1)} KB · click to replace
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-slate-800">
                  Drop your report here or <span className="text-sky-700 underline">browse files</span>
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  PDF, JPG, PNG, or WEBP · Up to 10 MB (4.5 MB on Vercel serverless) · Processed temporarily
                </p>
              </>
            )}
          </div>

          {preview && (
            <div className="mt-4 flex justify-center">
              <img
                src={preview}
                alt={`Preview of ${file.name}`}
                className="max-h-56 rounded-xl border border-slate-200 object-contain shadow-sm"
              />
            </div>
          )}

          {isPdf && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-sm text-sky-900">
              <FileText size={20} className="shrink-0 text-sky-700" />
              <span>PDF document selected and ready for text or OCR extraction.</span>
            </div>
          )}

          {file && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3 text-sm text-slate-700">
                <FileText size={19} className="shrink-0 text-sky-700" />
                <span className="max-w-[200px] truncate font-medium sm:max-w-md">{file.name}</span>
                <span className="hidden text-xs text-slate-500 sm:inline">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={openFilePicker}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                >
                  <RefreshCw size={14} /> Replace
                </button>
                <button
                  type="button"
                  onClick={removeFile}
                  disabled={busy}
                  aria-label="Remove selected file"
                  className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:flex-row"
            >
              <div className="flex items-center gap-2">
                <AlertCircle size={17} className="shrink-0" />
                <span>{error}</span>
              </div>
              {file && !busy && (
                <button
                  type="button"
                  onClick={analyze}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                >
                  <RotateCcw size={13} /> Retry
                </button>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={analyze}
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-7 py-3.5 font-semibold text-white shadow-lg shadow-sky-200 transition hover:bg-sky-800 disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="animate-spin" size={18} /> : <Activity size={18} />}
              {busy ? busyMessage : 'Analyze Report'}
            </button>
            <button
              type="button"
              onClick={loadDemo}
              disabled={busy}
              className="rounded-xl border border-slate-200 px-6 py-3.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              Try Demo Report
            </button>
          </div>

          <p className="mt-4 inline-flex w-full items-center justify-center gap-1.5 text-center text-xs text-slate-500">
            <ShieldCheck size={14} /> Uploaded files are processed temporarily and deleted after analysis.
          </p>

          {busy && (
            <div aria-label="Analyzing report" className="mt-7 space-y-3">
              <div className="h-2 animate-pulse rounded-full bg-sky-100" />
              <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
            </div>
          )}

          {result && (
            <div className="mt-10 border-t border-slate-100 pt-8" aria-live="polite">
              <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">
                    {result.mode === 'demo'
                      ? 'Fictional demo report'
                      : result.mode === 'local'
                      ? 'Local text analysis'
                      : 'AI report explanation'}
                  </p>
                  <h3 className="mt-1 text-2xl font-bold text-slate-950">
                    {result.report_title || result.report_type || 'Laboratory report'}
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={downloadSummary}
                    disabled={downloading}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-200 px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-60"
                  >
                    <Download size={16} /> {downloading ? 'Preparing PDF…' : 'Download PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw size={15} /> Analyze another
                  </button>
                </div>
              </div>

              {result.mode === 'demo' && (
                <p className="mb-4 rounded-lg border border-violet-200 bg-violet-50 px-4 py-2 text-xs font-medium text-violet-900">
                  Fictional sample information for demonstration. These values do not describe a real person.
                </p>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Metric label="Tests found" value={tests.length} color="bg-sky-50 text-sky-800" />
                <Metric label="Within range" value={within} color="bg-emerald-50 text-emerald-800" />
                <Metric label="Outside range" value={outside} color="bg-rose-50 text-rose-800" />
                <Metric label="Uncertain" value={uncertain} color="bg-slate-100 text-slate-700" />
              </div>

              <div className="mt-5 rounded-2xl bg-sky-50 p-5 text-sm leading-6 text-slate-700">
                <p className="mb-1 font-semibold text-slate-900">Educational overview</p>
                {result.summary || 'Ask a qualified healthcare professional to interpret this report in context.'}
              </div>

              {!tests.length && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                  <p className="font-semibold">No test rows could be confirmed</p>
                  <p className="mt-1">
                    {result.notes?.join(' ') || 'Try a clearer image or check the document text.'}
                  </p>
                </div>
              )}

              <div className="mt-5 space-y-3">
                {tests.map((test, index) => {
                  const meta = statusMeta[test?.status] || statusMeta.INDETERMINATE;
                  const StatusIcon = meta.Icon;
                  return (
                    <details
                      key={`${test?.name || 'test'}-${index}`}
                      className="group rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-sky-200 sm:p-5"
                    >
                      <summary className="flex cursor-pointer list-none flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{test?.name || 'Laboratory test'}</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.style}`}
                          >
                            <StatusIcon size={13} aria-hidden="true" />
                            {meta.label}
                          </span>
                        </div>
                        <div className="sm:text-right">
                          <p className="font-bold text-slate-900">
                            {test?.value ?? 'Unclear'} {test?.unit || ''}
                          </p>
                          <p className="text-xs text-slate-500">
                            Lab reference: {test?.reference_range || 'Not stated'}
                          </p>
                        </div>
                      </summary>
                      <div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
                        <p>
                          <strong className="text-slate-800">What it measures:</strong>{' '}
                          {test?.measures || 'Not clearly identified.'}
                        </p>
                        <p className="mt-2">
                          <strong className="text-slate-800">In simple words:</strong>{' '}
                          {test?.explanation || 'Discuss this result with a healthcare professional.'}
                        </p>
                        {test?.uncertainty && (
                          <p className="mt-2 text-xs text-slate-500">
                            <strong>Extraction note:</strong> {test.uncertainty}
                          </p>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>

              {Array.isArray(result.questions_to_ask) && result.questions_to_ask.length > 0 && (
                <div className="mt-5 rounded-2xl border border-sky-100 bg-sky-50/50 p-4 text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">Questions you can discuss with your clinician</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-600 sm:text-sm">
                    {result.questions_to_ask.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {Array.isArray(result.notes) && result.notes.length > 0 && (
                <p className="mt-4 text-sm text-slate-600">{result.notes.join(' ')}</p>
              )}

              <div className="mt-5 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
                <AlertCircle size={17} className="shrink-0" />
                <span>
                  {result.disclaimer ||
                    'MedExplain AI provides educational information only and is not a substitute for professional medical advice, diagnosis, or treatment. Discuss your results with a qualified healthcare professional.'}
                </span>
              </div>

              <section
                aria-labelledby="chat-heading"
                className="mt-7 rounded-2xl border border-sky-100 bg-slate-50/70 p-4 sm:p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-sky-100 p-2 text-sky-700">
                    <MessageCircle size={20} />
                  </div>
                  <div>
                    <h4 id="chat-heading" className="font-bold text-slate-900">
                      Ask AI About Your Report
                    </h4>
                    <p className="text-xs text-slate-500">Questions use this analysis as context.</p>
                  </div>
                </div>
                {!messages.length && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {suggestedQuestions.map((text) => (
                      <button
                        type="button"
                        key={text}
                        onClick={() => ask(text)}
                        disabled={chatBusy}
                        className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-left text-xs text-sky-900 hover:bg-sky-50 disabled:opacity-60"
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                )}
                {!!messages.length && (
                  <div className="mt-4 max-h-80 space-y-3 overflow-y-auto rounded-xl bg-white p-3">
                    {messages.map((message, index) => (
                      <div
                        key={`${message.role}-${index}`}
                        className={`flex gap-2 ${
                          message.role === 'user' ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {message.role === 'assistant' && (
                          <Bot size={17} className="mt-1 shrink-0 text-sky-700" />
                        )}
                        <p
                          className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm leading-5 ${
                            message.role === 'user'
                              ? 'bg-sky-700 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {message.text}
                        </p>
                        {message.role === 'user' && (
                          <UserRound size={17} className="mt-1 shrink-0 text-slate-500" />
                        )}
                      </div>
                    ))}
                    {chatBusy && (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <LoaderCircle size={15} className="animate-spin" />
                        Preparing an explanation…
                      </div>
                    )}
                  </div>
                )}
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    ask();
                  }}
                  className="mt-4 flex gap-2"
                >
                  <input
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    maxLength={500}
                    aria-label="Ask a question about this report"
                    placeholder="Ask about a test or reference range…"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                  />
                  <button
                    type="submit"
                    disabled={!question.trim() || chatBusy}
                    aria-label="Send question"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 text-white hover:bg-sky-800 disabled:opacity-50"
                  >
                    <Send size={17} />
                    <span className="hidden sm:inline">Ask</span>
                  </button>
                </form>
              </section>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Metric({ label, value, color }) {
  return (
    <div className={`rounded-xl p-3 sm:p-4 ${color}`}>
      <p className="text-2xl font-bold">{value}</p>
      <p className="mt-1 text-xs font-medium">{label}</p>
    </div>
  );
}
