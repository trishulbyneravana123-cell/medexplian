export default function Hero() {
  return (
    <section
      id="home"
      className="relative overflow-hidden bg-gradient-to-br from-sky-50 via-white to-blue-50/50 pt-14 pb-16 sm:pt-20 sm:pb-24"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-[1.05fr_.95fr] gap-12 items-center">
        <div className="text-center lg:text-left">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-100 text-sky-700 text-xs font-semibold uppercase tracking-wide mb-6">
            <span className="w-2 h-2 rounded-full bg-sky-500"></span>
            AI-Powered Healthcare Assistant
          </span>

          <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight mb-6">
            Understand Your Medical Reports, Simply.
          </h1>

          <p className="text-lg sm:text-xl text-slate-600 leading-relaxed mb-8">
            Upload your medical report and let AI explain complex medical terms and laboratory results in simple language.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href="#upload"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-sky-600 text-white font-semibold hover:bg-sky-700 transition-all shadow-md shadow-sky-200"
            >
              Analyze My Report
            </a>
            <a
              href="#features"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-white text-sky-700 font-semibold border border-sky-200 hover:bg-sky-50 transition-all"
            >
              Explore Features
            </a>
          </div>
        </div>
        <div className="relative max-w-lg mx-auto w-full" aria-label="Illustration of a digital health report" role="img">
          <div className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-sky-200/60 to-blue-100/20 blur-2xl" />
          <div className="relative rounded-[2rem] border border-white bg-white/80 p-5 sm:p-7 shadow-2xl shadow-blue-900/10 backdrop-blur">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4"><div className="flex items-center gap-3"><div className="rounded-xl bg-sky-100 p-2.5 text-sky-700">✚</div><div><p className="font-bold text-slate-900">Lab report overview</p><p className="text-xs text-slate-500">Clear insights, at a glance</p></div></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Reviewed</span></div>
            <div className="mt-5 space-y-3"><div className="rounded-xl bg-slate-50 p-4"><div className="flex justify-between text-sm"><span className="font-semibold text-slate-800">Hemoglobin</span><span className="font-bold text-slate-900">14.2 g/dL</span></div><div className="mt-3 h-2 rounded-full bg-slate-200"><div className="h-full w-3/5 rounded-full bg-sky-500" /></div><p className="mt-2 text-xs text-slate-500">Within the lab's reference interval</p></div><div className="rounded-xl bg-slate-50 p-4"><div className="flex justify-between text-sm"><span className="font-semibold text-slate-800">White blood cells</span><span className="font-bold text-slate-900">11,400 /µL</span></div><div className="mt-3 h-2 rounded-full bg-slate-200"><div className="h-full w-4/5 rounded-full bg-amber-400" /></div><p className="mt-2 text-xs text-slate-500">A result to discuss with your clinician</p></div></div>
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-sky-50 p-4 text-sm text-sky-950"><span className="text-lg">✦</span><span><b>Plain-language explanations</b><br/><span className="text-xs text-sky-800">Understand what each measure means</span></span></div>
            <p className="mt-3 text-center text-[10px] text-slate-400">Illustrative synthetic values · Not a real patient report</p>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
