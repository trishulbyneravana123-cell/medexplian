import { useEffect, useRef, useState } from 'react';
import { Activity, AlertCircle, Bot, Download, FileText, LoaderCircle, MessageCircle, RotateCcw, Send, ShieldCheck, Trash2, UploadCloud, UserRound } from 'lucide-react';
import './UploadSection.css';

const MAX_SIZE = 10 * 1024 * 1024;
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const badge = {
  WITHIN_RANGE: ['Within stated range', 'bg-emerald-50 text-emerald-700'],
  BELOW_RANGE: ['Below stated range', 'bg-rose-50 text-rose-700'],
  ABOVE_RANGE: ['Above stated range', 'bg-rose-50 text-rose-700'],
  INDETERMINATE: ['Cannot determine', 'bg-slate-100 text-slate-600'],
};
const suggestedQuestions = ['What does hemoglobin mean?', 'Explain my report in simple English.', 'What does the reference range mean?'];

export default function UploadSection() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [drag, setDrag] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [chatBusy, setChatBusy] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    if (!file?.type.startsWith('image/')) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(next) {
    setError('');
    if (!next) return;
    if (!ACCEPTED_TYPES.includes(next.type) && !/\.(pdf|jpe?g|png)$/i.test(next.name)) {
      setError('Choose a PDF, JPG, JPEG, or PNG file.'); return;
    }
    if (next.size > MAX_SIZE) { setError('This file is larger than the 10 MB limit.'); return; }
    if (!next.size) { setError('The selected file is empty.'); return; }
    setFile(next); setResult(null); setMessages([]);
  }

  function reset() {
    setFile(null); setResult(null); setError(''); setMessages([]); setQuestion('');
    if (fileInput.current) fileInput.current.value = '';
  }

  async function analyze() {
    if (!file) { setError('Choose a report first.'); return; }
    setBusy(true); setError(''); setResult(null); setMessages([]);
    try {
      const body = new FormData(); body.append('file', file);
      const response = await fetch(`${API_BASE}/api/analyze`, { method: 'POST', body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Report analysis failed.');
      setResult(data);
    } catch (err) { setError(`${err.message} Check that the Flask backend is running.`); }
    finally { setBusy(false); }
  }

  async function loadDemo() {
    setBusy(true); setError(''); setMessages([]);
    try {
      const response = await fetch(`${API_BASE}/api/demo`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Demo unavailable.');
      setResult(data); setFile(null); setQuestion('');
    } catch (err) { setError(`${err.message} Check that the Flask backend is running.`); }
    finally { setBusy(false); }
  }

  async function downloadSummary() {
    setError('');
    try {
      const response = await fetch(`${API_BASE}/api/report/download`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result) });
      if (!response.ok) throw new Error('Could not create the PDF summary.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = url; link.download = 'medexplain-summary.pdf'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError(err.message); }
  }

  async function ask(questionText = question) {
    const cleanQuestion = questionText.trim();
    if (!cleanQuestion || !result || chatBusy) return;
    setQuestion(''); setError('');
    setMessages(current => [...current, { role: 'user', text: cleanQuestion }]);
    setChatBusy(true);
    try {
      const response = await fetch(`${API_BASE}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: cleanQuestion, report: result }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The assistant could not answer right now.');
      setMessages(current => [...current, { role: 'assistant', text: data.answer }]);
    } catch (err) {
      setMessages(current => [...current, { role: 'assistant', text: err.message }]);
    } finally { setChatBusy(false); }
  }

  const tests = result?.tests || [];
  const within = tests.filter(test => test.status === 'WITHIN_RANGE').length;
  const outside = tests.filter(test => ['ABOVE_RANGE', 'BELOW_RANGE'].includes(test.status)).length;
  const uncertain = tests.length - within - outside;

  return <section id="upload" className="scroll-mt-20 bg-white py-20 sm:py-24">
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
      <div className="mb-10 text-center"><span className="text-sm font-semibold uppercase tracking-wide text-sky-700">Your next step</span><h2 className="mt-3 text-3xl font-bold text-slate-950 sm:text-4xl">Make your report easier to understand</h2><p className="mt-3 text-slate-600">Upload a laboratory report for an educational explanation of its results and reference ranges.</p></div>
      <div className="rounded-3xl border border-sky-100 bg-white p-5 shadow-xl shadow-sky-100/50 sm:p-9">
        <div onDragOver={event => { event.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={event => { event.preventDefault(); setDrag(false); chooseFile(event.dataTransfer.files?.[0]); }} onClick={() => fileInput.current?.click()} className={`upload-dropzone cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center sm:p-12 ${drag ? 'drag-active' : 'border-sky-200 bg-sky-50/50 hover:border-sky-400 hover:bg-sky-50'}`}>
          <input ref={fileInput} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={event => { chooseFile(event.target.files?.[0]); event.target.value = ''; }} />
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-sky-700 shadow-sm"><UploadCloud size={27}/></div>
          {file ? <><p className="font-semibold text-slate-900">{file.name}</p><p className="mt-1 text-sm text-slate-500">{(file.size / 1024).toFixed(1)} KB · click to change</p></> : <><p className="font-semibold text-slate-800">Drop your report here or <span className="text-sky-700 underline">browse files</span></p><p className="mt-2 text-xs text-slate-500">PDF, JPG or PNG · Up to 10 MB · Processed temporarily</p></>}
        </div>
        {preview && <div className="mt-3 flex justify-center"><img src={preview} alt={`Preview of ${file.name}`} className="max-h-48 rounded-xl border border-slate-200 object-contain" /></div>}
        {file && <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3"><div className="flex items-center gap-3 text-sm text-slate-700"><FileText size={19} className="text-sky-700"/><span className="max-w-[230px] truncate sm:max-w-md">{file.name}</span><span className="hidden text-xs text-slate-500 sm:inline">{(file.size / 1024 / 1024).toFixed(2)} MB</span></div><button onClick={() => { setFile(null); setResult(null); setError(''); }} aria-label="Remove selected file" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={17}/></button></div>}
        {error && <p role="alert" className="mt-4 flex items-center justify-center gap-2 text-sm text-rose-700"><AlertCircle size={17}/>{error}</p>}
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row"><button onClick={analyze} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-7 py-3.5 font-semibold text-white shadow-lg shadow-sky-200 transition hover:bg-sky-800 disabled:opacity-60">{busy ? <LoaderCircle className="animate-spin" size={18}/> : <Activity size={18}/>} {busy ? 'Analyzing report…' : 'Analyze Report'}</button><button onClick={loadDemo} disabled={busy} className="rounded-xl border border-slate-200 px-6 py-3.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">Try Demo Report</button></div>
        <p className="mt-4 inline-flex w-full items-center justify-center gap-1.5 text-center text-xs text-slate-500"><ShieldCheck size={14}/> Uploaded files are processed temporarily and deleted after analysis.</p>
        {busy && <div aria-label="Analyzing report" className="mt-7 space-y-3"><div className="h-2 animate-pulse rounded-full bg-sky-100"/><div className="h-20 animate-pulse rounded-xl bg-slate-100"/><div className="h-20 animate-pulse rounded-xl bg-slate-100"/></div>}

        {result && <div className="mt-10 border-t border-slate-100 pt-8" aria-live="polite">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><p className="text-xs font-semibold uppercase tracking-wider text-sky-700">{result.mode === 'demo' ? 'Fictional demo report' : result.mode === 'local' ? 'Local text analysis' : 'AI report explanation'}</p><h3 className="mt-1 text-2xl font-bold text-slate-950">{result.report_title}</h3></div><div className="flex flex-wrap gap-2"><button onClick={downloadSummary} className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-200 px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50"><Download size={16}/> Download PDF</button><button onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RotateCcw size={15}/> Analyze another</button></div></div>
          {result.mode === 'demo' && <p className="mb-4 rounded-lg border border-violet-200 bg-violet-50 px-4 py-2 text-xs font-medium text-violet-900">Fictional sample information for demonstration. These values do not describe a real person.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Metric label="Tests found" value={tests.length} color="bg-sky-50 text-sky-800"/><Metric label="Within range" value={within} color="bg-emerald-50 text-emerald-800"/><Metric label="Outside range" value={outside} color="bg-rose-50 text-rose-800"/><Metric label="Uncertain" value={uncertain} color="bg-slate-100 text-slate-700"/></div>
          <div className="mt-5 rounded-2xl bg-sky-50 p-5 text-sm leading-6 text-slate-700"><p className="mb-1 font-semibold text-slate-900">Educational overview</p>{result.summary}</div>
          {!tests.length && <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700"><p className="font-semibold">No test rows could be confirmed</p><p className="mt-1">{result.notes?.join(' ') || 'Try a clearer image or check the document text.'}</p></div>}
          <div className="mt-5 space-y-3">{tests.map((test, index) => {
            const [label, style] = badge[test.status] || badge.INDETERMINATE;
            return <details key={`${test.name}-${index}`} className="group rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-sky-200 sm:p-5"><summary className="flex cursor-pointer list-none flex-col justify-between gap-3 sm:flex-row sm:items-center"><div className="flex flex-wrap items-center gap-2"><span className="font-bold text-slate-900">{test.name}</span><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span></div><div className="sm:text-right"><p className="font-bold text-slate-900">{test.value} {test.unit}</p><p className="text-xs text-slate-500">Lab reference: {test.reference_range || 'Not stated'}</p></div></summary><div className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600"><p><strong className="text-slate-800">What it measures:</strong> {test.measures}</p><p className="mt-2"><strong className="text-slate-800">In simple words:</strong> {test.explanation}</p>{test.uncertainty && <p className="mt-2 text-xs text-slate-500"><strong>Extraction note:</strong> {test.uncertainty}</p>}</div></details>;
          })}</div>
          {result.notes?.length > 0 && <p className="mt-4 text-sm text-slate-600">{result.notes.join(' ')}</p>}
          <div className="mt-5 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950"><AlertCircle size={17} className="shrink-0"/><span>Educational information only, not a diagnosis or treatment recommendation. Reference intervals vary between laboratories. An out-of-range result does not establish a disease. Discuss the report with a qualified healthcare professional.</span></div>

          <section aria-labelledby="chat-heading" className="mt-7 rounded-2xl border border-sky-100 bg-slate-50/70 p-4 sm:p-5"><div className="flex items-center gap-3"><div className="rounded-xl bg-sky-100 p-2 text-sky-700"><MessageCircle size={20}/></div><div><h4 id="chat-heading" className="font-bold text-slate-900">Ask AI About Your Report</h4><p className="text-xs text-slate-500">Questions use this analysis as context.</p></div></div>
            {!messages.length && <div className="mt-4 flex flex-wrap gap-2">{suggestedQuestions.map(text => <button key={text} onClick={() => ask(text)} disabled={chatBusy} className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-left text-xs text-sky-900 hover:bg-sky-50 disabled:opacity-60">{text}</button>)}</div>}
            {!!messages.length && <div className="mt-4 max-h-80 space-y-3 overflow-y-auto rounded-xl bg-white p-3">{messages.map((message, index) => <div key={`${message.role}-${index}`} className={`flex gap-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>{message.role === 'assistant' && <Bot size={17} className="mt-1 shrink-0 text-sky-700"/>}<p className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm leading-5 ${message.role === 'user' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-slate-700'}`}>{message.text}</p>{message.role === 'user' && <UserRound size={17} className="mt-1 shrink-0 text-slate-500"/>}</div>)}{chatBusy && <div className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle size={15} className="animate-spin"/>Preparing an explanation…</div>}</div>}
            <form onSubmit={event => { event.preventDefault(); ask(); }} className="mt-4 flex gap-2"><input value={question} onChange={event => setQuestion(event.target.value)} maxLength={500} aria-label="Ask a question about this report" placeholder="Ask about a test or reference range…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"/><button disabled={!question.trim() || chatBusy} aria-label="Send question" className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 text-white hover:bg-sky-800 disabled:opacity-50"><Send size={17}/><span className="hidden sm:inline">Ask</span></button></form>
          </section>
        </div>}
      </div>
    </div>
  </section>;
}

function Metric({ label, value, color }) {
  return <div className={`rounded-xl p-3 sm:p-4 ${color}`}><p className="text-2xl font-bold">{value}</p><p className="mt-1 text-xs font-medium">{label}</p></div>;
}
