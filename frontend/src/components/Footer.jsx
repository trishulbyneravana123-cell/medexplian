export default function Footer() {
  return <footer className="border-t border-sky-100 bg-white py-10">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs leading-relaxed text-amber-950 sm:text-sm">
        <strong>Medical disclaimer:</strong> This application is for educational and informational purposes only. It does not provide medical advice, diagnosis, or treatment. Always consult a qualified healthcare professional about your medical reports and health conditions.
      </div>
      <div className="flex flex-col items-center justify-between gap-4 text-xs text-slate-500 sm:flex-row">
        <p>© {new Date().getFullYear()} MedExplain AI · Skill Lab Project</p>
        <nav aria-label="Footer navigation" className="flex items-center gap-5"><a href="#about" className="hover:text-sky-700">About</a><a href="#features" className="hover:text-sky-700">Features</a><a href="mailto:contact@example.com" className="hover:text-sky-700">Contact</a></nav>
      </div>
    </div>
  </footer>;
}
